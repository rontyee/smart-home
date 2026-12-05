import { AppShell } from "@/components/app-shell";

/**
 * Shared layout for the logged-in part of the app.
 *
 * It always renders {children}: the login check happens inside each page
 * (<RequireAuth>), so Next.js can pre-render and validate every page.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
