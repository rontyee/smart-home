"use client";

import { Check, Copy, Trash2 } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { DeviceIcon, KIND_STYLES, OnlineBadge, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { usePolling } from "@/lib/hooks";
import { useMqtt } from "@/lib/mqtt";
import type { Device, DeviceKind } from "@/lib/types";

const KINDS: { value: DeviceKind; hint: string }[] = [
  { value: "light", hint: "On / off" },
  { value: "fan", hint: "On / off, speed 1–5" },
  { value: "ac", hint: "On / off, 16–30 °C" },
];

export function DevicesView() {
  const toast = useToast();
  const { config } = useMqtt();
  const devices = usePolling(() => api<Device[]>("/devices/"), 10_000);

  const [name, setName] = useState("");
  const [kind, setKind] = useState<DeviceKind>("light");
  const [room, setRoom] = useState("Living Room");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const deviceList = devices.data ?? [];
  const rooms = Array.from(new Set(["Living Room", "Bedroom", "Kitchen", ...deviceList.map((d) => d.room)]));

  async function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const device = await api<Device>("/devices/", {
        method: "POST",
        body: JSON.stringify({ name, kind, room }),
      });
      toast("success", `${device.name} registered. It will come online with the next heartbeat.`);
      setName("");
      devices.refresh();
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Could not register the device");
    } finally {
      setSaving(false);
    }
  }

  async function remove(device: Device) {
    if (!window.confirm(`Remove "${device.name}"? Its command history is deleted too.`)) return;
    try {
      await api(`/devices/${device.id}/`, { method: "DELETE" });
      toast("success", `${device.name} removed`);
      devices.refresh();
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Could not remove the device");
    }
  }

  async function copyTopic(device: Device) {
    const topic = `${config?.topic_prefix ?? "<prefix>"}/devices/${device.id}/command`;
    await navigator.clipboard.writeText(topic);
    setCopied(device.id);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Devices</h1>
        <p className="mt-1 text-sm text-slate-500">Register the lights, fans and ACs in your home.</p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[380px_1fr]">
        {/* Register form */}
        <form onSubmit={register} className="card space-y-5 p-6">
          <h2 className="font-semibold">Register a device</h2>

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-slate-700">Type</legend>
            <div className="grid grid-cols-3 gap-2">
              {KINDS.map(({ value }) => {
                const selected = kind === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setKind(value)}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-3 text-xs font-medium transition ${
                      selected
                        ? "border-indigo-400 bg-indigo-50/60 text-indigo-700 ring-4 ring-indigo-100"
                        : "border-slate-200 text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <span
                      className={`flex size-10 items-center justify-center rounded-xl ${
                        selected ? KIND_STYLES[value].active : KIND_STYLES[value].idle
                      }`}
                    >
                      <DeviceIcon kind={value} className="size-5" />
                    </span>
                    {value === "ac" ? "AC" : KIND_STYLES[value].label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-400">Controls: {KINDS.find((k) => k.value === kind)?.hint}</p>
          </fieldset>

          <div>
            <label htmlFor="name" className="text-sm font-medium text-slate-700">
              Name
            </label>
            <input
              id="name"
              required
              maxLength={60}
              placeholder={kind === "light" ? "Ceiling Light" : kind === "fan" ? "Ceiling Fan" : "Split AC"}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
            />
          </div>

          <div>
            <label htmlFor="room" className="text-sm font-medium text-slate-700">
              Room
            </label>
            <input
              id="room"
              list="rooms"
              maxLength={60}
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
            />
            <datalist id="rooms">
              {rooms.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
            <p className="mt-1.5 text-xs text-slate-400">The temperature sensor is in the Living Room — an AC there cools it.</p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-200 transition hover:bg-indigo-700 disabled:opacity-70"
          >
            {saving && <Spinner className="size-4 border-white/40 border-t-white" />}
            Register device
          </button>
        </form>

        {/* Device list */}
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <h2 className="font-semibold">Registered devices</h2>
            <span className="text-sm text-slate-400">{deviceList.length} total</span>
          </div>

          {!devices.data ? (
            <div className="flex justify-center py-12">
              {devices.error ? <p className="text-sm text-rose-600">{devices.error}</p> : <Spinner />}
            </div>
          ) : deviceList.length === 0 ? (
            <p className="px-6 py-12 text-center text-sm text-slate-400">No devices yet — register your first one.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {deviceList.map((device) => (
                <li key={device.id} className="flex flex-wrap items-center gap-4 px-6 py-4">
                  <span
                    className={`flex size-10 items-center justify-center rounded-xl ${
                      device.is_on ? KIND_STYLES[device.kind].active : KIND_STYLES[device.kind].idle
                    }`}
                  >
                    <DeviceIcon kind={device.kind} className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{device.name}</p>
                    <p className="text-sm text-slate-500">
                      {device.room} · {device.kind_display}
                    </p>
                    <button
                      type="button"
                      onClick={() => copyTopic(device)}
                      title="Copy this device's MQTT command topic"
                      className="mt-1 flex max-w-full items-center gap-1.5 truncate font-mono text-xs text-slate-400 hover:text-indigo-600"
                    >
                      {copied === device.id ? <Check className="size-3" /> : <Copy className="size-3" />}
                      <span className="truncate">devices/{device.id}/command</span>
                    </button>
                  </div>
                  <OnlineBadge online={device.is_online} />
                  <button
                    type="button"
                    onClick={() => remove(device)}
                    aria-label={`Remove ${device.name}`}
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
