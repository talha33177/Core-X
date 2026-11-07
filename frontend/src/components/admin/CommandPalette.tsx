import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CornerDownLeft, Search, ShoppingBag, Shirt, User, Zap } from "lucide-react";
import { get } from "@/lib/api";
import { money, relative } from "@/lib/format";
import { Spinner, StatusPill } from "@/components/ui/Misc";
import { Thumb, useDebounced } from "@/components/admin/kit";
import { cn } from "@/lib/utils";

export interface PaletteLink { label: string; to: string; group: string; Icon: ComponentType<{ className?: string }>; keywords?: string }

interface SearchResult {
  orders: { id: number; orderNumber: string; customerName: string; customerPhone: string; total: number; status: string; paymentStatus: string; createdAt: string }[];
  products: { id: number; name: string; sku: string | null; status: string; finalPrice: number; totalStock: number; image: string | null }[];
  customers: { id: number; name: string; email: string; phone: string | null }[];
}

interface Row { key: string; to: string; render: (active: boolean) => React.ReactNode }

/** Ctrl/⌘ + K: jump to any admin page or find an order, product or customer from anywhere. */
export function CommandPalette({ open, onClose, links }: { open: boolean; onClose: () => void; links: PaletteLink[] }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const term = useDebounced(q.trim(), 200);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setActive(0);
    const t = setTimeout(() => input.current?.focus(), 10);
    return () => clearTimeout(t);
  }, [open]);

  const { data, isFetching } = useQuery({
    queryKey: ["admin", "search", term],
    queryFn: ({ signal }) => get<SearchResult>("/api/admin/search", { q: term }, signal),
    enabled: open && term.length >= 2,
    placeholderData: (p) => p,
  });

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const pages = links.filter((l) => !needle || `${l.label} ${l.group} ${l.keywords ?? ""}`.toLowerCase().includes(needle)).slice(0, needle ? 6 : 9);
    const groups: { title: string; rows: Row[] }[] = [];
    if (term.length >= 2 && data) {
      if (data.orders.length)
        groups.push({
          title: "Orders",
          rows: data.orders.map((o) => ({
            key: `o${o.id}`, to: `/admin/orders/${o.id}`,
            render: () => (
              <>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blush text-brand"><ShoppingBag className="size-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">#{o.orderNumber} · {o.customerName}</span>
                  <span className="block truncate text-xs text-stone-500">{o.customerPhone} · {relative(o.createdAt)}</span>
                </span>
                <StatusPill status={o.status} className="hidden sm:inline-flex" />
                <span className="w-20 text-right text-sm tabular-nums">{money(o.total)}</span>
              </>
            ),
          })),
        });
      if (data.products.length)
        groups.push({
          title: "Products",
          rows: data.products.map((p) => ({
            key: `p${p.id}`, to: `/admin/products/${p.id}`,
            render: () => (
              <>
                <Thumb src={p.image} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  <span className="block truncate text-xs text-stone-500">{[p.sku, `${p.totalStock} in stock`].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="text-sm tabular-nums">{money(p.finalPrice)}</span>
              </>
            ),
          })),
        });
      if (data.customers.length)
        groups.push({
          title: "Customers",
          rows: data.customers.map((c) => ({
            key: `c${c.id}`, to: `/admin/customers/${c.id}`,
            render: () => (
              <>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-500"><User className="size-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.name}</span>
                  <span className="block truncate text-xs text-stone-500">{[c.phone, c.email].filter(Boolean).join(" · ")}</span>
                </span>
              </>
            ),
          })),
        });
    }
    if (pages.length)
      groups.push({
        title: needle ? "Pages & actions" : "Jump to",
        rows: pages.map((l) => ({
          key: `l${l.to}${l.label}`, to: l.to,
          render: () => (
            <>
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-600"><l.Icon className="size-4" /></span>
              <span className="min-w-0 flex-1 text-sm">{l.label}<span className="ml-2 text-xs text-stone-400">{l.group}</span></span>
              <ArrowRight className="size-4 text-stone-300" />
            </>
          ),
        })),
      });
    return groups;
  }, [q, term, data, links]);

  const flat = rows.flatMap((g) => g.rows);
  useEffect(() => setActive(0), [q, data]);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;
  const go = (row?: Row) => {
    if (!row) return;
    navigate(row.to);
    onClose();
  };
  let index = -1;

  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-start justify-center p-3 pt-[10vh] sm:p-6 sm:pt-[12vh]">
      <div className="absolute inset-0 animate-[fade-in_.15s] bg-ink/40 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Search the admin" className="relative w-full max-w-2xl animate-[fade-up_.25s_cubic-bezier(.22,1,.36,1)] overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5">
        <div className="flex items-center gap-3 border-b border-stone-100 px-4">
          <Search className="size-5 text-stone-400" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(flat.length - 1, a + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              else if (e.key === "Enter") { e.preventDefault(); go(flat[active]); }
              else if (e.key === "Escape") onClose();
            }}
            placeholder="Search orders, phone, TrxID, products, customers or pages…"
            className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-stone-400"
          />
          {isFetching && <Spinner className="size-4 text-brand" />}
          <kbd className="hidden rounded-md border border-stone-200 px-1.5 py-0.5 text-[10px] text-stone-500 sm:block">Esc</kbd>
        </div>
        <div ref={list} className="max-h-[60vh] overflow-y-auto p-2">
          {rows.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-stone-500">{term.length >= 2 && !isFetching ? `Nothing found for “${term}”.` : "Type at least 2 characters to search."}</p>
          )}
          {rows.map((g) => (
            <div key={g.title} className="mb-1">
              <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-stone-400">{g.title}</p>
              {g.rows.map((r) => {
                index++;
                const i = index;
                return (
                  <button key={r.key} data-index={i} onMouseMove={() => setActive(i)} onClick={() => go(r)}
                    className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors", active === i ? "bg-blush" : "hover:bg-stone-50")}>
                    {r.render(active === i)}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-stone-100 bg-stone-50/70 px-4 py-2 text-[11px] text-stone-500">
          <span className="flex items-center gap-3"><span>↑↓ to move</span><span className="flex items-center gap-1"><CornerDownLeft className="size-3" /> to open</span></span>
          <span className="flex items-center gap-1"><Zap className="size-3 text-brand" /> Tip: paste a phone number or bKash TrxID</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export const PALETTE_ACTIONS: PaletteLink[] = [
  { label: "Create a new order", to: "/admin/orders/new", group: "Action", Icon: ShoppingBag, keywords: "add phone facebook manual" },
  { label: "Add a new product", to: "/admin/products/new", group: "Action", Icon: Shirt, keywords: "create item panjabi" },
];
