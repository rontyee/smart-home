"use client";

import { ArrowDownLeft, ArrowUpRight, Radio } from "lucide-react";
import { useState } from "react";
import { useMqtt } from "@/lib/mqtt";

type Filter = "all" | "commands" | "heartbeat" | "temperature";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "commands", label: "Commands" },
  { value: "heartbeat", label: "Heartbeats" },
  { value: "temperature", label: "Sensor" },
];

function matches(topic: string, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "commands") return topic.endsWith("/command") || topic.endsWith("/ack");
  if (filter === "heartbeat") return topic.endsWith("/heartbeat");
  return topic.startsWith("sensors/");
}

function channelColor(topic: string) {
  if (topic.endsWith("/command")) return "bg-indigo-50 text-indigo-700";
  if (topic.endsWith("/ack")) return "bg-emerald-50 text-emerald-700";
  if (topic.endsWith("/heartbeat")) return "bg-rose-50 text-rose-600";
  return "bg-amber-50 text-amber-700";
}

/** Live view of every MQTT message under our topic prefix — great for seeing the protocol at work. */
export function MqttLog() {
  const { log, config } = useMqtt();
  const [filter, setFilter] = useState<Filter>("all");
  const entries = log.filter((entry) => matches(entry.topic, filter));

  return (
    <section className="card flex flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <Radio className="size-4 text-indigo-600" /> Live MQTT traffic
          </h2>
          <p className="mt-0.5 font-mono text-xs text-slate-400">{config ? `${config.topic_prefix}/#` : "…"}</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                filter === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-4 max-h-80 space-y-1.5 overflow-y-auto pr-1">
        {entries.length === 0 && <li className="py-8 text-center text-sm text-slate-400">No messages yet…</li>}
        {entries.map((entry) => (
          <li key={entry.id} className="animate-fade-in flex gap-3 rounded-lg px-2 py-1.5 hover:bg-slate-50">
            <span
              title={entry.direction === "out" ? "Published by this browser" : "Received from the broker"}
              className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md ${
                entry.direction === "out" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500"
              }`}
            >
              {entry.direction === "out" ? <ArrowUpRight className="size-3.5" /> : <ArrowDownLeft className="size-3.5" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs">
                <span className={`truncate rounded px-1.5 py-0.5 font-mono ${channelColor(entry.topic)}`}>{entry.topic}</span>
                <span className="ml-auto shrink-0 tabular-nums text-slate-400">{entry.at.toLocaleTimeString()}</span>
              </div>
              <p className="mt-1 truncate font-mono text-xs text-slate-600" title={entry.payload}>
                {entry.payload}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
