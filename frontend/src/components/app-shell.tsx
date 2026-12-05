"use client";

import { Navbar } from "@/components/navbar";
import { ToastProvider } from "@/components/toast";
import { useAuth } from "@/lib/auth";
import { MqttProvider } from "@/lib/mqtt";

/** Navbar, MQTT connection and toasts shared by every page of the app. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();

  return (
    <MqttProvider>
      <ToastProvider>
        {status === "authenticated" && <Navbar />}
        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-8 sm:px-6">{children}</main>
      </ToastProvider>
    </MqttProvider>
  );
}
