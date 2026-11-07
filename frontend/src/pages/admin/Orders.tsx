import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { keepPreviousData, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowRight, Check, ClipboardCopy, Copy, CreditCard, Download, ExternalLink, Mail, MessageCircle, Minus, PackageCheck, Pencil, Phone, Plus, Printer, RefreshCw,
  Search, Send, Trash2, Truck, Wallet, X, XCircle,
} from "lucide-react";
import { del, download, errorMessage, get, post, put } from "@/lib/api";
import { date, dateTime, money, relative, PAYMENT_LABEL, STATUS_LABEL } from "@/lib/format";
import type { ProductCard, Quote } from "@/lib/types";
import { useAuth } from "@/context/AuthContext";
import { useStore } from "@/context/StoreContext";
import { useToast } from "@/context/ToastContext";
import { Modal, useConfirm } from "@/components/ui/Overlay";
import { PageLoader, Spinner, StatusPill } from "@/components/ui/Misc";
import { Checkbox, Field, Input, Select, Switch, Textarea } from "@/components/ui/Form";
import { AdminPage, Avatar, DataTable, FilterSelect, Pager, Panel, SearchBox, Tabs, Thumb, useBadges, useDebounced } from "@/components/admin/kit";
import { WalletMark } from "@/components/shop/WalletPay";
import { BookCourierModal, courierWords, useCourierInfo, type BookTarget } from "@/components/admin/courier";
import { Blossom } from "@/components/icons";
import { cn, telLink, whatsappLink } from "@/lib/utils";

const STATUSES = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"];
const PAYMENT_STATUSES = ["unpaid", "pending", "paid", "refunded"];
const COURIERS = ["Steadfast", "Pathao", "RedX", "Sundarban Courier", "SA Paribahan", "eCourier", "Paperfly", "Delivery Tiger", "Own delivery"];

/** The natural next step for each status — one click moves an order forward. */
const NEXT: Record<string, { status: string; short: string; label: string }> = {
  pending: { status: "confirmed", short: "Confirm", label: "Confirm order" },
  confirmed: { status: "processing", short: "Pack", label: "Mark as packed" },
  processing: { status: "shipped", short: "Ship", label: "Mark as shipped" },
  shipped: { status: "delivered", short: "Delivered", label: "Mark as delivered" },
};

const DONE_MESSAGE: Record<string, string> = {
  confirmed: "Order confirmed", processing: "Marked as packed", shipped: "Marked as shipped", delivered: "Marked as delivered", cancelled: "Order cancelled", returned: "Marked as returned",
};

interface OrderRow {
  id: number; orderNumber: string; createdAt: string; customerName: string; customerPhone: string; total: number; status: string; paymentStatus: string;
  paymentMethod: string; paymentMethodTitle: string | null; paymentTrxId: string | null; source: string; shippingZoneName: string | null; shippingCity: string;
  courierName: string | null; trackingNumber: string | null; courierProvider: string | null; courierStatus: string | null;
  itemCount: number; firstItem: string | null; image: string | null;
}

/** Courier + tracking dialog shown when an order is marked as shipped. */
function ShipModal({ orderIds, initial, open, onClose, onDone }: {
  orderIds: number[];
  initial?: { courierName: string | null; trackingNumber: string | null; trackingUrl: string | null };
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState({ courierName: "", trackingNumber: "", trackingUrl: "", notify: true });
  const [busy, setBusy] = useState(false);
  const single = orderIds.length === 1;
  useEffect(() => {
    if (open) setForm({ courierName: initial?.courierName ?? "", trackingNumber: initial?.trackingNumber ?? "", trackingUrl: initial?.trackingUrl ?? "", notify: true });
  }, [open, initial]);
  const save = async () => {
    setBusy(true);
    try {
      if (single) {
        if (form.courierName || form.trackingNumber) await put(`/api/admin/orders/${orderIds[0]}/shipping`, { courierName: form.courierName, trackingNumber: form.trackingNumber, trackingUrl: form.trackingUrl });
        await put(`/api/admin/orders/${orderIds[0]}/status`, { status: "shipped", notify: form.notify });
      } else {
        await post("/api/admin/orders/bulk-status", { ids: orderIds, status: "shipped", notify: form.notify });
      }
      toast.success(single ? "Marked as shipped" : `${orderIds.length} orders marked as shipped`);
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={single ? "Hand over to the courier" : `Ship ${orderIds.length} orders`}
      footer={<><button className="btn btn-outline btn-sm rounded-xl!" onClick={onClose}>Cancel</button><button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={busy}>{busy ? <Spinner className="size-4" /> : <><Truck className="size-4" /> Mark as shipped</>}</button></>}>
      <div className="space-y-4">
        {single ? (
          <>
            <Field label="Courier"><Input list="couriers-ship" value={form.courierName} onChange={(e) => setForm({ ...form, courierName: e.target.value })} placeholder="e.g. Steadfast" /></Field>
            <datalist id="couriers-ship">{COURIERS.map((c) => <option key={c} value={c} />)}</datalist>
            <Field label="Tracking / consignment number" hint="Optional — the customer sees it on their order page"><Input value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} /></Field>
            <Field label="Tracking link" hint="Optional"><Input value={form.trackingUrl} onChange={(e) => setForm({ ...form, trackingUrl: e.target.value })} placeholder="https://" /></Field>
          </>
        ) : <p className="text-sm text-stone-600">You can add courier and tracking numbers on each order afterwards.</p>}
        <Switch checked={form.notify} onChange={(notify) => setForm({ ...form, notify })} label="Notify the customer" description="By email (if they gave one) and SMS (if SMS is on)." />
      </div>
    </Modal>
  );
}

export function OrdersList() {
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const { data: badges } = useBadges();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<Set<number | string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [ship, setShip] = useState<number[] | null>(null);
  const [book, setBook] = useState<BookTarget[] | null>(null);
  const status = params.get("status") ?? "all";
  const page = Number(params.get("page") ?? 1);
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v && v !== "all" ? next.set(k, v) : next.delete(k);
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
    setSelected(new Set());
  };
  const query = { q: params.get("q"), status, paymentStatus: params.get("paymentStatus"), paymentMethod: params.get("paymentMethod"), from: params.get("from"), to: params.get("to") };
  const { data, isFetching } = useQuery({
    queryKey: ["admin", "orders", params.toString()],
    queryFn: () => get<{ items: OrderRow[]; total: number; page: number; totalPages: number; counts: { status: string; count: number }[] }>("/api/admin/orders", { ...query, page }),
    placeholderData: keepPreviousData,
  });
  const count = (s: string) => data?.counts.find((c) => c.status === s)?.count ?? 0;
  const all = data?.counts.reduce((s, c) => s + c.count, 0) ?? 0;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "orders"] });
    qc.invalidateQueries({ queryKey: ["admin", "badges"] });
    qc.invalidateQueries({ queryKey: ["admin", "dashboard"] });
  };

  const advance = async (o: OrderRow) => {
    const next = NEXT[o.status];
    if (!next) return;
    if (next.status === "shipped") return setShip([o.id]);
    setBusy(`row${o.id}`);
    try {
      await put(`/api/admin/orders/${o.id}/status`, { status: next.status, notify: true });
      toast.success(`#${o.orderNumber}: ${(DONE_MESSAGE[next.status] ?? "Updated").toLowerCase()}`);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const ids = [...selected].map(Number);
  const bulk = async (target: string) => {
    if (target === "shipped") return setShip(ids);
    if (target === "cancelled" && !(await confirm({ title: `Cancel ${ids.length} orders?`, message: "Their items go back into stock and customers with an email are notified.", danger: true, confirmLabel: "Cancel orders" }))) return;
    setBusy("bulk");
    try {
      const res = await post<{ updated: number; skipped: string[] }>("/api/admin/orders/bulk-status", { ids, status: target, notify: true });
      toast.success(`${res.updated} order${res.updated === 1 ? "" : "s"} → ${STATUS_LABEL[target]}${res.skipped.length ? ` (${res.skipped.length} already there)` : ""}`);
      setSelected(new Set());
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <AdminPage title="Orders" description="Confirm, pack and ship orders. Customers are kept updated by email and SMS at each step."
      actions={<>
        <button className="btn btn-outline btn-sm rounded-xl!" onClick={() => download("/api/admin/orders/export", query).catch((e) => toast.error(errorMessage(e)))}><Download className="size-4" /> Export CSV</button>
        <Link to="/admin/orders/new" className="btn btn-primary btn-sm rounded-xl!"><Plus className="size-4" /> New order</Link>
      </>}>
      {!!badges?.paymentsToVerify && (
        <Link to="/admin/payments" className="mb-4 flex items-center gap-3 rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50 to-white px-4 py-3 text-sm text-orange-900 transition hover:border-orange-300">
          <span className="grid size-9 place-items-center rounded-xl bg-orange-100 text-orange-600"><Wallet className="size-4" /></span>
          <span className="flex-1"><strong>{badges.paymentsToVerify}</strong> wallet payment{badges.paymentsToVerify === 1 ? " is" : "s are"} waiting for you to verify</span>
          <span className="flex items-center gap-1 font-medium">Review <ArrowRight className="size-4" /></span>
        </Link>
      )}
      <Tabs className="mb-4" value={status} onChange={(v) => set({ status: v })}
        tabs={[{ value: "all", label: "All", count: all }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s], count: count(s) }))]} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchBox className="w-full sm:w-80" value={params.get("q") ?? ""} onChange={(q) => set({ q })} placeholder="Order #, phone, name, TrxID, tracking…" />
        <FilterSelect label="Payment status" value={params.get("paymentStatus") ?? "all"} onChange={(v) => set({ paymentStatus: v })}
          options={[{ value: "all", label: "Any payment" }, ...PAYMENT_STATUSES.map((s) => ({ value: s, label: s === "pending" ? "To verify" : STATUS_LABEL[s] }))]} />
        <input type="date" className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-sm" value={params.get("from") ?? ""} onChange={(e) => set({ from: e.target.value || null })} aria-label="From date" />
        <input type="date" className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-sm" value={params.get("to")?.slice(0, 10) ?? ""} onChange={(e) => set({ to: e.target.value ? `${e.target.value}T23:59:59` : null })} aria-label="To date" />
      </div>

      {selected.size > 0 && (
        <div className="sticky top-[72px] z-20 mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-ink/10 bg-ink px-4 py-2.5 text-sm text-white shadow-xl">
          <span className="mr-1 font-medium">{selected.size} selected</span>
          {[["confirmed", "Confirm"], ["processing", "Mark packed"]].map(([s, label]) => (
            <button key={s} disabled={busy === "bulk"} onClick={() => bulk(s)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium transition hover:bg-white/20">{label}</button>
          ))}
          <button disabled={busy === "bulk"} onClick={() => setBook((data?.items ?? []).filter((o) => selected.has(o.id)).map((o) => ({ id: o.id, orderNumber: o.orderNumber, customerName: o.customerName })))}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium transition hover:bg-brand-dark"><Truck className="size-3.5" /> Book courier</button>
          {[["shipped", "Mark shipped"], ["delivered", "Mark delivered"]].map(([s, label]) => (
            <button key={s} disabled={busy === "bulk"} onClick={() => bulk(s)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium transition hover:bg-white/20">{label}</button>
          ))}
          <a href={`/admin/orders/invoices?ids=${ids.join(",")}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium transition hover:bg-white/20"><Printer className="size-3.5" /> Print invoices</a>
          <button disabled={busy === "bulk"} onClick={() => bulk("cancelled")} className="rounded-lg px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20">Cancel</button>
          {busy === "bulk" && <Spinner className="size-4" />}
          <button onClick={() => setSelected(new Set())} className="ml-auto rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Clear selection"><X className="size-4" /></button>
        </div>
      )}

      <DataTable
        rows={data?.items}
        loading={isFetching}
        rowKey={(o) => o.id}
        onRowClick={(o) => navigate(`/admin/orders/${o.id}`)}
        selected={selected}
        onToggle={(k) => setSelected((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
        onToggleAll={(keys) => setSelected(new Set(keys))}
        empty="No orders match these filters."
        columns={[
          { key: "order", header: "Order", cell: (o) => <div><p className="font-medium">#{o.orderNumber}</p>{o.source === "manual" && <span className="text-[11px] text-violet-600">Manual</span>}</div> },
          { key: "date", header: "Date", cell: (o) => <div className="whitespace-nowrap"><p>{date(o.createdAt)}</p><p className="text-xs text-stone-500">{relative(o.createdAt)}</p></div> },
          { key: "customer", header: "Customer", cell: (o) => <div><p className="font-medium">{o.customerName}</p><p className="text-xs text-stone-500">{o.customerPhone}</p></div> },
          { key: "items", header: "Items", cell: (o) => <div className="flex items-center gap-2"><Thumb src={o.image} className="size-9" /><div className="max-w-44"><p className="truncate text-xs">{o.firstItem}</p><p className="text-xs text-stone-500">{o.itemCount} {o.itemCount === 1 ? "item" : "items"}</p></div></div>, className: "hidden md:table-cell" },
          { key: "area", header: "Area", cell: (o) => <span className="text-xs text-stone-600">{o.shippingZoneName ?? o.shippingCity}</span>, className: "hidden 2xl:table-cell" },
          {
            key: "payment", header: "Payment", cell: (o) => (
              <div>
                <StatusPill status={o.paymentStatus} payment />
                <p className="mt-1 text-[11px] text-stone-500">{o.paymentMethodTitle}{o.paymentTrxId && <span className="ml-1 font-mono text-stone-600">· {o.paymentTrxId}</span>}</p>
              </div>
            ),
          },
          {
            key: "status", header: "Status", cell: (o) => (
              <div>
                <StatusPill status={o.status} />
                {o.courierName && o.trackingNumber && <p className="mt-1 text-[11px] text-stone-500"><Truck className="mr-0.5 inline size-3" />{o.courierName}{o.courierStatus && <span className="text-stone-400"> · {courierWords(o.courierStatus)}</span>}</p>}
              </div>
            ),
          },
          { key: "total", header: "Total", cell: (o) => <span className="font-semibold tabular-nums">{money(o.total)}</span>, className: "text-right" },
          {
            key: "next", header: "", className: "text-right", cell: (o) => NEXT[o.status] ? (
              <button onClick={(e) => { e.stopPropagation(); advance(o); }} disabled={busy === `row${o.id}`}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-brand hover:bg-brand hover:text-white">
                {busy === `row${o.id}` ? <Spinner className="size-3.5" /> : <>{NEXT[o.status].short} <ArrowRight className="size-3" /></>}
              </button>
            ) : null,
          },
        ]}
      />
      {data && <Pager page={data.page} totalPages={data.totalPages} total={data.total} onChange={(p) => set({ page: String(p) })} />}
      <ShipModal open={!!ship} orderIds={ship ?? []} onClose={() => setShip(null)} onDone={() => { setShip(null); setSelected(new Set()); refresh(); }} />
      <BookCourierModal open={!!book} orders={book ?? []} onClose={() => setBook(null)} onDone={() => { setBook(null); setSelected(new Set()); refresh(); }} />
    </AdminPage>
  );
}

interface OrderFull {
  id: number; orderNumber: string; accessKey: string; status: string; paymentStatus: string; paymentMethod: string; paymentMethodTitle: string | null;
  paymentTrxId: string | null; paymentSender: string | null; paidAmount: number; customerName: string; customerPhone: string; customerEmail: string | null;
  shippingAddress: string; shippingArea: string | null; shippingCity: string; shippingZoneName: string | null; notes: string | null;
  subtotal: number; discount: number; shippingFee: number; paymentFee: number; total: number; couponCode: string | null; courierName: string | null; trackingNumber: string | null;
  trackingUrl: string | null; adminNote: string | null; source: string; ip: string | null; createdAt: string; updatedAt: string;
  user: { id: number; name: string; email: string } | null;
  items: { id: number; productId: number | null; productName: string; productSlug: string | null; sku: string | null; colorName: string | null; sizeName: string | null; imageUrl: string | null; unitPrice: number; costPrice: number; quantity: number; lineTotal: number }[];
  events: { id: number; status: string | null; message: string; actor: string | null; isPublic: boolean; createdAt: string }[];
  profit: number;
  duplicateTrx: { id: number; orderNumber: string; status: string; customerName: string }[];
  customerHistory: { orders: { id: number; orderNumber: string; status: string; total: number; createdAt: string }[]; cancelledOrReturned: number };
  paymentType: "cod" | "manual" | "gateway"; paymentProvider: string | null; onlineStarted: boolean;
  courierProvider: string | null; consignmentId: string | null; courierStatus: string | null; courierCheckedAt: string | null; courierStatusLabel: string | null;
  cashToCollect: number; shippingZoneId: number | null;
}

/** Plain-text block to paste into a courier's merchant panel (Steadfast, Pathao, RedX…). */
function courierText(o: OrderFull) {
  const due = o.paymentStatus === "paid" ? 0 : Math.max(0, o.total - o.paidAmount);
  return [
    `Order: ${o.orderNumber}`,
    `Name: ${o.customerName}`,
    `Phone: ${o.customerPhone}`,
    `Address: ${[o.shippingAddress, o.shippingArea, o.shippingCity].filter(Boolean).join(", ")}`,
    `Cash to collect: ${money(due)}${due === 0 ? " (already paid)" : ""}`,
    `Items: ${o.items.map((i) => `${i.productName}${i.sizeName ? ` (${i.sizeName})` : ""} ×${i.quantity}`).join(", ")}`,
    o.notes ? `Note: ${o.notes}` : "",
  ].filter(Boolean).join("\n");
}

const REJECT_REASONS = ["We couldn't find this Transaction ID in our statement.", "The amount received doesn't match the order total.", "The payment came from a different number."];

export function OrderDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { payments } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: o, isLoading } = useQuery({ queryKey: ["admin", "order", id], queryFn: () => get<OrderFull>(`/api/admin/orders/${id}`) });
  const [statusForm, setStatusForm] = useState({ status: "", note: "", notify: true });
  const [payForm, setPayForm] = useState({ paymentStatus: "", paidAmount: "", trxId: "", sender: "" });
  const [ship, setShip] = useState({ courierName: "", trackingNumber: "", trackingUrl: "" });
  const [note, setNote] = useState({ message: "", isPublic: false });
  const [editing, setEditing] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const { data: courierInfo } = useCourierInfo();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState(REJECT_REASONS[0]);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!o) return;
    setStatusForm({ status: o.status, note: "", notify: true });
    setPayForm({ paymentStatus: o.paymentStatus, paidAmount: String(o.paidAmount || ""), trxId: o.paymentTrxId ?? "", sender: o.paymentSender ?? "" });
    setShip({ courierName: o.courierName ?? "", trackingNumber: o.trackingNumber ?? "", trackingUrl: o.trackingUrl ?? "" });
  }, [o]);

  if (isLoading || !o) return <PageLoader />;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "order", id] });
    qc.invalidateQueries({ queryKey: ["admin", "orders"] });
    qc.invalidateQueries({ queryKey: ["admin", "payments"] });
    qc.invalidateQueries({ queryKey: ["admin", "badges"] });
  };
  const run = async (key: string, fn: () => Promise<unknown>, success: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(success);
      refresh();
      return true;
    } catch (err) {
      toast.error(errorMessage(err));
      return false;
    } finally {
      setBusy(null);
    }
  };
  /** Like run(), but the server's own answer is the message shown. */
  const ask = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    try {
      toast.info(await fn());
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const isManager = user?.role !== "staff";
  const risky = o.customerHistory.cancelledOrReturned > 0;
  const next = NEXT[o.status];
  const released = o.status === "cancelled" || o.status === "returned";
  const method = payments.find((p) => p.key === o.paymentMethod);
  const online = o.paymentType === "gateway";
  const isWallet = o.paymentMethod !== "cod" && !online && (method?.type === "manual" || !!o.paymentTrxId);
  const courierReady = !!courierInfo?.providers.some((p) => p.ready);
  const canBook = !o.courierProvider && ["pending", "confirmed", "processing"].includes(o.status);
  const changeStatus = (status: string) => {
    if (status === "shipped") return courierReady && canBook ? setBookOpen(true) : setShipOpen(true);
    run("quick", () => put(`/api/admin/orders/${o.id}/status`, { status, notify: true }), DONE_MESSAGE[status] ?? "Status updated");
  };
  const bookTarget: BookTarget = { id: o.id, orderNumber: o.orderNumber, customerName: o.customerName, shippingCity: o.shippingCity, shippingArea: o.shippingArea, shippingZoneName: o.shippingZoneName, cashToCollect: o.cashToCollect };

  return (
    <AdminPage
      back="/admin/orders"
      docTitle={`Order #${o.orderNumber}`}
      title={<span className="flex flex-wrap items-center gap-3">Order #{o.orderNumber} <StatusPill status={o.status} /> <StatusPill status={o.paymentStatus} payment /></span>}
      description={`Placed ${dateTime(o.createdAt)}${o.source === "manual" ? " · created manually" : ""}`}
      actions={<>
        <a href={`/admin/orders/${o.id}/invoice`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm rounded-xl!"><Printer className="size-4" /> Invoice</a>
        <button className="btn btn-outline btn-sm rounded-xl!" disabled={busy === "resend"} title="Send the latest order update again by email/SMS"
          onClick={() => ask("resend", async () => (await post<{ message: string }>(`/api/admin/orders/${o.id}/resend`)).message)}><Send className="size-4" /> Resend update</button>
        <a href={`/order/${o.orderNumber}?key=${o.accessKey}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm rounded-xl!"><ExternalLink className="size-4" /> Customer view</a>
        {user?.role === "admin" && (
          <button className="btn btn-sm rounded-xl! text-rose-600 hover:bg-rose-50" aria-label="Delete order" onClick={async () => {
            if (!(await confirm({ title: `Delete order #${o.orderNumber}?`, message: "Stock is returned first if needed. This can't be undone.", danger: true, confirmLabel: "Delete order" }))) return;
            if (await run("delete", () => del(`/api/admin/orders/${o.id}`), "Order deleted")) navigate("/admin/orders");
          }}><Trash2 className="size-4" /></button>
        )}
      </>}
    >
      {/* Next step, front and centre */}
      {(next || !released) && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-stone-200 bg-gradient-to-r from-white to-blush/60 p-4">
          <span className="grid size-10 place-items-center rounded-xl bg-white text-brand shadow-sm"><PackageCheck className="size-5" /></span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">{next ? `Next step: ${next.label.toLowerCase()}` : "This order is complete"}</p>
            <p className="text-xs text-stone-500">{o.customerEmail ? "The customer is notified at each step." : "No email on this order — they're kept updated by SMS when it's on, or call/WhatsApp them."}</p>
          </div>
          {courierReady && canBook && o.status !== "pending" && (
            <button className="btn btn-dark btn-sm rounded-xl!" onClick={() => setBookOpen(true)}><Truck className="size-4" /> Book courier</button>
          )}
          {next && (
            <button className="btn btn-primary btn-sm rounded-xl!" disabled={busy === "quick"} onClick={() => changeStatus(next.status)}>
              {busy === "quick" ? <Spinner className="size-4" /> : <>{next.label} <ArrowRight className="size-4" /></>}
            </button>
          )}
          {!released && o.status !== "delivered" && (
            <button className="btn btn-outline btn-sm rounded-xl! hover:border-rose-600! hover:bg-rose-600!" disabled={busy === "quick"}
              onClick={async () => { if (await confirm({ title: `Cancel order #${o.orderNumber}?`, message: "Items go back into stock automatically.", danger: true, confirmLabel: "Cancel order" })) changeStatus("cancelled"); }}>
              <XCircle className="size-4" /> Cancel
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Panel title={`Items (${o.items.reduce((s, i) => s + i.quantity, 0)})`} bodyClass="p-0">
            <ul className="divide-y divide-stone-100">
              {o.items.map((i) => (
                <li key={i.id} className="flex items-center gap-4 px-5 py-4">
                  <Thumb src={i.imageUrl} className="size-14" />
                  <div className="min-w-0 flex-1 text-sm">
                    {i.productId ? <Link to={`/admin/products/${i.productId}`} className="font-medium hover:text-brand">{i.productName}</Link> : <p className="font-medium">{i.productName}</p>}
                    <p className="text-xs text-stone-500">{[i.colorName, i.sizeName && `Size ${i.sizeName}`, i.sku].filter(Boolean).join(" · ")}</p>
                    {isManager && i.costPrice > 0 && <p className="text-[11px] text-stone-400">Cost {money(i.costPrice)} · margin {money(i.unitPrice - i.costPrice)}</p>}
                  </div>
                  <span className="text-sm text-stone-500 tabular-nums">{money(i.unitPrice)} × {i.quantity}</span>
                  <span className="w-24 text-right text-sm font-semibold tabular-nums">{money(i.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-2 border-t border-stone-100 px-5 py-4 text-sm">
              <div className="flex justify-between"><dt className="text-stone-500">Subtotal</dt><dd className="tabular-nums">{money(o.subtotal)}</dd></div>
              {o.discount > 0 && <div className="flex justify-between text-emerald-700"><dt>Discount {o.couponCode && `(${o.couponCode})`}</dt><dd className="tabular-nums">−{money(o.discount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-stone-500">Delivery · {o.shippingZoneName ?? "—"}</dt><dd className="tabular-nums">{money(o.shippingFee, { free: true })}</dd></div>
              {o.paymentFee > 0 && <div className="flex justify-between"><dt className="text-stone-500">{o.paymentMethodTitle} charge</dt><dd className="tabular-nums">{money(o.paymentFee)}</dd></div>}
              <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(o.total)}</dd></div>
              {isManager && <div className="flex justify-between text-xs text-stone-500"><dt>Estimated gross profit</dt><dd className="tabular-nums">{money(o.profit)}</dd></div>}
            </dl>
          </Panel>

          <Panel title="Timeline" description="Public entries are shown to the customer on their order page">
            <form className="mb-6 space-y-3" onSubmit={(e) => { e.preventDefault(); if (!note.message.trim()) return; run("note", () => post(`/api/admin/orders/${o.id}/notes`, note), "Note added").then((ok) => ok && setNote({ message: "", isPublic: false })); }}>
              <Textarea rows={2} value={note.message} onChange={(e) => setNote({ ...note, message: e.target.value })} placeholder="Add a note — e.g. “Customer asked to deliver after 5pm”" />
              <div className="flex items-center justify-between">
                <Checkbox checked={note.isPublic} onChange={(isPublic) => setNote({ ...note, isPublic })} label="Show to customer" />
                <button className="btn btn-dark btn-sm rounded-xl!" disabled={busy === "note"}>Add note</button>
              </div>
            </form>
            <ol className="relative space-y-5 border-l border-stone-200 pl-6">
              {o.events.map((e) => (
                <li key={e.id} className="relative">
                  <span className={cn("absolute -left-[31px] top-1 grid size-4 place-items-center rounded-full ring-4 ring-white", e.status ? "bg-brand" : "bg-stone-300")} />
                  <p className="text-sm">{e.message}</p>
                  <p className="mt-0.5 text-xs text-stone-500">{dateTime(e.createdAt)} · {e.actor ?? "system"} {!e.isPublic && <span className="ml-1 rounded bg-stone-100 px-1.5 py-0.5 text-[10px]">internal</span>}</p>
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Payment" actions={<span className="flex items-center gap-2 text-xs text-stone-500">{method && <WalletMark method={method} size="sm" />}{o.paymentMethodTitle ?? o.paymentMethod}</span>}>
            {online && (
              <div className={cn("mb-4 flex items-start gap-3 rounded-xl p-3.5 text-sm", o.paymentStatus === "paid" ? "bg-emerald-50 text-emerald-900" : "bg-sky-50 text-sky-950")}>
                <CreditCard className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{o.paymentStatus === "paid" ? `Paid online via ${o.paymentProvider === "bkash" ? "bKash" : "SSLCommerz"}` : o.paymentStatus === "pending" ? "Paid online — needs a quick check (see timeline)" : released ? "Online payment never completed" : o.onlineStarted ? "Customer started paying but hasn't finished" : "Waiting for the customer to pay online"}</p>
                  <p className="mt-0.5 text-xs opacity-80">{o.paymentStatus === "paid" ? `TrxID ${o.paymentTrxId} · nothing for the courier to collect.` : "Payments are confirmed with the gateway automatically. Unpaid orders are released after the time set in Store & checkout."}</p>
                  {o.onlineStarted && o.paymentStatus === "unpaid" && (
                    <button className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold underline-offset-2 hover:underline" disabled={busy === "check"}
                      onClick={() => ask("check", async () => (await post<{ message: string }>(`/api/admin/orders/${o.id}/payment/check`)).message)}>
                      {busy === "check" ? <Spinner className="size-3.5" /> : <RefreshCw className="size-3.5" />} Check with the gateway now
                    </button>
                  )}
                </div>
              </div>
            )}
            {o.paymentStatus === "pending" && !online && (
              <div className="mb-4 rounded-xl border border-orange-200 bg-orange-50/70 p-3.5 text-sm text-orange-950">
                <p className="text-xs font-semibold uppercase tracking-wider text-orange-700">Customer says they paid</p>
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  <dt className="text-orange-800/70">Amount</dt><dd className="font-semibold tabular-nums">{money(o.total)}</dd>
                  {o.paymentSender && <><dt className="text-orange-800/70">From</dt><dd className="font-mono">{o.paymentSender}</dd></>}
                  {o.paymentTrxId && <><dt className="text-orange-800/70">TrxID</dt><dd className="flex items-center gap-1.5 font-mono font-semibold">{o.paymentTrxId}<button onClick={() => navigator.clipboard?.writeText(o.paymentTrxId!)} className="text-orange-700/70 hover:text-orange-900" aria-label="Copy TrxID"><Copy className="size-3.5" /></button></dd></>}
                </dl>
                {o.duplicateTrx.length > 0 && (
                  <p className="mt-3 flex gap-2 rounded-lg bg-rose-100 p-2 text-xs text-rose-800"><AlertTriangle className="size-4 shrink-0" />
                    <span>This TrxID is also on {o.duplicateTrx.map((d, i) => <span key={d.id}>{i > 0 && ", "}<Link className="font-semibold underline" to={`/admin/orders/${d.id}`}>#{d.orderNumber}</Link></span>)}. Check before verifying.</span>
                  </p>
                )}
                {rejecting ? (
                  <div className="mt-3 space-y-2">
                    <Select className="input-sm bg-white" value={reason} onChange={(e) => setReason(e.target.value)}>{REJECT_REASONS.map((r) => <option key={r}>{r}</option>)}</Select>
                    <div className="flex gap-2">
                      <button className="btn btn-sm flex-1 rounded-lg! bg-rose-600 text-white hover:bg-rose-700" disabled={busy === "pay"}
                        onClick={() => run("pay", () => put(`/api/admin/orders/${o.id}/payment`, { paymentStatus: "unpaid", note: reason, public: true }), "Customer asked to re-check the payment").then((ok) => ok && setRejecting(false))}>Confirm</button>
                      <button className="btn btn-outline btn-sm rounded-lg! bg-white" onClick={() => setRejecting(false)}>Back</button>
                    </div>
                    <p className="text-[11px] text-orange-800/70">The reason is shown on the customer's order page, where they can enter a corrected TrxID.</p>
                  </div>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <button className="btn btn-sm flex-1 rounded-lg! bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy === "pay"}
                      onClick={() => run("pay", () => put(`/api/admin/orders/${o.id}/payment`, { paymentStatus: "paid", paidAmount: o.total }), "Payment verified")}><Check className="size-4" /> Verify</button>
                    <button className="btn btn-outline btn-sm rounded-lg! bg-white hover:border-rose-600! hover:bg-rose-600!" onClick={() => setRejecting(true)}><X className="size-4" /> Not received</button>
                  </div>
                )}
              </div>
            )}
            {o.paymentStatus === "unpaid" && isWallet && !released && (
              <p className="mb-4 rounded-xl bg-stone-50 p-3 text-xs text-stone-600">Waiting for the customer to send {money(o.total)}. They can add the Transaction ID from their order page.</p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Status" className="col-span-2">
                <Select className="input-sm" value={payForm.paymentStatus} onChange={(e) => setPayForm({ ...payForm, paymentStatus: e.target.value, paidAmount: e.target.value === "paid" ? String(o.total) : e.target.value === "unpaid" || e.target.value === "refunded" ? "0" : payForm.paidAmount })}>
                  {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{PAYMENT_LABEL[s]}</option>)}
                </Select>
              </Field>
              <Field label="Amount received" hint={`Order total ${money(o.total)}`}><Input className="input-sm" inputMode="decimal" value={payForm.paidAmount} onChange={(e) => setPayForm({ ...payForm, paidAmount: e.target.value })} /></Field>
              <Field label="Paid from"><Input className="input-sm" value={payForm.sender} onChange={(e) => setPayForm({ ...payForm, sender: e.target.value })} /></Field>
              <Field label="Transaction ID" className="col-span-2"><Input className="input-sm font-mono uppercase" value={payForm.trxId} onChange={(e) => setPayForm({ ...payForm, trxId: e.target.value.toUpperCase() })} /></Field>
            </div>
            <button className="btn btn-outline btn-sm mt-3 w-full rounded-xl!" disabled={busy === "payment"}
              onClick={() => run("payment", () => put(`/api/admin/orders/${o.id}/payment`, { paymentStatus: payForm.paymentStatus, paidAmount: payForm.paidAmount ? Number(payForm.paidAmount) : null, trxId: payForm.trxId, sender: payForm.sender }), "Payment updated")}>Save payment</button>
          </Panel>

          <Panel title="Order status">
            <div className="space-y-3">
              <Select value={statusForm.status} onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })} className="input-sm">
                {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </Select>
              <Input className="input-sm" value={statusForm.note} onChange={(e) => setStatusForm({ ...statusForm, note: e.target.value })} placeholder="Note (optional, visible to customer)" />
              <Switch checked={statusForm.notify} onChange={(notify) => setStatusForm({ ...statusForm, notify })} label="Notify the customer" description={o.customerEmail ? `Email ${o.customerEmail} and SMS (if on)` : "By SMS, if SMS is on"} />
              {(statusForm.status === "cancelled" || statusForm.status === "returned") && statusForm.status !== o.status && <p className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">Items will be returned to stock automatically.</p>}
              <button className="btn btn-dark btn-sm w-full rounded-xl!" disabled={busy === "status" || (statusForm.status === o.status && !statusForm.note.trim())}
                onClick={() => run("status", () => put(`/api/admin/orders/${o.id}/status`, statusForm), "Status updated")}>
                {busy === "status" ? <Spinner className="size-4" /> : "Update status"}
              </button>
            </div>
          </Panel>

          <Panel title="Courier & tracking">
            {o.courierProvider ? (
              <div className="mb-4 space-y-3">
                <div className="rounded-xl border border-stone-200 p-3.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">{o.courierName}</p>
                    <span className="chip bg-violet-50 text-violet-700">{o.courierStatusLabel ?? "Booked"}</span>
                  </div>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    <dt className="text-stone-500">Consignment</dt><dd className="font-mono">{o.consignmentId}</dd>
                    <dt className="text-stone-500">Tracking</dt><dd className="flex items-center gap-1.5 font-mono">{o.trackingNumber}<button onClick={() => navigator.clipboard?.writeText(o.trackingNumber ?? "")} className="text-stone-400 hover:text-ink" aria-label="Copy tracking number"><Copy className="size-3" /></button></dd>
                    <dt className="text-stone-500">Rider collects</dt><dd className="font-semibold">{o.cashToCollect > 0 ? money(o.cashToCollect) : "Nothing (paid)"}</dd>
                    {o.courierCheckedAt && <><dt className="text-stone-500">Checked</dt><dd>{relative(o.courierCheckedAt)}</dd></>}
                  </dl>
                  <div className="mt-3 flex gap-2">
                    {o.trackingUrl && <a href={o.trackingUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm flex-1 rounded-xl!"><ExternalLink className="size-3.5" /> Track</a>}
                    <button className="btn btn-outline btn-sm flex-1 rounded-xl!" disabled={busy === "sync"}
                      onClick={() => ask("sync", async () => `${o.courierName}: ${(await post<{ label: string }>(`/api/admin/orders/${o.id}/courier/refresh`)).label}`)}>
                      {busy === "sync" ? <Spinner className="size-3.5" /> : <RefreshCw className="size-3.5" />} Refresh status
                    </button>
                  </div>
                </div>
                {courierInfo?.autoSync && <p className="text-[11px] text-stone-500">Status updates itself every hour — delivered parcels are marked Delivered, returned ones go back into stock.</p>}
              </div>
            ) : canBook && (
              <div className="mb-4">
                <button className="btn btn-primary btn-sm w-full rounded-xl!" onClick={() => setBookOpen(true)}><Truck className="size-4" /> {courierReady ? "Book courier" : "Book courier (connect one first)"}</button>
                <p className="mt-2 text-center text-[11px] text-stone-400">or enter a parcel you booked yourself:</p>
              </div>
            )}
            {/* Parcels booked through a courier API are managed above; hand-typed details are for everything else. */}
            {!o.courierProvider && (
              <div className="space-y-3">
                <Input className="input-sm" list="couriers" value={ship.courierName} onChange={(e) => setShip({ ...ship, courierName: e.target.value })} placeholder="Courier (e.g. Steadfast)" />
                <datalist id="couriers">{COURIERS.map((c) => <option key={c} value={c} />)}</datalist>
                <Input className="input-sm" value={ship.trackingNumber} onChange={(e) => setShip({ ...ship, trackingNumber: e.target.value })} placeholder="Tracking / consignment number" />
                <Input className="input-sm" value={ship.trackingUrl} onChange={(e) => setShip({ ...ship, trackingUrl: e.target.value })} placeholder="Tracking link (optional)" />
                <button className="btn btn-outline btn-sm w-full rounded-xl!" disabled={busy === "ship"} onClick={() => run("ship", () => put(`/api/admin/orders/${o.id}/shipping`, ship), "Courier details saved")}><Truck className="size-4" /> Save courier details</button>
              </div>
            )}
          </Panel>

          <Panel title="Customer" actions={<button onClick={() => setEditing(true)} className="text-xs text-brand hover:underline"><Pencil className="mr-1 inline size-3" />Edit</button>}>
            <div className="flex items-center gap-3">
              <Avatar name={o.customerName} />
              <div className="min-w-0">
                <p className="font-medium">{o.customerName}</p>
                {o.user ? <Link to={`/admin/customers/${o.user.id}`} className="text-xs text-brand hover:underline">Registered customer</Link> : <p className="text-xs text-stone-500">Guest checkout</p>}
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <a href={telLink(o.customerPhone)} className="btn btn-outline btn-sm flex-1 rounded-xl!"><Phone className="size-4" /> Call</a>
              <a href={whatsappLink("88" + o.customerPhone.replace(/^88/, ""), `Hello ${o.customerName}, this is about your order #${o.orderNumber}.`)} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm flex-1 rounded-xl!"><MessageCircle className="size-4" /> WhatsApp</a>
              {o.customerEmail && <a href={`mailto:${o.customerEmail}`} className="btn btn-outline btn-sm rounded-xl! px-3" aria-label="Email"><Mail className="size-4" /></a>}
            </div>
            <button className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 py-2 text-xs font-medium text-stone-600 transition hover:border-brand hover:text-brand"
              onClick={() => navigator.clipboard?.writeText(courierText(o)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); })}>
              {copied ? <><Check className="size-3.5 text-emerald-600" /> Copied — paste it into the courier panel</> : <><ClipboardCopy className="size-3.5" /> Copy details for courier</>}
            </button>
            <dl className="mt-4 space-y-2 text-sm">
              <div><dt className="text-xs text-stone-500">Phone</dt><dd className="font-mono">{o.customerPhone}</dd></div>
              {o.customerEmail && <div><dt className="text-xs text-stone-500">Email</dt><dd className="break-all">{o.customerEmail}</dd></div>}
              <div><dt className="text-xs text-stone-500">Delivery address</dt><dd>{[o.shippingAddress, o.shippingArea, o.shippingCity].filter(Boolean).join(", ")}</dd></div>
              {o.notes && <div><dt className="text-xs text-stone-500">Customer note</dt><dd className="rounded-lg bg-amber-50 p-2 text-amber-900">{o.notes}</dd></div>}
              {o.adminNote && <div><dt className="text-xs text-stone-500">Internal note</dt><dd>{o.adminNote}</dd></div>}
            </dl>
            {risky && <p className="mt-4 flex gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-800"><AlertTriangle className="size-4 shrink-0" />This phone number has {o.customerHistory.cancelledOrReturned} cancelled/returned order(s). Consider confirming by phone first.</p>}
            {o.customerHistory.orders.length > 0 && (
              <div className="mt-4 border-t border-stone-100 pt-4">
                <p className="mb-2 text-xs font-medium text-stone-500">Previous orders</p>
                <ul className="space-y-1.5 text-sm">
                  {o.customerHistory.orders.map((h) => (
                    <li key={h.id}><Link to={`/admin/orders/${h.id}`} className="flex items-center justify-between gap-2 hover:text-brand"><span>#{h.orderNumber}</span><StatusPill status={h.status} /><span className="tabular-nums">{money(h.total)}</span></Link></li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
        </div>
      </div>

      <EditCustomer order={o} open={editing} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); refresh(); }} />
      <ShipModal open={shipOpen} orderIds={[o.id]} initial={o} onClose={() => setShipOpen(false)} onDone={() => { setShipOpen(false); refresh(); }} />
      <BookCourierModal open={bookOpen} orders={[bookTarget]} onClose={() => setBookOpen(false)} onDone={() => { setBookOpen(false); refresh(); }} />
    </AdminPage>
  );
}

function EditCustomer({ order, open, onClose, onSaved }: { order: OrderFull; open: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ customerName: "", customerPhone: "", customerEmail: "", shippingAddress: "", shippingArea: "", shippingCity: "", notes: "", adminNote: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setForm({ customerName: order.customerName, customerPhone: order.customerPhone, customerEmail: order.customerEmail ?? "", shippingAddress: order.shippingAddress, shippingArea: order.shippingArea ?? "", shippingCity: order.shippingCity, notes: order.notes ?? "", adminNote: order.adminNote ?? "" });
  }, [open, order]);
  const save = async () => {
    setBusy(true);
    try {
      await put(`/api/admin/orders/${order.id}/details`, { ...form, customerEmail: form.customerEmail || null });
      toast.success("Order details updated");
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Edit customer & delivery" footer={<><button className="btn btn-outline btn-sm rounded-xl!" onClick={onClose}>Cancel</button><button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={busy}>{busy ? <Spinner className="size-4" /> : "Save"}</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><Input value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} /></Field>
        <Field label="Phone"><Input value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} /></Field>
        <Field label="Email" className="sm:col-span-2"><Input type="email" value={form.customerEmail} onChange={(e) => setForm({ ...form, customerEmail: e.target.value })} /></Field>
        <Field label="Address" className="sm:col-span-2"><Textarea rows={2} value={form.shippingAddress} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} /></Field>
        <Field label="Area"><Input value={form.shippingArea} onChange={(e) => setForm({ ...form, shippingArea: e.target.value })} /></Field>
        <Field label="City"><Input value={form.shippingCity} onChange={(e) => setForm({ ...form, shippingCity: e.target.value })} /></Field>
        <Field label="Customer note" className="sm:col-span-2"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        <Field label="Internal note" hint="Only visible to your team" className="sm:col-span-2"><Textarea rows={2} value={form.adminNote} onChange={(e) => setForm({ ...form, adminNote: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

interface Line { variantId: number; productId: number; name: string; image: string | null; size: string | null; color: string | null; price: number; quantity: number }

export function OrderCreate() {
  const { shippingZones, payments } = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", phone: "", email: "", address: "", area: "", city: "", zoneId: shippingZones[0]?.id ?? null as number | null, notes: "", paymentMethod: payments[0]?.key ?? "cod", paymentSender: "", paymentTrxId: "", couponCode: "" });
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const term = useDebounced(search.trim(), 250);
  const [busy, setBusy] = useState(false);
  const { data: results } = useQuery({
    queryKey: ["admin", "order-search", term],
    queryFn: () => get<{ products: ProductCard[] }>("/api/search/suggest", { q: term }),
    enabled: term.length >= 2,
  });
  const items = useMemo(() => lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })), [lines]);
  const { data: quote } = useQuery({
    queryKey: ["admin", "quote", items, form.zoneId, form.couponCode, form.paymentMethod],
    queryFn: () => post<Quote>("/api/checkout/quote", { items, zoneId: form.zoneId, couponCode: form.couponCode || null, paymentMethod: form.paymentMethod }),
    enabled: items.length > 0,
    placeholderData: (p) => p,
  });

  const addLine = (p: ProductCard, variantId: number) => {
    const v = p.variants.find((x) => x.id === variantId)!;
    setLines((ls) => ls.some((l) => l.variantId === variantId) ? ls.map((l) => (l.variantId === variantId ? { ...l, quantity: l.quantity + 1 } : l))
      : [...ls, { variantId, productId: p.id, name: p.name, image: p.image, size: v.size, color: v.color, price: p.finalPrice, quantity: 1 }]);
  };
  const create = async () => {
    if (!lines.length) return toast.error("Add at least one product.");
    setBusy(true);
    try {
      const res = await post<{ id: number; orderNumber: string }>("/api/admin/orders", { ...form, email: form.email || null, couponCode: form.couponCode || null, items });
      toast.success(`Order #${res.orderNumber} created`);
      navigate(`/admin/orders/${res.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const method = payments.find((p) => p.key === form.paymentMethod);

  return (
    <AdminPage back="/admin/orders" title="New order" description="Create an order taken by phone, Facebook or in person. Stock is deducted exactly like a website order.">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Panel title="Products">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products by name or SKU…" className="input pl-9" />
            </div>
            {term.length >= 2 && results && (
              <ul className="mt-3 max-h-80 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200">
                {results.products.length === 0 && <li className="p-4 text-sm text-stone-500">No products found.</li>}
                {results.products.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 p-3">
                    <Thumb src={p.image} className="size-10" />
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.name}</p><p className="text-xs text-stone-500">{money(p.finalPrice)}</p></div>
                    <div className="flex flex-wrap gap-1.5">
                      {p.variants.map((v) => (
                        <button key={v.id} disabled={!v.available} onClick={() => addLine(p, v.id)} className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through">
                          {[v.color, v.size].filter(Boolean).join(" / ") || "Add"}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <ul className="mt-4 divide-y divide-stone-100">
              {lines.map((l) => (
                <li key={l.variantId} className="flex items-center gap-3 py-3">
                  <Thumb src={l.image} className="size-12" />
                  <div className="min-w-0 flex-1 text-sm"><p className="font-medium">{l.name}</p><p className="text-xs text-stone-500">{[l.color, l.size].filter(Boolean).join(" / ")} · {money(l.price)}</p></div>
                  <div className="flex items-center gap-1">
                    <button className="grid size-8 place-items-center rounded-lg border border-stone-200" onClick={() => setLines((ls) => ls.map((x) => (x.variantId === l.variantId ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x)))} aria-label="Decrease"><Minus className="size-3.5" /></button>
                    <span className="w-8 text-center text-sm tabular-nums">{l.quantity}</span>
                    <button className="grid size-8 place-items-center rounded-lg border border-stone-200" onClick={() => setLines((ls) => ls.map((x) => (x.variantId === l.variantId ? { ...x, quantity: x.quantity + 1 } : x)))} aria-label="Increase"><Plus className="size-3.5" /></button>
                  </div>
                  <button className="text-stone-400 hover:text-rose-600" onClick={() => setLines((ls) => ls.filter((x) => x.variantId !== l.variantId))} aria-label="Remove"><X className="size-4" /></button>
                </li>
              ))}
              {!lines.length && <li className="py-6 text-center text-sm text-stone-500">Search above and click a size to add it.</li>}
            </ul>
            {quote?.lines.some((l) => l.message) && <ul className="mt-2 space-y-1 text-xs text-amber-700">{quote.lines.filter((l) => l.message).map((l) => <li key={l.variantId}>{l.name}: {l.message}</li>)}</ul>}
          </Panel>

          <Panel title="Customer & delivery">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Phone" required><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="01XXXXXXXXX" /></Field>
              <Field label="Email" className="sm:col-span-2"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field label="Delivery area" required>
                <Select value={form.zoneId ?? ""} onChange={(e) => setForm({ ...form, zoneId: Number(e.target.value) })}>
                  {shippingZones.map((z) => <option key={z.id} value={z.id}>{z.name} · {money(z.rate)}</option>)}
                </Select>
              </Field>
              <Field label="City"><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
              <Field label="Address" required className="sm:col-span-2"><Textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
              <Field label="Area"><Input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} /></Field>
              <Field label="Note"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            </div>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Payment">
            <div className="space-y-3">
              <Select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
                {payments.map((p) => <option key={p.key} value={p.key}>{p.title}{p.feePercent > 0 ? ` (+${p.feePercent}%)` : ""}</option>)}
              </Select>
              {method?.type === "manual" && <>
                <Input className="input-sm" value={form.paymentSender} onChange={(e) => setForm({ ...form, paymentSender: e.target.value })} placeholder={`${method.title} number paid from (optional)`} />
                <Input className="input-sm font-mono uppercase" value={form.paymentTrxId} onChange={(e) => setForm({ ...form, paymentTrxId: e.target.value.toUpperCase() })} placeholder="Transaction ID (optional)" />
              </>}
              <Input className="input-sm uppercase" value={form.couponCode} onChange={(e) => setForm({ ...form, couponCode: e.target.value.toUpperCase() })} placeholder="Coupon code (optional)" />
              {quote?.couponCode && <p className={cn("text-xs", quote.couponValid ? "text-emerald-700" : "text-rose-600")}>{quote.couponMessage}</p>}
            </div>
          </Panel>
          <Panel title="Summary">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-stone-500">Subtotal</dt><dd className="tabular-nums">{money(quote?.subtotal ?? 0)}</dd></div>
              {!!quote?.discount && <div className="flex justify-between text-emerald-700"><dt>Discount</dt><dd>−{money(quote.discount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-stone-500">Delivery</dt><dd className="tabular-nums">{money(quote?.shippingFee ?? 0, { free: true })}</dd></div>
              {!!quote?.paymentFee && <div className="flex justify-between"><dt className="text-stone-500">{method?.title} charge</dt><dd className="tabular-nums">{money(quote.paymentFee)}</dd></div>}
              <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(quote?.total ?? 0)}</dd></div>
            </dl>
            <button className="btn btn-primary mt-5 w-full rounded-xl!" onClick={create} disabled={busy || !lines.length}>{busy ? <Spinner className="size-4" /> : "Create order"}</button>
          </Panel>
        </div>
      </div>
    </AdminPage>
  );
}

/** One printable invoice. Rendered alone or several in a row for bulk printing. */
function InvoiceSheet({ o }: { o: OrderFull }) {
  const { general, commerce } = useStore();
  const due = o.paymentStatus === "paid" ? 0 : Math.max(0, o.total - o.paidAmount);
  return (
    <div className="invoice-sheet mx-auto max-w-[800px] bg-white p-10 font-sans text-sm shadow-xl print:max-w-none print:p-0 print:shadow-none">
      <div className="flex items-start justify-between border-b-2 border-brand pb-6">
        <div>
          {general.logoUrl ? <img src={general.logoUrl} alt={general.storeName} className="h-12 w-auto" /> : (
            <div className="flex items-center gap-2"><span className="grid size-10 place-items-center rounded-full bg-brand text-white"><Blossom className="size-6" /></span><span className="font-display text-2xl tracking-widest">{general.storeName.toUpperCase()}</span></div>
          )}
          <p className="mt-3 text-xs leading-relaxed text-stone-500">{general.address}<br />{general.phone} · {general.email}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-3xl tracking-wide text-brand">INVOICE</p>
          <p className="mt-2 font-medium">#{o.orderNumber}</p>
          <p className="text-xs text-stone-500">{date(o.createdAt)}</p>
          <p className="mt-2 inline-block rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase">{PAYMENT_LABEL[o.paymentStatus] ?? o.paymentStatus}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-8 py-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">Deliver to</p>
          <p className="mt-2 font-medium">{o.customerName}</p>
          <p>{o.customerPhone}</p>
          <p className="text-stone-600">{[o.shippingAddress, o.shippingArea, o.shippingCity].filter(Boolean).join(", ")}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">Payment</p>
          <p className="mt-2">{o.paymentMethodTitle ?? o.paymentMethod}</p>
          {o.paymentTrxId && <p className="text-stone-600">TrxID {o.paymentTrxId}</p>}
          {o.courierName && <p className="mt-2 text-stone-600">{o.courierName} {o.trackingNumber && `· ${o.trackingNumber}`}</p>}
        </div>
      </div>
      <table className="w-full">
        <thead><tr className="border-y border-stone-200 text-left text-[11px] uppercase tracking-wider text-stone-500"><th className="py-2">Item</th><th className="py-2 text-center">Qty</th><th className="py-2 text-right">Price</th><th className="py-2 text-right">Total</th></tr></thead>
        <tbody className="divide-y divide-stone-100">
          {o.items.map((i) => (
            <tr key={i.id}>
              <td className="py-3"><p className="font-medium">{i.productName}</p><p className="text-xs text-stone-500">{[i.colorName, i.sizeName && `Size ${i.sizeName}`, i.sku].filter(Boolean).join(" · ")}</p></td>
              <td className="py-3 text-center tabular-nums">{i.quantity}</td>
              <td className="py-3 text-right tabular-nums">{money(i.unitPrice)}</td>
              <td className="py-3 text-right font-medium tabular-nums">{money(i.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ml-auto mt-4 w-64 space-y-1.5 text-sm">
        <div className="flex justify-between"><span className="text-stone-500">Subtotal</span><span className="tabular-nums">{money(o.subtotal)}</span></div>
        {o.discount > 0 && <div className="flex justify-between"><span className="text-stone-500">Discount</span><span className="tabular-nums">−{money(o.discount)}</span></div>}
        <div className="flex justify-between"><span className="text-stone-500">Delivery</span><span className="tabular-nums">{money(o.shippingFee, { free: true })}</span></div>
        {o.paymentFee > 0 && <div className="flex justify-between"><span className="text-stone-500">{o.paymentMethodTitle} charge</span><span className="tabular-nums">{money(o.paymentFee)}</span></div>}
        <div className="flex justify-between border-t-2 border-ink pt-2 text-base font-bold"><span>Total ({commerce.currencyCode})</span><span className="tabular-nums">{money(o.total)}</span></div>
        {due > 0 && <div className="flex justify-between text-brand"><span>Amount due</span><span className="tabular-nums">{money(due)}</span></div>}
      </div>
      {o.notes && <p className="mt-6 rounded-lg bg-stone-50 p-3 text-xs">Note: {o.notes}</p>}
      <div className="mt-10 flex items-center justify-between border-t border-stone-200 pt-6 text-xs text-stone-500">
        <p>Thank you for shopping with {general.storeName}! 🌸</p>
        <p>{general.siteUrl || location.host}</p>
      </div>
    </div>
  );
}

function InvoiceFrame({ title, back, children }: { title: string; back: string; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  useEffect(() => { document.title = title; }, [title]);
  if (loading) return <PageLoader />;
  if (!user?.isTeam) return <div className="p-10 text-center"><Link to="/admin/login" className="btn btn-primary">Sign in</Link></div>;
  return (
    <div className="min-h-screen bg-stone-100 py-8 print:bg-white print:py-0">
      <style>{`@media print { .invoice-sheet + .invoice-sheet { break-before: page; } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[800px] justify-end gap-2 px-4">
        <Link to={back} className="btn btn-outline btn-sm rounded-xl!">Back</Link>
        <button onClick={() => window.print()} className="btn btn-primary btn-sm rounded-xl!"><Printer className="size-4" /> Print</button>
      </div>
      <div className="space-y-8 print:space-y-0">{children}</div>
    </div>
  );
}

export function Invoice() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: o } = useQuery({ queryKey: ["admin", "order", id], queryFn: () => get<OrderFull>(`/api/admin/orders/${id}`), enabled: !!user?.isTeam });
  return (
    <InvoiceFrame title={o ? `Invoice ${o.orderNumber}` : "Invoice"} back={`/admin/orders/${id}`}>
      {o ? <InvoiceSheet o={o} /> : <PageLoader />}
    </InvoiceFrame>
  );
}

/** Several invoices on one page (one per printed sheet) — opened from the orders list's bulk bar. */
export function Invoices() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const ids = (params.get("ids") ?? "").split(",").map(Number).filter((n) => n > 0).slice(0, 100);
  const results = useQueries({
    queries: ids.map((id) => ({ queryKey: ["admin", "order", String(id)], queryFn: () => get<OrderFull>(`/api/admin/orders/${id}`), enabled: !!user?.isTeam })),
  });
  const ready = results.every((r) => r.data);
  return (
    <InvoiceFrame title={`${ids.length} invoices`} back="/admin/orders">
      {!ready ? <PageLoader /> : results.map((r) => <InvoiceSheet key={r.data!.id} o={r.data!} />)}
    </InvoiceFrame>
  );
}
