import type { Metadata } from "next";
import { RequireAuth } from "@/components/require-auth";
import { DevicesView } from "./_components/devices-view";

export const metadata: Metadata = { title: "Devices" };

export default function DevicesPage() {
  return (
    <RequireAuth>
      <DevicesView />
    </RequireAuth>
  );
}
