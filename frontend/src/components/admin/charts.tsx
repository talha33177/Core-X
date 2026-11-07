import { useEffect, useRef, useState } from "react";
import { compact } from "@/lib/format";
import { cn } from "@/lib/utils";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / exp;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * exp;
}

/**
 * Single-series area chart: 2px line over a ~10% wash, hairline solid gridlines,
 * a crosshair that snaps to the nearest point, and a tooltip (value first, label second).
 */
export function AreaChart({ data, format, height = 260, label }: { data: { label: string; value: number; detail?: string }[]; format: (v: number) => string; height?: number; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { top: 16, right: 16, bottom: 28, left: 48 };
  const w = width - pad.left - pad.right;
  const h = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const x = (i: number) => pad.left + (data.length <= 1 ? w / 2 : (i / (data.length - 1)) * w);
  const y = (v: number) => pad.top + h - (v / max) * h;
  const line = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(" ");
  const area = data.length ? `${line} L${x(data.length - 1)},${pad.top + h} L${x(0)},${pad.top + h} Z` : "";
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const step = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(w / 70))));
  const last = data.length - 1;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left - pad.left;
    const i = Math.round((px / w) * (data.length - 1));
    setHover(Math.max(0, Math.min(last, i)));
  };

  return (
    <div ref={ref} className="relative" role="img" aria-label={label}>
      <svg width={width} height={height} className="block touch-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="cx-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--cx-primary)" stopOpacity="0.14" />
            <stop offset="100%" stopColor="var(--cx-primary)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={pad.left + w} y1={y(t)} y2={y(t)} stroke="#ece9e7" strokeWidth={1} />
            <text x={pad.left - 10} y={y(t)} dy="0.32em" textAnchor="end" className="fill-stone-400 text-[11px] tabular-nums">{compact(t)}</text>
          </g>
        ))}
        {data.map((d, i) => (i % step === 0 || i === last) && (i === last || last - i >= step / 2) ? (
          <text key={d.label} x={x(i)} y={height - 8} textAnchor="middle" className="fill-stone-400 text-[11px]">{d.label}</text>
        ) : null)}
        <path d={area} fill="url(#cx-area)" />
        <path d={line} fill="none" stroke="var(--cx-primary)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {data.length > 0 && hover === null && <circle cx={x(last)} cy={y(data[last].value)} r={4} fill="var(--cx-primary)" stroke="white" strokeWidth={2} />}
        {hover !== null && data[hover] && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + h} stroke="#d6d3d1" strokeWidth={1} />
            <circle cx={x(hover)} cy={y(data[hover].value)} r={5} fill="var(--cx-primary)" stroke="white" strokeWidth={2} />
          </g>
        )}
      </svg>
      {hover !== null && data[hover] && (
        <div className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-xl border border-stone-200 bg-white px-3 py-2 shadow-lg"
          style={{ left: Math.min(Math.max(x(hover) - 72, 0), width - 150) }}>
          <p className="text-base font-semibold text-ink">{format(data[hover].value)}</p>
          <p className="flex items-center gap-1.5 text-xs text-stone-500"><span className="h-0.5 w-3 rounded bg-brand" />{data[hover].label}</p>
          {data[hover].detail && <p className="mt-0.5 text-xs text-stone-500">{data[hover].detail}</p>}
        </div>
      )}
    </div>
  );
}

/** Horizontal bar list for one series: one colour for every bar, value at the tip. */
export function BarList({ items, format = (v) => String(v), className }: { items: { label: React.ReactNode; value: number; key: string }[]; format?: (v: number) => string; className?: string }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className={cn("space-y-3", className)}>
      {items.map((it) => (
        <li key={it.key} className="group" title={`${it.key}: ${format(it.value)}`}>
          <div className="mb-1 flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-stone-700">{it.label}</span>
            <span className="shrink-0 font-medium tabular-nums text-ink">{format(it.value)}</span>
          </div>
          <div className="h-2 rounded-full bg-stone-100">
            <div className="h-full rounded-full bg-brand transition-all duration-700 group-hover:bg-brand-dark" style={{ width: `${(it.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
