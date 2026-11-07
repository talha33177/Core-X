import { useEffect, useState, type ReactNode } from "react";
import { Link, useBlocker } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Plus, Search, Trash2, X } from "lucide-react";
import { get } from "@/lib/api";
import { Spinner } from "@/components/ui/Misc";
import { Modal } from "@/components/ui/Overlay";
import { cn } from "@/lib/utils";

export interface Badges {
  pendingOrders: number; paymentsToVerify: number; pendingReviews: number; unreadMessages: number;
  latestOrder: { id: number; orderNumber: string; customerName: string; total: number; source: string } | null;
}

/** Sidebar counts, polled every 30 s (also in background tabs, so new-order alerts still arrive). */
export function useBadges(enabled = true) {
  return useQuery({ queryKey: ["admin", "badges"], queryFn: () => get<Badges>("/api/admin/dashboard/badges"), refetchInterval: 30_000, refetchIntervalInBackground: true, enabled });
}

/** Warns before closing the tab or leaving the page while a form has unsaved changes. */
export function useUnsavedGuard(dirty: boolean) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
  return (
    <Modal open={blocker.state === "blocked"} onClose={() => blocker.reset?.()} size="sm" title="Leave without saving?"
      footer={<>
        <button className="btn btn-outline btn-sm rounded-xl!" onClick={() => blocker.reset?.()}>Keep editing</button>
        <button className="btn btn-sm rounded-xl! bg-rose-600 text-white hover:bg-rose-700" onClick={() => blocker.proceed?.()}>Discard changes</button>
      </>}>
      <p className="text-sm text-stone-600">You have changes that haven't been saved yet. If you leave now, they'll be lost.</p>
    </Modal>
  );
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function AdminPage({ title, description, actions, back, children, docTitle }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: string; children: ReactNode; docTitle?: string }) {
  // Rich (JSX) titles pass a plain-text docTitle for the browser tab.
  const tab = docTitle ?? (typeof title === "string" ? title : "Admin");
  useEffect(() => {
    document.title = `${tab} · Admin`;
  }, [tab]);
  return (
    <div className="mx-auto max-w-[1400px]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {back && (
            <Link to={back} className="mb-2 inline-flex items-center gap-1.5 text-sm text-stone-500 hover:text-ink">
              <ArrowLeft className="size-4" /> Back
            </Link>
          )}
          <h1 className="truncate font-sans text-2xl font-semibold tracking-tight text-ink">{title}</h1>
          {description && <p className="mt-1 text-sm text-stone-500">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ title, description, actions, children, className, bodyClass }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn("rounded-2xl border border-stone-200 bg-white", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-5 py-4">
          <div>
            {title && <h2 className="font-sans text-[15px] font-semibold text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-stone-500">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={cn("p-5", bodyClass)}>{children}</div>
    </section>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs, className }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode; count?: number }[]; className?: string }) {
  return (
    <div className={cn("no-scrollbar flex gap-1 overflow-x-auto border-b border-stone-200", className)}>
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)}
          className={cn("relative flex shrink-0 items-center gap-2 px-3.5 py-2.5 text-sm font-medium transition", value === t.value ? "text-ink" : "text-stone-500 hover:text-ink")}>
          {t.label}
          {t.count !== undefined && <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", value === t.value ? "bg-ink text-white" : "bg-stone-100 text-stone-600")}>{t.count}</span>}
          {value === t.value && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand" />}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return (
    <div className="inline-flex rounded-xl bg-stone-100 p-1">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)} className={cn("rounded-lg px-3 py-1.5 text-xs font-medium transition", value === o.value ? "bg-white text-ink shadow-sm" : "text-stone-500 hover:text-ink")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder = "Search…", className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  const [text, setText] = useState(value);
  const debounced = useDebounced(text, 300);
  useEffect(() => {
    if (debounced !== value) onChange(debounced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  useEffect(() => setText(value), [value]);
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder}
        className="h-10 w-full rounded-xl border border-stone-200 bg-white pl-9 pr-8 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10" />
      {text && <button onClick={() => setText("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-ink" aria-label="Clear"><X className="size-4" /></button>}
    </div>
  );
}

export function FilterSelect({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
      className="h-10 rounded-xl border border-stone-200 bg-white px-3 pr-8 text-sm outline-none focus:border-brand">
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  className?: string;
}

export function DataTable<T>({
  columns, rows, rowKey, onRowClick, loading, empty, selected, onToggle, onToggleAll, className,
}: {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string | number;
  onRowClick?: (row: T) => void;
  loading?: boolean;
  empty?: ReactNode;
  selected?: Set<string | number>;
  onToggle?: (key: string | number) => void;
  onToggleAll?: (keys: (string | number)[]) => void;
  className?: string;
}) {
  const keys = rows?.map(rowKey) ?? [];
  const allSelected = !!selected && keys.length > 0 && keys.every((k) => selected.has(k));
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-stone-200 bg-white", className)}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-100 bg-stone-50/70 text-left text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              {selected && (
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" className="size-4 accent-[var(--cx-primary)]" checked={allSelected} onChange={() => onToggleAll?.(allSelected ? [] : keys)} aria-label="Select all" />
                </th>
              )}
              {columns.map((c) => <th key={c.key} className={cn("whitespace-nowrap px-4 py-3", c.className)}>{c.header}</th>)}
            </tr>
          </thead>
          <tbody className={cn("divide-y divide-stone-100 transition-opacity", loading && rows && "opacity-50")}>
            {!rows && loading && (
              <tr><td colSpan={columns.length + (selected ? 1 : 0)} className="py-16 text-center"><Spinner className="text-brand" /></td></tr>
            )}
            {rows?.length === 0 && (
              <tr><td colSpan={columns.length + (selected ? 1 : 0)} className="px-4 py-14 text-center text-sm text-stone-500">{empty ?? "Nothing here yet."}</td></tr>
            )}
            {rows?.map((row) => {
              const key = rowKey(row);
              return (
                <tr key={key} onClick={() => onRowClick?.(row)} className={cn("transition-colors", onRowClick && "cursor-pointer hover:bg-stone-50", selected?.has(key) && "bg-blush/50")}>
                  {selected && (
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" className="size-4 accent-[var(--cx-primary)]" checked={selected.has(key)} onChange={() => onToggle?.(key)} aria-label="Select row" />
                    </td>
                  )}
                  {columns.map((c) => <td key={c.key} className={cn("px-4 py-3 align-middle", c.className)}>{c.cell(row)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Pager({ page, totalPages, total, onChange }: { page: number; totalPages: number; total: number; onChange: (p: number) => void }) {
  if (totalPages <= 1) return <p className="mt-3 text-xs text-stone-500">{total} total</p>;
  return (
    <div className="mt-4 flex items-center justify-between text-sm">
      <span className="text-stone-500">Page {page} of {totalPages} · {total} total</span>
      <div className="flex gap-2">
        <button className="btn btn-outline btn-sm rounded-xl!" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
        <button className="btn btn-outline btn-sm rounded-xl!" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>Next</button>
      </div>
    </div>
  );
}

/** Stat tile: label · value (proportional figures) · signed delta vs the previous period. */
export function StatCard({ label, value, delta, hint, icon, hero }: { label: string; value: ReactNode; delta?: number | null; hint?: string; icon?: ReactNode; hero?: boolean }) {
  const up = (delta ?? 0) >= 0;
  return (
    <div className={cn("rounded-2xl border border-stone-200 bg-white p-5", hero && "bg-gradient-to-br from-white to-blush/70")}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-stone-500">{label}</p>
        {icon && <span className="grid size-9 place-items-center rounded-xl bg-blush text-brand">{icon}</span>}
      </div>
      <p className={cn("mt-2 font-sans font-semibold tracking-tight text-ink", hero ? "text-4xl sm:text-5xl" : "text-2xl")}>{value}</p>
      {(delta !== undefined && delta !== null) || hint ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-stone-500">
          {delta !== undefined && delta !== null && (
            <span className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium", up ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>
              {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
              {Math.abs(delta).toFixed(Math.abs(delta) < 10 ? 1 : 0)}%
            </span>
          )}
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function pctChange(current: number, previous: number) {
  if (!previous) return current ? 100 : null;
  return ((current - previous) / previous) * 100;
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="label">{label}</label>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-white p-1.5 pr-3 focus-within:border-brand">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} onChange={(e) => onChange(e.target.value.toUpperCase())} className="size-9 cursor-pointer rounded-lg border-0 bg-transparent p-0" aria-label={label} />
        <input value={value} onChange={(e) => onChange(e.target.value)} className="w-full bg-transparent font-mono text-sm uppercase outline-none" maxLength={7} />
      </div>
    </div>
  );
}

export function TagsInput({ value, onChange, placeholder = "Type and press Enter" }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState("");
  const add = () => {
    const parts = text.split(",").map((t) => t.trim()).filter(Boolean);
    if (parts.length) onChange([...new Set([...value, ...parts])]);
    setText("");
  };
  return (
    <div className="flex min-h-[50px] flex-wrap items-center gap-1.5 rounded-[calc(var(--cx-radius)*0.7)] border border-line bg-white px-2.5 py-2 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10">
      {value.map((t) => (
        <span key={t} className="chip bg-stone-100 text-ink">{t}<button type="button" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`Remove ${t}`}><X className="size-3" /></button></span>
      ))}
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={value.length ? "" : placeholder}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1)); }}
        onBlur={add} className="min-w-24 flex-1 bg-transparent px-1 text-sm outline-none" />
    </div>
  );
}

export function KeyValueEditor({ items, onChange, keyLabel = "Label", valueLabel = "Value" }: { items: { label: string; value: string }[]; onChange: (v: { label: string; value: string }[]) => void; keyLabel?: string; valueLabel?: string }) {
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="flex gap-2">
          <input className="input input-sm w-2/5" placeholder={keyLabel} value={it.label} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <input className="input input-sm flex-1" placeholder={valueLabel} value={it.value} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
          <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="grid size-10 shrink-0 place-items-center rounded-xl text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove"><Trash2 className="size-4" /></button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, { label: "", value: "" }])} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand"><Plus className="size-4" /> Add row</button>
    </div>
  );
}

export function SaveBar({ dirty, saving, onSave, onReset, label = "Save changes" }: { dirty: boolean; saving: boolean; onSave: () => void; onReset?: () => void; label?: string }) {
  const guard = useUnsavedGuard(dirty && !saving);
  useEffect(() => {
    if (!dirty) return;
    // Ctrl/⌘ + S saves, like a desktop app.
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (!saving) onSave(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dirty, saving, onSave]);
  return (
    <>
      <div className={cn("sticky bottom-4 z-20 mt-6 flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white/95 px-5 py-3 shadow-[0_10px_40px_-15px_rgba(0,0,0,.25)] backdrop-blur transition", dirty ? "opacity-100" : "pointer-events-none translate-y-2 opacity-0")}>
        <p className="flex items-center gap-2 text-sm text-stone-600"><span className="size-2 animate-pulse rounded-full bg-amber-500" />Unsaved changes <kbd className="hidden rounded border border-stone-200 px-1 text-[10px] text-stone-400 sm:inline">Ctrl S</kbd></p>
        <div className="flex gap-2">
          {onReset && <button className="btn btn-outline btn-sm rounded-xl!" onClick={onReset} disabled={saving}>Discard</button>}
          <button className="btn btn-primary btn-sm rounded-xl!" onClick={onSave} disabled={saving}>{saving ? <Spinner className="size-4" /> : label}</button>
        </div>
      </div>
      {guard}
    </>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
  return <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-blush text-xs font-semibold text-brand", className)}>{letters || "?"}</span>;
}

export function Thumb({ src, className }: { src?: string | null; className?: string }) {
  return src ? <img src={src} alt="" loading="lazy" className={cn("size-11 shrink-0 rounded-lg bg-stone-100 object-cover", className)} /> : <span className={cn("size-11 shrink-0 rounded-lg bg-stone-100", className)} />;
}
