"use client";

import { Droplets, Plus, Power, Thermometer, Wifi, Zap } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { DeviceCard } from "@/components/device-card";
import { MqttLog } from "@/components/mqtt-log";
import { TemperatureChart } from "@/components/temperature-chart";
import { Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo, useNow, usePolling } from "@/lib/hooks";
import type { Device, DeviceParams, TemperatureReading, TemperatureSummary } from "@/lib/types";

const RANGES = [
  { minutes: 15, label: "15m" },
  { minutes: 60, label: "1h" },
  { minutes: 360, label: "6h" },
];
const POLL_MS = 5000;

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function DashboardView() {
  const { user } = useAuth();
  const now = useNow();
  const [minutes, setMinutes] = useState(15);

  // Monitoring data comes from the Django REST API (which the MQTT listener services keep up to date).
  const devices = usePolling(() => api<Device[]>("/devices/"), POLL_MS);
  const summary = usePolling(() => api<TemperatureSummary>("/temperature/latest/"), POLL_MS);
  const history = usePolling(() => api<TemperatureReading[]>(`/temperature/?minutes=${minutes}`), POLL_MS, minutes);

  // After an ack arrives, show the confirmed state right away (no need to wait for the next poll).
  const { setData: setDevices } = devices;
  const applyState = useCallback(
    (id: string, state: DeviceParams) =>
      setDevices((current) => current?.map((d) => (d.id === id ? { ...d, ...state } : d)) ?? current),
    [setDevices],
  );

  const deviceList = devices.data ?? [];
  const latest = summary.data?.latest;
  const stats = summary.data?.last_hour;
  const onCount = deviceList.filter((d) => d.is_on).length;
  const onlineCount = deviceList.filter((d) => d.is_online).length;
  const totalPower = deviceList.reduce((sum, d) => sum + d.power_watts, 0);
  const apiError = devices.error ?? summary.error ?? history.error;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">
            {greeting()}, {user?.first_name || user?.username}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">Home overview</h1>
        </div>
        <Link
          href="/devices"
          className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-indigo-200 transition hover:bg-indigo-700"
        >
          <Plus className="size-4" /> Add device
        </Link>
      </div>

      {apiError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {apiError}
        </p>
      )}

      {/* Temperature + summary */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
                <Thermometer className="size-4 text-indigo-500" />
                {latest?.room ?? "Room"} temperature
              </p>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="text-5xl font-semibold tracking-tight tabular-nums">
                  {latest ? latest.temperature.toFixed(1) : "--"}
                  <span className="text-2xl text-slate-400">°C</span>
                </span>
                {latest && (
                  <span className="flex items-center gap-1 text-sm text-slate-500">
                    <Droplets className="size-4 text-sky-500" /> {latest.humidity.toFixed(0)}%
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {latest ? `${latest.sensor_id} · updated ${timeAgo(latest.recorded_at, now)}` : "No readings yet"}
              </p>
            </div>

            <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
              {RANGES.map((range) => (
                <button
                  key={range.minutes}
                  type="button"
                  onClick={() => setMinutes(range.minutes)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                    minutes === range.minutes ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {range.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            {history.data ? <TemperatureChart readings={history.data} /> : <div className="h-[200px]" />}
          </div>

          <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-center">
            {[
              { label: "Min (1h)", value: stats?.min },
              { label: "Avg (1h)", value: stats?.avg },
              { label: "Max (1h)", value: stats?.max },
            ].map(({ label, value }) => (
              <div key={label}>
                <dt className="text-xs text-slate-400">{label}</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">{value != null ? `${value.toFixed(1)}°` : "--"}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="grid gap-4">
          {[
            { icon: Power, label: "Devices on", value: `${onCount} / ${deviceList.length}`, tint: "from-indigo-500 to-violet-500" },
            { icon: Wifi, label: "Online", value: `${onlineCount} / ${deviceList.length}`, tint: "from-emerald-400 to-teal-500" },
            { icon: Zap, label: "Power now", value: `${totalPower.toFixed(0)} W`, tint: "from-amber-400 to-orange-500" },
          ].map(({ icon: Icon, label, value, tint }) => (
            <div key={label} className="card flex items-center gap-4 p-5">
              <span className={`flex size-11 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md ${tint}`}>
                <Icon className="size-5" />
              </span>
              <div>
                <p className="text-sm text-slate-500">{label}</p>
                <p className="text-2xl font-semibold tabular-nums">{value}</p>
              </div>
            </div>
          ))}
        </section>
      </div>

      {/* Devices */}
      <section>
        <h2 className="mb-4 text-lg font-semibold">Devices</h2>
        {!devices.data && !devices.error ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : deviceList.length === 0 ? (
          <div className="card flex flex-col items-center gap-3 p-10 text-center">
            <p className="text-slate-500">No devices yet. Register a light, fan or AC to control it here.</p>
            <Link href="/devices" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700">
              Register a device →
            </Link>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {deviceList.map((device) => (
              <DeviceCard key={device.id} device={device} now={now} onStateChange={applyState} />
            ))}
          </div>
        )}
      </section>

      <MqttLog />
    </div>
  );
}
