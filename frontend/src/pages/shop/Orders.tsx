import { useEffect, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, Check, CircleX, Clock3, CreditCard, ExternalLink, Lock, MapPin, Package, PackageCheck, Printer, Search, Truck } from "lucide-react";
import { errorMessage, get, post } from "@/lib/api";
import { date, dateTime, money } from "@/lib/format";
import { PENDING_PURCHASE_KEY, track } from "@/lib/analytics";
import type { OrderView } from "@/lib/types";
import { useStore } from "@/context/StoreContext";
import { useToast } from "@/context/ToastContext";
import { CopyButton, EmptyState, Img, PageLoader, Spinner, StatusPill, useTitle } from "@/components/ui/Misc";
import { Field, Input } from "@/components/ui/Form";
import { Petals } from "@/components/shop/Petals";
import { SendMoneyGuide, WalletFields, walletBrand } from "@/components/shop/WalletPay";
import { Blossom } from "@/components/icons";
import { cn, whatsappLink } from "@/lib/utils";

const STEPS = [
  { key: "pending", label: "Placed", Icon: Check },
  { key: "confirmed", label: "Confirmed", Icon: PackageCheck },
  { key: "processing", label: "Packed", Icon: Package },
  { key: "shipped", label: "On the way", Icon: Truck },
  { key: "delivered", label: "Delivered", Icon: Blossom },
];

export function Timeline({ order }: { order: OrderView }) {
  const released = order.status === "cancelled" || order.status === "returned";
  const current = STEPS.findIndex((s) => s.key === order.status);
  if (released) {
    return (
      <div className="flex items-center gap-3 rounded-card bg-rose-50 p-5 text-rose-800">
        <CircleX className="size-6 shrink-0" />
        <div>
          <p className="font-medium">This order was {order.status}.</p>
          <p className="text-sm text-rose-700/80">If you have questions, please contact us.</p>
        </div>
      </div>
    );
  }
  return (
    <ol className="grid grid-cols-5 gap-1">
      {STEPS.map((s, i) => {
        const done = i <= current;
        const event = order.events.find((e) => e.status === s.key);
        return (
          <li key={s.key} className="relative flex flex-col items-center text-center">
            {i > 0 && <span className={cn("absolute right-1/2 top-5 h-0.5 w-full -translate-y-1/2", i <= current ? "bg-brand" : "bg-line")} />}
            <span className={cn("relative z-10 grid size-10 place-items-center rounded-full border-2 transition", done ? "border-brand bg-brand text-white" : "border-line bg-white text-stone-300", i === current && "ring-4 ring-brand/15")}>
              <s.Icon className="size-4" />
            </span>
            <span className={cn("mt-2 text-[11px] font-medium sm:text-xs", done ? "text-ink" : "text-muted")}>{s.label}</span>
            {event && <span className="hidden text-[10px] text-muted sm:block">{date(event.createdAt, { day: "numeric", month: "short" })}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** Wallet payment state on the customer's order page: pay / submit, verifying, or verified. */
function WalletPayment({ order }: { order: OrderView }) {
  const accessKey = order.accessKey;
  const { general } = useStore();
  const toast = useToast();
  const qc = useQueryClient();
  const p = order.payment!;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ sender: order.paymentSender ?? "", trx: "" });
  const [errors, setErrors] = useState<{ sender?: string; trx?: string }>({});
  const [busy, setBusy] = useState(false);
  const brand = walletBrand(p.key);
  const verifying = order.paymentStatus === "pending";
  const paid = order.paymentStatus === "paid";

  const submit = async () => {
    const e: typeof errors = {};
    if (!/^01[3-9]\d{8}$/.test(form.sender.replace(/\D/g, "").replace(/^88/, ""))) e.sender = `Enter the ${p.title} number you paid from.`;
    if (!/^[A-Z0-9]{6,20}$/.test(form.trx)) e.trx = "Enter the Transaction ID from your payment SMS.";
    setErrors(e);
    if (Object.keys(e).length || !accessKey) return;
    setBusy(true);
    try {
      await post<OrderView>(`/api/orders/${order.orderNumber}/payment`, { key: accessKey, sender: form.sender, trxId: form.trx });
      await Promise.all([qc.invalidateQueries({ queryKey: ["order", order.orderNumber] }), qc.invalidateQueries({ queryKey: ["account", "order", order.orderNumber] })]);
      setEditing(false);
      toast.success("Thank you! We'll verify your payment shortly.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (paid)
    return (
      <section className="card flex items-center gap-4 p-5 sm:p-6">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600"><BadgeCheck className="size-6" /></span>
        <div className="text-sm"><p className="font-medium">{p.title} payment received</p><p className="text-muted">Thank you! TrxID {order.paymentTrxId}</p></div>
      </section>
    );

  if (verifying && !editing)
    return (
      <section className="card relative overflow-hidden p-5 sm:p-6" style={{ background: `linear-gradient(120deg, ${brand.soft}, white 65%)` }}>
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white shadow-sm" style={{ color: brand.color }}><Clock3 className="size-5" /></span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">We're verifying your {p.title} payment</p>
            <p className="mt-1 text-muted">TrxID <strong className="font-mono text-ink">{order.paymentTrxId}</strong>{order.paymentSender && <> from <strong className="text-ink">{order.paymentSender}</strong></>}. We'll confirm your order as soon as it's checked.</p>
            {p.canSubmit && <button onClick={() => setEditing(true)} className="mt-3 text-xs font-medium text-brand hover:underline">Entered the wrong Transaction ID? Update it</button>}
          </div>
        </div>
      </section>
    );

  if (!p.awaitingPayment && !editing) return null;
  return (
    <SendMoneyGuide method={{ ...p, type: "manual" }} amount={order.total} fee={order.paymentFee} reference={order.orderNumber}>
      {p.canSubmit ? (
        <>
          <WalletFields method={p} idPrefix="op-" sender={form.sender} trx={form.trx} errors={errors}
            onSender={(sender) => setForm((f) => ({ ...f, sender }))} onTrx={(trx) => setForm((f) => ({ ...f, trx }))} />
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? <Spinner className="size-4" /> : "Submit payment"}</button>
            {editing && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button>}
            {general.whatsApp && <a href={whatsappLink(general.whatsApp, `Payment for order ${order.orderNumber}`)} target="_blank" rel="noreferrer" className="text-xs text-muted hover:text-brand">Need help? WhatsApp us</a>}
          </div>
        </>
      ) : general.whatsApp && (
        <a href={whatsappLink(general.whatsApp, `Payment for order ${order.orderNumber}`)} target="_blank" rel="noreferrer" className="btn btn-dark btn-sm">Send the TrxID on WhatsApp</a>
      )}
    </SendMoneyGuide>
  );
}

/** Card / bKash-gateway payment on the order page: pay (or retry), or a receipt once paid. */
function OnlinePayment({ order }: { order: OrderView }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const online = order.online!;
  const gateway = online.provider === "bkash" ? "bKash" : "SSLCommerz";
  const pay = async () => {
    if (!order.accessKey) return;
    setBusy(true);
    try {
      const res = await post<{ paid: boolean; url: string | null }>(`/api/orders/${order.orderNumber}/pay`, { key: order.accessKey });
      if (res.url) {
        window.location.assign(res.url);
        return;
      }
      await qc.invalidateQueries({ queryKey: ["order", order.orderNumber] });
      toast.success("Your payment has been received. Thank you!");
    } catch (err) {
      toast.error(errorMessage(err));
    }
    setBusy(false);
  };

  if (order.paymentStatus === "paid" || order.paymentStatus === "pending")
    return (
      <section className="card flex items-center gap-4 p-5 sm:p-6">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600"><BadgeCheck className="size-6" /></span>
        <div className="text-sm"><p className="font-medium">Paid online with {online.title}</p><p className="text-muted">Thank you! {order.paymentTrxId && <>Transaction {order.paymentTrxId}</>}</p></div>
      </section>
    );
  if (!online.canPay) return null;
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center gap-3 bg-gradient-to-r from-ink to-[color-mix(in_oklab,var(--cx-ink)_70%,var(--cx-primary))] px-5 py-4 text-white">
        <CreditCard className="size-5" />
        <p className="font-display text-lg">Complete your payment</p>
        <Lock className="ml-auto size-4 text-white/60" />
      </div>
      <div className="space-y-4 p-5 sm:p-6">
        <p className="text-sm text-muted">Your items are reserved. Pay <strong className="text-ink">{money(order.total)}</strong> on the secure {gateway} page to confirm your order — you'll come straight back here.</p>
        <button className="btn btn-primary w-full sm:w-auto" onClick={pay} disabled={busy}>{busy ? <Spinner className="size-4" /> : <><Lock className="size-4" /> Pay {money(order.total)} now</>}</button>
      </div>
    </section>
  );
}

export function OrderDetails({ order, actions }: { order: OrderView; actions?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <section className="card p-5 sm:p-7">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-muted">Order</p>
              <p className="font-display text-2xl">#{order.orderNumber}</p>
              <p className="text-sm text-muted">{dateTime(order.createdAt)}</p>
            </div>
            <div className="flex flex-wrap gap-2"><StatusPill status={order.status} /><StatusPill status={order.paymentStatus} payment /></div>
          </div>
          <Timeline order={order} />
          {order.trackingNumber && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-blush p-4 text-sm">
              <span className="flex items-center gap-2"><Truck className="size-4 text-brand" /> {order.courierName ?? "Courier"} · <strong>{order.trackingNumber}</strong> <CopyButton text={order.trackingNumber} /></span>
              {order.trackingUrl && <a href={order.trackingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand">Track parcel <ExternalLink className="size-3.5" /></a>}
            </div>
          )}
        </section>

        {order.payment && <WalletPayment order={order} />}
        {order.online && <OnlinePayment order={order} />}

        <section className="card p-5 sm:p-7">
          <h3 className="mb-4 font-display text-xl">Items</h3>
          <ul className="divide-y divide-line">
            {order.items.map((i, idx) => (
              <li key={idx} className="flex gap-4 py-4">
                <Img src={i.imageUrl} alt={i.productName} className="aspect-product w-16 shrink-0 rounded-lg object-cover" />
                <div className="min-w-0 flex-1 text-sm">
                  {i.productSlug ? <Link to={`/product/${i.productSlug}`} className="font-medium hover:text-brand">{i.productName}</Link> : <p className="font-medium">{i.productName}</p>}
                  <p className="text-muted">{[i.colorName, i.sizeName && `Size ${i.sizeName}`].filter(Boolean).join(" · ")}</p>
                  <p className="text-muted">{money(i.unitPrice)} × {i.quantity}</p>
                </div>
                <span className="text-sm font-semibold">{money(i.lineTotal)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <aside className="space-y-6">
        <section className="card p-5 sm:p-6">
          <h3 className="mb-4 font-display text-lg">Summary</h3>
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
            {order.discount > 0 && <div className="flex justify-between text-emerald-700"><dt>Discount {order.couponCode && `(${order.couponCode})`}</dt><dd>−{money(order.discount)}</dd></div>}
            <div className="flex justify-between"><dt className="text-muted">Delivery {order.shippingZoneName && `· ${order.shippingZoneName}`}</dt><dd>{money(order.shippingFee, { free: true })}</dd></div>
            {order.paymentFee > 0 && <div className="flex justify-between"><dt className="text-muted">{order.paymentMethodTitle} charge</dt><dd>{money(order.paymentFee)}</dd></div>}
          </dl>
          <div className="mt-4 flex justify-between border-t border-line pt-4"><span className="font-medium">Total</span><span className="text-xl font-semibold">{money(order.total)}</span></div>
          <p className="mt-3 text-xs text-muted">Payment: {order.paymentMethodTitle ?? order.paymentMethod}{order.paymentTrxId && ` · TrxID ${order.paymentTrxId}`}</p>
        </section>
        <section className="card p-5 sm:p-6 text-sm">
          <h3 className="mb-3 flex items-center gap-2 font-display text-lg"><MapPin className="size-4 text-brand" /> Delivery address</h3>
          <p className="font-medium">{order.customerName}</p>
          <p className="text-muted">{order.customerPhone}</p>
          <p className="mt-2 leading-relaxed text-muted">{[order.shippingAddress, order.shippingArea, order.shippingCity].filter(Boolean).join(", ")}</p>
          {order.notes && <p className="mt-3 rounded-lg bg-stone-50 p-3 text-xs text-muted">Note: {order.notes}</p>}
        </section>
        {actions}
      </aside>
    </div>
  );
}

export function OrderPage() {
  const { number = "" } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const key = params.get("key") ?? "";
  const payment = params.get("payment");
  const paidNow = payment === "success";
  const justPlaced = (location.state as { justPlaced?: boolean } | null)?.justPlaced || paidNow;
  useTitle(`Order ${number}`);
  const { data: order, isLoading, error } = useQuery({
    queryKey: ["order", number, key],
    queryFn: () => get<OrderView>(`/api/orders/${number}`, { key }),
  });

  // Back from the payment page: count the purchase once it's really paid.
  useEffect(() => {
    if (!order || !paidNow || (order.paymentStatus !== "paid" && order.paymentStatus !== "pending")) return;
    try {
      const raw = sessionStorage.getItem(PENDING_PURCHASE_KEY);
      const pending = raw ? (JSON.parse(raw) as { orderNumber: string; total: number; items: { id: number; name: string; price: number; quantity: number }[] }) : null;
      if (pending?.orderNumber === order.orderNumber) {
        track.purchase(pending.orderNumber, pending.total, pending.items);
        sessionStorage.removeItem(PENDING_PURCHASE_KEY);
      }
    } catch { /* storage blocked */ }
  }, [order, paidNow]);

  if (isLoading) return <PageLoader />;
  if (error || !order) return <EmptyState className="py-32" title="Order not found" text={errorMessage(error)} action={<Link to="/track-order" className="btn btn-primary">Track an order</Link>} />;
  const failed = (payment === "failed" || payment === "cancelled") && order.paymentStatus === "unpaid";

  return (
    <div>
      {failed && (
        <div className="border-b border-amber-200 bg-amber-50">
          <div className="container-x flex items-start gap-3 py-4 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <p><strong>{payment === "cancelled" ? "Payment cancelled." : "Your payment didn't go through."}</strong> No money was taken. Your items are still reserved — try again below{order.online?.canPay ? "" : ", or contact us"}.</p>
          </div>
        </div>
      )}
      {justPlaced && !failed && (
        <section className="relative overflow-hidden bg-seigaiha">
          <Petals density="heavy" />
          <div className="container-x relative z-10 py-14 text-center sm:py-20">
            <span className="mx-auto grid size-20 animate-[pop_.6s] place-items-center rounded-full bg-brand text-white shadow-[0_20px_50px_-15px_var(--cx-primary)]">
              <Check className="size-10" strokeWidth={2.5} />
            </span>
            <h1 className="mt-6 font-display text-4xl sm:text-5xl">Thank you, {order.customerName.split(" ")[0]}!</h1>
            <p className="mx-auto mt-3 max-w-lg text-muted">
              Your order <strong className="text-ink">#{order.orderNumber}</strong> has been placed.{" "}
              {order.online && order.paymentStatus === "paid" ? `Your ${order.online.title} payment of ${money(order.total)} was received`
                : order.online?.canPay ? `Complete your ${order.online.title} payment below to confirm it`
                : order.paymentStatus === "pending" ? `We'll verify your ${order.paymentMethodTitle} payment and confirm your order shortly`
                : order.payment?.awaitingPayment ? `Complete your ${order.payment.title} payment below to confirm it` : "We'll call you shortly to confirm it"}
              {order.customerEmail ? " — we've emailed you a copy too" : ""}.
            </p>
          </div>
        </section>
      )}
      <div className="container-x py-10">
        {!justPlaced && <h1 className="mb-8 font-display text-4xl">Order details</h1>}
        <OrderDetails
          order={order}
          actions={
            <div className="flex flex-col gap-3 print:hidden">
              <Link to="/shop" className="btn btn-primary">Continue shopping</Link>
              <button onClick={() => window.print()} className="btn btn-outline"><Printer className="size-4" /> Print receipt</button>
              <Link to="/track-order" className="text-center text-sm text-brand hover:underline">Track this order anytime</Link>
            </div>
          }
        />
      </div>
    </div>
  );
}

export function TrackOrderPage() {
  useTitle("Track your order");
  const [params] = useSearchParams();
  const [form, setForm] = useState({ orderNumber: params.get("order") ?? "", phone: "" });
  const [order, setOrder] = useState<OrderView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setOrder(await post<OrderView>("/api/orders/track", form));
    } catch (err) {
      setError(errorMessage(err));
      setOrder(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <section className="relative overflow-hidden bg-blush">
        <Blossom center={false} className="absolute -left-10 bottom-0 size-48 text-sakura/40" />
        <div className="container-x relative py-14 text-center">
          <p className="eyebrow">Order status</p>
          <h1 className="mt-3 font-display text-4xl sm:text-5xl">Track your order</h1>
          <p className="mx-auto mt-3 max-w-md text-muted">Enter your order number and the phone number used at checkout.</p>
          <form onSubmit={submit} className="mx-auto mt-8 grid max-w-2xl gap-3 text-left sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Order number"><Input required value={form.orderNumber} onChange={(e) => setForm({ ...form, orderNumber: e.target.value })} placeholder="e.g. CX-1001" className="bg-white" /></Field>
            <Field label="Phone number"><Input required type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="01XXXXXXXXX" className="bg-white" /></Field>
            <button className="btn btn-primary h-[50px]" disabled={busy}>{busy ? <Spinner className="size-4" /> : <><Search className="size-4" /> Track</>}</button>
          </form>
          {error && <p className="mt-4 text-sm text-rose-600">{error}</p>}
        </div>
      </section>
      {order && <div className="container-x py-10"><OrderDetails order={order} /></div>}
    </div>
  );
}
