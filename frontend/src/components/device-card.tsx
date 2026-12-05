"use client";

import { Minus, Plus, Zap } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { DeviceIcon, KIND_STYLES, OnlineBadge, Spinner, Switch } from "@/components/ui";
import { timeAgo } from "@/lib/hooks";
import { useMqtt } from "@/lib/mqtt";
import type { Device, DeviceParams } from "@/lib/types";

const FAN_SPEEDS = [1, 2, 3, 4, 5];
const AC_MIN = 16;
const AC_MAX = 30;

export function DeviceCard({
  device,
  now,
  onStateChange,
}: {
  device: Device;
  now: number;
  onStateChange: (id: string, state: DeviceParams) => void;
}) {
  const { sendCommand, status } = useMqtt();
  const toast = useToast();
  const [pending, setPending] = useState(false);

  const style = KIND_STYLES[device.kind];
  const disabled = pending || status !== "connected";

  // Publish the command and wait for the ack. Only after the ack do we change
  // what the user sees — the UI always shows the device's confirmed state.
  async function send(params: DeviceParams) {
    setPending(true);
    try {
      const ack = await sendCommand(device.id, params);
      if (ack.status === "success" && ack.state) {
        onStateChange(device.id, ack.state);
      } else {
        toast("error", `${device.name}: ${ack.message}`);
      }
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Command failed");
    } finally {
      setPending(false);
    }
  }

  let summary = device.is_on ? "On" : "Off";
  if (device.is_on && device.kind === "fan") summary = `Speed ${device.fan_speed}`;
  if (device.is_on && device.kind === "ac") summary = `Cooling to ${device.ac_temperature}°C`;

  return (
    <article className={`card animate-fade-in flex flex-col p-5 transition ${device.is_online ? "" : "opacity-75"}`}>
      <div className="flex items-start justify-between gap-3">
        <div
          className={`flex size-12 items-center justify-center rounded-2xl transition-all duration-300 ${
            device.is_on ? style.active : style.idle
          }`}
        >
          <DeviceIcon
            kind={device.kind}
            className={`size-6 ${device.kind === "fan" && device.is_on ? "animate-spin" : ""}`}
            style={
              device.kind === "fan" && device.is_on
                ? { animationDuration: `${1.5 - device.fan_speed * 0.22}s` }
                : undefined
            }
          />
        </div>
        <Switch
          checked={device.is_on}
          disabled={disabled}
          label={`Turn ${device.name} ${device.is_on ? "off" : "on"}`}
          onChange={(value) => send({ is_on: value })}
        />
      </div>

      <div className="mt-4">
        <h3 className="font-semibold leading-tight">{device.name}</h3>
        <p className="mt-0.5 text-sm text-slate-500">
          {device.room} · {style.label}
        </p>
      </div>

      <p className={`mt-3 text-sm font-medium ${device.is_on ? style.accent : "text-slate-400"}`}>{summary}</p>

      {device.kind === "fan" && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Speed</p>
          <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1">
            {FAN_SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                disabled={disabled}
                onClick={() => send({ fan_speed: speed, is_on: true })}
                className={`rounded-lg py-1.5 text-sm font-medium transition disabled:cursor-not-allowed ${
                  device.fan_speed === speed
                    ? "bg-white text-sky-700 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {speed}
              </button>
            ))}
          </div>
        </div>
      )}

      {device.kind === "ac" && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Set point</p>
          <div className="flex items-center justify-between rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              aria-label="Lower temperature"
              disabled={disabled || device.ac_temperature <= AC_MIN}
              onClick={() => send({ ac_temperature: device.ac_temperature - 1 })}
              className="flex size-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-sm transition hover:text-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Minus className="size-4" />
            </button>
            <span className="text-lg font-semibold tabular-nums">{device.ac_temperature}°C</span>
            <button
              type="button"
              aria-label="Raise temperature"
              disabled={disabled || device.ac_temperature >= AC_MAX}
              onClick={() => send({ ac_temperature: device.ac_temperature + 1 })}
              className="flex size-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-sm transition hover:text-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="size-4" />
            </button>
          </div>
        </div>
      )}

      <div className="min-h-5 flex-1" />
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
        {pending ? (
          <span className="flex items-center gap-2 text-indigo-600">
            <Spinner className="size-3.5" /> Waiting for ack…
          </span>
        ) : (
          <span className="flex items-center gap-1" title="Live power from the heartbeat">
            <Zap className="size-3.5" /> {device.power_watts.toFixed(1)} W · seen {timeAgo(device.last_seen, now)}
          </span>
        )}
        <OnlineBadge online={device.is_online} />
      </div>
    </article>
  );
}
