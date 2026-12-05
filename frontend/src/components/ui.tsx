"use client";

import { AirVent, Fan, Lightbulb, type LucideProps } from "lucide-react";
import type { DeviceKind } from "@/lib/types";

export function Spinner({ className = "size-6" }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={`inline-block animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600 ${className}`}
    />
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 ${
        checked ? "bg-indigo-600" : "bg-slate-300"
      }`}
    >
      <span
        className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export const KIND_STYLES: Record<DeviceKind, { label: string; idle: string; active: string; accent: string }> = {
  light: {
    label: "Light",
    idle: "bg-amber-50 text-amber-500",
    active: "bg-gradient-to-br from-amber-300 to-orange-400 text-white shadow-lg shadow-amber-200",
    accent: "text-amber-600",
  },
  fan: {
    label: "Fan",
    idle: "bg-sky-50 text-sky-500",
    active: "bg-gradient-to-br from-sky-400 to-blue-500 text-white shadow-lg shadow-sky-200",
    accent: "text-sky-600",
  },
  ac: {
    label: "Air Conditioner",
    idle: "bg-cyan-50 text-cyan-600",
    active: "bg-gradient-to-br from-cyan-400 to-indigo-500 text-white shadow-lg shadow-cyan-200",
    accent: "text-cyan-700",
  },
};

export function DeviceIcon({ kind, ...props }: { kind: DeviceKind } & LucideProps) {
  if (kind === "light") return <Lightbulb {...props} />;
  if (kind === "fan") return <Fan {...props} />;
  return <AirVent {...props} />;
}

export function OnlineBadge({ online }: { online: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${
        online ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
      }`}
    >
      <span className={`size-1.5 rounded-full ${online ? "bg-emerald-500" : "bg-slate-400"}`} />
      {online ? "Online" : "Offline"}
    </span>
  );
}
