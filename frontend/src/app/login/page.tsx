"use client";

import { AirVent, Fan, House, Lightbulb, Thermometer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { status, login } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
  }, [status, router]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(username.trim(), password);
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid flex-1 lg:grid-cols-2">
      {/* Brand panel */}
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-12 text-white lg:flex lg:flex-col">
        <div className="flex items-center gap-2 text-lg font-semibold">
          <span className="flex size-9 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
            <House className="size-5" />
          </span>
          SmartHome
        </div>

        <div className="my-auto max-w-md">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">Your home, one dashboard away.</h1>
          <p className="mt-4 text-white/80">
            Monitor the room temperature and control lights, fans and the AC in real time — powered by Django, MQTT and
            Next.js.
          </p>

          <div className="mt-10 grid grid-cols-2 gap-3">
            {[
              { icon: Lightbulb, label: "Lights", value: "On · 9 W" },
              { icon: Fan, label: "Fan", value: "Speed 3" },
              { icon: AirVent, label: "AC", value: "Cooling to 24°" },
              { icon: Thermometer, label: "Room", value: "26.4 °C" },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur">
                <Icon className="size-5 text-white/90" />
                <p className="mt-3 text-sm text-white/70">{label}</p>
                <p className="font-medium">{value}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="text-sm text-white/60">Classroom demo project</p>
        <div className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full bg-white/10 blur-3xl" />
      </section>

      {/* Form */}
      <section className="flex items-center justify-center p-6">
        <form onSubmit={handleSubmit} className="card animate-fade-in w-full max-w-sm p-8">
          <div className="mb-6">
            <h2 className="text-2xl font-semibold tracking-tight">Welcome back</h2>
            <p className="mt-1 text-sm text-slate-500">Sign in to control your home.</p>
          </div>

          <label className="block text-sm font-medium text-slate-700" htmlFor="username">
            Username
          </label>
          <input
            id="username"
            autoComplete="username"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
          />

          <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
          />

          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-200 transition hover:bg-indigo-700 disabled:opacity-70"
          >
            {submitting && <Spinner className="size-4 border-white/40 border-t-white" />}
            Sign in
          </button>

          <p className="mt-6 text-center text-xs text-slate-400">
            Demo account: <span className="font-mono text-slate-600">demo</span> /{" "}
            <span className="font-mono text-slate-600">demo1234</span>
          </p>
        </form>
      </section>
    </main>
  );
}
