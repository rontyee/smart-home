"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { TemperatureReading } from "@/lib/types";

const HEIGHT = 200;
const PAD = { top: 16, right: 12, bottom: 24, left: 36 };

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** A small dependency-free SVG line chart with a hover tooltip. */
export function TemperatureChart({ readings }: { readings: TemperatureReading[] }) {
  const gradientId = useId();
  const [hover, setHover] = useState<number | null>(null);
  // Draw in real pixels (not a stretched viewBox) so text and dots stay crisp.
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [WIDTH, setWidth] = useState(640);

  useEffect(() => {
    const element = wrapperRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.max(240, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  if (readings.length < 2) {
    return (
      <div ref={wrapperRef} className="flex h-[200px] items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-400">
        Waiting for sensor data… (is the temperature_sensor service running?)
      </div>
    );
  }

  const values = readings.map((r) => r.temperature);
  const min = Math.floor(Math.min(...values) - 0.5);
  const max = Math.ceil(Math.max(...values) + 0.5);
  const times = readings.map((r) => new Date(r.recorded_at).getTime());
  const t0 = times[0]!;
  const t1 = times[times.length - 1]!;

  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + ((t - t0) / Math.max(1, t1 - t0)) * innerW;
  const y = (v: number) => PAD.top + (1 - (v - min) / Math.max(0.1, max - min)) * innerH;

  const points = readings.map((r, i) => [x(times[i]!), y(r.temperature)] as const);
  const line = points.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const area = `${line} L${points[points.length - 1]![0].toFixed(1)},${PAD.top + innerH} L${PAD.left},${PAD.top + innerH} Z`;

  const ticks = [min, (min + max) / 2, max];

  function handleMove(event: React.PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    let nearest = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(points[i]![0] - px) < Math.abs(points[nearest]![0] - px)) nearest = i;
    }
    setHover(nearest);
  }

  const hovered = hover !== null ? readings[hover] : undefined;
  const hoveredPoint = hover !== null ? points[hover] : undefined;

  return (
    <div ref={wrapperRef} className="relative">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-[200px] w-full touch-none"
        onPointerMove={handleMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label="Room temperature over time"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="rgb(99 102 241)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="rgb(99 102 241)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} stroke="rgb(226 232 240)" strokeDasharray="3 4" />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" className="fill-slate-400 text-[11px]">
              {tick.toFixed(0)}°
            </text>
          </g>
        ))}

        <path d={area} fill={`url(#${gradientId})`} />
        <path d={line} fill="none" stroke="rgb(79 70 229)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />

        <text x={PAD.left} y={HEIGHT - 4} className="fill-slate-400 text-[11px]">
          {formatTime(readings[0]!.recorded_at)}
        </text>
        <text x={WIDTH - PAD.right} y={HEIGHT - 4} textAnchor="end" className="fill-slate-400 text-[11px]">
          {formatTime(readings[readings.length - 1]!.recorded_at)}
        </text>

        {hoveredPoint && (
          <g>
            <line x1={hoveredPoint[0]} x2={hoveredPoint[0]} y1={PAD.top} y2={PAD.top + innerH} stroke="rgb(165 180 252)" />
            <circle cx={hoveredPoint[0]} cy={hoveredPoint[1]} r="4.5" fill="white" stroke="rgb(79 70 229)" strokeWidth="2.5" />
          </g>
        )}
      </svg>

      {hovered && hoveredPoint && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg"
          style={{ left: `${(hoveredPoint[0] / WIDTH) * 100}%` }}
        >
          <span className="font-semibold">{hovered.temperature.toFixed(1)}°C</span>
          <span className="text-white/60"> · {hovered.humidity.toFixed(0)}% · </span>
          {new Date(hovered.recorded_at).toLocaleTimeString()}
        </div>
      )}
    </div>
  );
}
