import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, ShieldCheck, Smartphone, X } from "lucide-react";
import { errorMessage, get, put } from "@/lib/api";
import { dateTime, money, relative } from "@/lib/format";
import { useStore } from "@/context/StoreContext";
import { useToast } from "@/context/ToastContext";
import { Modal } from "@/components/ui/Overlay";
import { Spinner, StatusPill } from "@/components/ui/Misc";
import { Checkbox, Field, Select, Textarea } from "@/components/ui/Form";
import { AdminPage, Pager, Tabs } from "@/components/admin/kit";
import { WalletMark } from "@/components/shop/WalletPay";
import { cn } from "@/lib/utils";

interface PaymentRow {
  id: number; orderNumber: string; createdAt: string; customerName: string; customerPhone: string; total: number; paymentFee: number; paidAmount: number;
  paymentMethod: string; paymentMethodTitle: string | null; paymentTrxId: string | null; paymentSender: string | null; paymentStatus: string; status: string;
}
interface PaymentsData { items: PaymentRow[]; total: number; page: number; totalPages: number; duplicates: string[]; counts: { pending: number; unpaid: number; paid: number } }

const REASONS = [
  "We couldn't find this Transaction ID in our statement.",
  "The amount received doesn't match the order total.",
  "The payment came from a different number.",
];

function CopyText({ text, className }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" title="Copy" onClick={(e) => { e.stopPropagation(); navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1200); }); }}
      className={cn("inline-flex items-center gap-1.5 rounded-md px-1 transition hover:bg-stone-100", className)}>
      <span>{text}</span>{done ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3 text-stone-400" />}
    </button>
  );
}

/** One place to tick off bKash / Nagad payments against the wallet statement. */
export function PaymentsPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const { payments } = useStore();
  const [params, setParams] = useSearchParams();
  const state = params.get("state") ?? "pending";
  const page = Number(params.get("page") ?? 1);
  const [busy, setBusy] = useState<number | null>(null);
  const [reject, setReject] = useState<PaymentRow | null>(null);
  const [reason, setReason] = useState({ text: REASONS[0], custom: "", show: true });

  const { data, isFetching } = useQuery({
    queryKey: ["admin", "payments", state, page],
    queryFn: () => get<PaymentsData>("/api/admin/orders/payments", { state, page }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "payments"] });
    qc.invalidateQueries({ queryKey: ["admin", "badges"] });
    qc.invalidateQueries({ queryKey: ["admin", "orders"] });
  };

  const verify = async (row: PaymentRow) => {
    setBusy(row.id);
    try {
      await put(`/api/admin/orders/${row.id}/payment`, { paymentStatus: "paid", paidAmount: row.total });
      toast.success(`Payment for #${row.orderNumber} verified`);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const doReject = async () => {
    if (!reject) return;
    const note = reason.text === "other" ? reason.custom.trim() : reason.text;
    setBusy(reject.id);
    try {
      await put(`/api/admin/orders/${reject.id}/payment`, { paymentStatus: "unpaid", note: note || null, public: reason.show });
      toast.info(`Payment for #${reject.orderNumber} marked as not received`);
      setReject(null);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const wallets = payments.filter((p) => p.type === "manual");
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };

  return (
    <AdminPage title="Payments" description="Match bKash, Nagad and Rocket payments against your wallet statement, then verify them in one click.">
      <div className="mb-5 grid gap-3 lg:grid-cols-[1fr_auto]">
        <div className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blush text-brand"><Smartphone className="size-5" /></span>
          <p>Open your wallet app → <strong>Statement</strong>. For each payment below, find the same <strong>TrxID</strong> and check the amount, then tap <strong>Verify</strong>. Customers see the update on their order page right away.</p>
        </div>
        {wallets.length === 0 && (
          <Link to="/admin/settings/payments" className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
            <AlertTriangle className="size-4" /> No wallet is turned on yet — set up bKash
          </Link>
        )}
      </div>

      <Tabs className="mb-4" value={state} onChange={(v) => set({ state: v })} tabs={[
        { value: "pending", label: "To verify", count: data?.counts.pending },
        { value: "unpaid", label: "Waiting for payment", count: data?.counts.unpaid },
        { value: "paid", label: "Verified", count: data?.counts.paid },
        { value: "all", label: "All" },
      ]} />

      <div className={cn("space-y-3 transition-opacity", isFetching && data && "opacity-60")}>
        {!data && <div className="grid place-items-center py-20"><Spinner className="text-brand" /></div>}
        {data?.items.length === 0 && (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
            <ShieldCheck className="mx-auto size-10 text-emerald-500" />
            <p className="mt-3 font-medium">{state === "pending" ? "All caught up — no payments waiting." : "Nothing here yet."}</p>
            <p className="mt-1 text-sm text-stone-500">New wallet payments appear here automatically.</p>
          </div>
        )}
        {data?.items.map((r) => {
          const dup = !!r.paymentTrxId && data.duplicates.includes(r.paymentTrxId);
          const method = payments.find((p) => p.key === r.paymentMethod) ?? { key: r.paymentMethod, type: "manual" as const, title: r.paymentMethodTitle ?? r.paymentMethod, logoUrl: "" };
          return (
            <div key={r.id} className={cn("grid grid-cols-1 items-center gap-4 rounded-2xl border bg-white p-4 sm:p-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.4fr)_auto_auto]", dup ? "border-rose-200" : "border-stone-200")}>
              <div className="flex min-w-0 items-center gap-3">
                <WalletMark method={method} />
                <div className="min-w-0">
                  <Link to={`/admin/orders/${r.id}`} className="font-medium hover:text-brand">#{r.orderNumber}</Link>
                  <p className="truncate text-xs text-stone-500">{r.customerName} · {r.customerPhone}</p>
                  <p className="text-[11px] text-stone-400" title={dateTime(r.createdAt)}>{relative(r.createdAt)}</p>
                </div>
              </div>
              <div className="grid min-w-0 grid-cols-2 gap-3 text-sm">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">TrxID</p>
                  {r.paymentTrxId ? <CopyText text={r.paymentTrxId} className="-ml-1 font-mono font-medium tracking-wide" /> : <span className="text-stone-400">Not sent yet</span>}
                  {dup && <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600"><AlertTriangle className="size-3" /> Used on another order</p>}
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">Paid from</p>
                  {r.paymentSender ? <CopyText text={r.paymentSender} className="-ml-1 font-mono" /> : <span className="text-stone-400">—</span>}
                </div>
              </div>
              <div className="text-left lg:text-right">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">Expected</p>
                <p className="text-lg font-semibold tabular-nums">{money(r.total)}</p>
                {r.paymentFee > 0 && <p className="text-[11px] text-stone-500">incl. {money(r.paymentFee)} charge</p>}
              </div>
              <div className="flex items-center gap-2 lg:justify-end">
                {r.paymentStatus === "pending" ? (
                  <>
                    <button className="btn btn-sm rounded-xl! bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy === r.id} onClick={() => verify(r)}>
                      {busy === r.id ? <Spinner className="size-4" /> : <><Check className="size-4" /> Verify</>}
                    </button>
                    <button className="btn btn-outline btn-sm rounded-xl! hover:border-rose-600! hover:bg-rose-600!" disabled={busy === r.id} onClick={() => { setReason({ text: REASONS[0], custom: "", show: true }); setReject(r); }}>
                      <X className="size-4" /> Not received
                    </button>
                  </>
                ) : (
                  <div className="flex flex-col items-start gap-1 lg:items-end"><StatusPill status={r.paymentStatus} payment /><StatusPill status={r.status} /></div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {data && <Pager page={data.page} totalPages={data.totalPages} total={data.total} onChange={(p) => set({ page: String(p) })} />}

      <Modal open={!!reject} onClose={() => setReject(null)} title={`Payment not received · #${reject?.orderNumber ?? ""}`}
        footer={<><button className="btn btn-outline btn-sm rounded-xl!" onClick={() => setReject(null)}>Cancel</button><button className="btn btn-sm rounded-xl! bg-rose-600 text-white hover:bg-rose-700" onClick={doReject} disabled={busy === reject?.id}>Mark as not received</button></>}>
        <div className="space-y-4 text-sm">
          <p className="text-stone-600">The order goes back to <strong>waiting for payment</strong>. The customer can enter a corrected Transaction ID from their order page.</p>
          <Field label="Reason">
            <Select value={reason.text} onChange={(e) => setReason({ ...reason, text: e.target.value })}>
              {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
              <option value="other">Other…</option>
            </Select>
          </Field>
          {reason.text === "other" && <Textarea rows={2} value={reason.custom} onChange={(e) => setReason({ ...reason, custom: e.target.value })} placeholder="Explain what's wrong" />}
          <Checkbox checked={reason.show} onChange={(show) => setReason({ ...reason, show })} label="Show this reason to the customer" description="It appears on their order page timeline." />
        </div>
      </Modal>
    </AdminPage>
  );
}
