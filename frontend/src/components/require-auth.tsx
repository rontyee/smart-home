"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";

/**
 * Shows its children only to a logged-in user; everyone else goes to /login.
 *
 * The token lives in the browser (localStorage), so the server always renders
 * the spinner and the browser decides after it loads. Each page wraps itself in
 * this component, so layouts can always render their {children}.
 */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
  }, [status, router]);

  if (status !== "authenticated") {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Spinner />
      </div>
    );
  }
  return children;
}
