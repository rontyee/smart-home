"use client";

import { House, LayoutDashboard, LogOut, PlugZap } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useMqtt, type MqttStatus } from "@/lib/mqtt";

const LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/devices", label: "Devices", icon: PlugZap },
];

const STATUS_STYLE: Record<MqttStatus, { dot: string; text: string; label: string }> = {
  connected: { dot: "bg-emerald-500", text: "text-emerald-700", label: "MQTT connected" },
  connecting: { dot: "bg-amber-400 animate-pulse", text: "text-amber-700", label: "Connecting…" },
  reconnecting: { dot: "bg-amber-400 animate-pulse", text: "text-amber-700", label: "Reconnecting…" },
  offline: { dot: "bg-rose-500", text: "text-rose-700", label: "MQTT offline" },
};

export function Navbar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { status, config } = useMqtt();
  const style = STATUS_STYLE[status];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/70 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href="/dashboard" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-md shadow-indigo-200">
            <House className="size-4" />
          </span>
          SmartHome
        </Link>

        <nav className="flex items-center gap-1">
          {LINKS.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="size-4" />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <span
            title={config ? `${config.ws_url}\nprefix: ${config.topic_prefix}` : undefined}
            className={`hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium md:inline-flex ${style.text}`}
          >
            <span className={`size-2 rounded-full ${style.dot}`} />
            {style.label}
          </span>
          <span className="hidden text-sm text-slate-600 sm:inline">{user?.first_name || user?.username}</span>
          <button
            type="button"
            onClick={logout}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <LogOut className="size-4" />
            <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
