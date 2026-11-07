import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Lock, MapPin, MessageSquareText, ShieldCheck, ShoppingBag, Tag, Truck, X } from "lucide-react";
import { ApiError, errorMessage, get, post } from "@/lib/api";
import { money } from "@/lib/format";
import { PENDING_PURCHASE_KEY, track } from "@/lib/analytics";
import type { CartLine, Quote } from "@/lib/types";
import { useStore } from "@/context/StoreContext";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { EmptyState, Img, Spinner, useTitle } from "@/components/ui/Misc";
import { Checkbox, Field, Input, RadioCard, Textarea } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Overlay";
import { SendMoneyGuide, WalletFields, WalletMark } from "@/components/shop/WalletPay";
import { Blossom } from "@/components/icons";
import { burst } from "@/lib/burst";
import { cn } from "@/lib/utils";

interface SavedAddress { id: number; label: string | null; name: string; phone: string; line: string; area: string | null; city: string; zoneId: number | null; isDefault: boolean }

const BD_MOBILE = /^01[3-9]\d{8}$/;
const bdDigits = (s: string) => s.replace(/\D/g, "").replace(/^88/, "");

type PlaceResult = {
  orderNumber: string; accessKey: string; total: number; paymentUrl: string | null; paymentError: string | null;
  items: { productId: number; productName: string; unitPrice: number; quantity: number }[];
};

/** The 4-digit SMS code step for cash-on-delivery orders (fake-order protection). */
function CodeDialog({ phone, open, busy, error, onSubmit, onClose }: { phone: string; open: boolean; busy: boolean; error: string | null; onSubmit: (code: string) => void; onClose: () => void }) {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(45);
  const [sending, setSending] = useState(false);
  useEffect(() => { if (open) { setCode(""); setWait(45); } }, [open]);
  useEffect(() => {
    if (!open || wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [open, wait]);
  const resend = async () => {
    setSending(true);
    try {
      const res = await post<{ cooldown: number }>("/api/checkout/otp", { phone });
      setWait(res.cooldown || 45);
      toast.success("A new code is on its way.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSending(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Confirm your number" size="sm">
      <form className="space-y-4 text-center" onSubmit={(e) => { e.preventDefault(); if (code.length === 4) onSubmit(code); }}>
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-blush text-brand"><MessageSquareText className="size-6" /></span>
        <p className="text-sm text-muted">We sent a 4-digit code to <strong className="text-ink">{phone}</strong>. Enter it to place your order — it keeps fake orders away.</p>
        <input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={code} aria-label="4-digit code"
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
          className={cn("input mx-auto w-44 text-center font-mono text-2xl tracking-[0.6em]", error && "border-rose-400")} placeholder="••••" />
        {error && <p className="text-xs text-rose-600">{error}</p>}
        <button className="btn btn-primary w-full" disabled={busy || code.length !== 4}>{busy ? <Spinner className="size-4" /> : "Confirm & place order"}</button>
        <p className="text-xs text-muted">
          Didn't get it?{" "}
          {wait > 0 ? <span>Send again in {wait}s</span> : <button type="button" className="font-medium text-brand hover:underline" onClick={resend} disabled={sending}>{sending ? "Sending…" : "Send a new code"}</button>}
          {" · "}<button type="button" className="hover:underline" onClick={onClose}>Change number</button>
        </p>
      </form>
    </Modal>
  );
}

export function CheckoutPage() {
  useTitle("Checkout");
  const store = useStore();
  const { commerce, shippingZones, payments } = store;
  const cart = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: user?.name ?? "", phone: user?.phone ?? "", email: user?.email ?? "", address: "", area: "", city: "",
    zoneId: shippingZones.length === 1 ? shippingZones[0].id : (null as number | null), notes: "",
    paymentMethod: payments[0]?.key ?? "cod", paymentSender: "", paymentTrxId: "", saveAddress: true,
  });
  const [coupon, setCoupon] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponOpen, setCouponOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [placing, setPlacing] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const started = useRef(false);

  const { data: addresses } = useQuery({
    queryKey: ["account", "addresses"],
    queryFn: () => get<SavedAddress[]>("/api/account/addresses"),
    enabled: !!user,
  });

  useEffect(() => {
    if (!user) return;
    setForm((f) => ({ ...f, name: f.name || user.name, email: f.email || user.email, phone: f.phone || user.phone || "" }));
  }, [user]);

  useEffect(() => {
    const def = addresses?.find((a) => a.isDefault) ?? addresses?.[0];
    if (def && !form.address) applyAddress(def);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addresses]);

  const applyAddress = (a: SavedAddress) =>
    setForm((f) => ({ ...f, name: a.name, phone: a.phone, address: a.line, area: a.area ?? "", city: a.city, zoneId: a.zoneId ?? f.zoneId }));

  const items = useMemo(() => cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), [cart.items]);
  const { data: quote, isFetching: quoting } = useQuery({
    queryKey: ["quote", items, form.zoneId, appliedCoupon, form.phone, form.paymentMethod],
    queryFn: () => post<Quote>("/api/checkout/quote", { items, zoneId: form.zoneId, couponCode: appliedCoupon, phone: form.phone, paymentMethod: form.paymentMethod }),
    enabled: items.length > 0,
    placeholderData: (prev) => prev,
  });

  useEffect(() => {
    if (quote && !started.current && cart.items.length) {
      started.current = true;
      track.beginCheckout(quote.subtotal, cart.items.map((i) => ({ id: i.productId, name: i.name, price: i.price, quantity: i.quantity })));
    }
  }, [quote, cart.items]);

  useEffect(() => {
    if (quote?.couponCode && appliedCoupon) {
      if (!quote.couponValid) {
        toast.error(quote.couponMessage ?? "Coupon can't be applied.");
        setAppliedCoupon(null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote?.couponValid, quote?.couponCode]);

  if (cart.items.length === 0 && !placing) {
    return <EmptyState className="py-32" icon={<ShoppingBag className="size-8" />} title="Your bag is empty" text="Add something you love, then come back to check out." action={<Link to="/shop" className="btn btn-primary">Shop now</Link>} />;
  }
  if (!commerce.guestCheckout && !user) {
    return <EmptyState className="py-32" title="Sign in to check out" text="Please sign in or create an account to place your order." action={<Link to="/login?next=/checkout" className="btn btn-primary">Sign in</Link>} />;
  }

  const method = payments.find((p) => p.key === form.paymentMethod);
  const set = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(patch)) delete next[k];
      return next;
    });
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = "Please enter your name.";
    const digits = bdDigits(form.phone);
    if (commerce.country === "BD" ? !BD_MOBILE.test(digits) : digits.length < 6) e.phone = commerce.country === "BD" ? "Enter a valid mobile number, e.g. 01712345678." : "Enter a valid phone number.";
    if (commerce.requireEmail && !form.email.trim()) e.email = "Please enter your email.";
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) e.email = "Enter a valid email address.";
    if (!form.address.trim()) e.address = "Please enter your full address.";
    if (shippingZones.length > 0 && !form.zoneId) e.zoneId = "Please choose your delivery area.";
    if (method?.type === "manual" && (method.requireTransactionId || form.paymentTrxId || form.paymentSender)) {
      if (!form.paymentSender.trim()) e.paymentSender = `Enter the ${method.title} number you paid from.`;
      else if (commerce.country === "BD" && !BD_MOBILE.test(bdDigits(form.paymentSender))) e.paymentSender = `Enter a valid ${method.title} number, e.g. 01712345678.`;
      if (!form.paymentTrxId.trim()) e.paymentTrxId = "Enter the Transaction ID from your payment SMS.";
      else if (!/^[A-Z0-9]{6,20}$/.test(form.paymentTrxId)) e.paymentTrxId = "That doesn't look like a Transaction ID — it's 8–10 letters and numbers.";
    }
    setErrors(e);
    if (Object.keys(e).length) {
      document.getElementById(`f-${Object.keys(e)[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    return true;
  };

  const place = async (e?: React.MouseEvent, otpCode?: string) => {
    if (!validate()) return;
    if (e) burst(e.currentTarget as HTMLElement);
    setPlacing(true);
    try {
      const res = await post<PlaceResult>("/api/checkout", {
        ...form, email: form.email || null, couponCode: appliedCoupon, items, otpCode: otpCode ?? null,
        paymentSender: method?.type === "manual" ? form.paymentSender : null,
        paymentTrxId: method?.type === "manual" ? form.paymentTrxId : null,
      });
      const purchase = { orderNumber: res.orderNumber, total: res.total, items: res.items.map((i) => ({ id: i.productId, name: i.productName, price: i.unitPrice, quantity: i.quantity })) };
      setCodeFor(null);
      cart.clear();
      if (method?.type === "gateway") {
        try { sessionStorage.setItem(PENDING_PURCHASE_KEY, JSON.stringify(purchase)); } catch { /* private mode */ }
        if (res.paymentUrl) {
          window.location.assign(res.paymentUrl);
          return;
        }
        toast.error(res.paymentError ?? "We couldn't open the payment page. You can pay from your order page.");
      } else {
        track.purchase(purchase.orderNumber, purchase.total, purchase.items);
      }
      navigate(`/order/${res.orderNumber}?key=${res.accessKey}`, { state: { justPlaced: true }, replace: true });
    } catch (err) {
      // Cash on delivery with phone check: the server texted a code and wants it back.
      const otp = err instanceof ApiError && (err.details as { otpRequired?: boolean } | undefined)?.otpRequired;
      if (otp) {
        const d = (err as ApiError).details as { phone: string };
        setCodeError((err as ApiError).status === 428 ? null : errorMessage(err));
        setCodeFor(d.phone);
        setPlacing(false);
        return;
      }
      if (err instanceof ApiError && err.status === 409 && Array.isArray(err.details)) cart.sync(err.details as CartLine[]);
      if (err instanceof ApiError && err.fieldErrors) {
        const fe: Record<string, string> = {};
        for (const [k, v] of Object.entries(err.fieldErrors)) fe[k] = v[0];
        setErrors(fe);
      }
      toast.error(errorMessage(err));
      setPlacing(false);
    }
  };

  const summary = (
    <div className="space-y-5">
      <ul className="max-h-80 space-y-4 overflow-y-auto pr-1">
        {cart.items.map((i) => (
          <li key={i.variantId} className="flex gap-3">
            <div className="relative shrink-0">
              <Img src={i.image} alt={i.name} className="aspect-product w-16 rounded-lg object-cover" />
              <span className="absolute -right-2 -top-2 grid size-5 place-items-center rounded-full bg-ink text-[10px] font-semibold text-white">{i.quantity}</span>
            </div>
            <div className="min-w-0 flex-1 text-sm">
              <p className="line-clamp-1 font-medium">{i.name}</p>
              <p className="text-xs text-muted">{[i.color, i.size && `Size ${i.size}`].filter(Boolean).join(" · ")}</p>
              {i.message && <p className={cn("text-xs", i.available === false ? "text-rose-600" : "text-amber-700")}>{i.message}</p>}
            </div>
            <span className="text-sm font-medium">{money(i.price * i.quantity)}</span>
          </li>
        ))}
      </ul>

      <div className="border-t border-line pt-4">
        {appliedCoupon ? (
          <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
            <span className="flex items-center gap-2"><Tag className="size-4" /><strong>{appliedCoupon}</strong> {quote?.couponValid && quote.couponMessage && <span className="hidden sm:inline">— {quote.couponMessage}</span>}</span>
            <button onClick={() => setAppliedCoupon(null)} aria-label="Remove coupon"><X className="size-4" /></button>
          </div>
        ) : couponOpen ? (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (coupon.trim()) setAppliedCoupon(coupon.trim().toUpperCase()); }}>
            <Input className="input-sm uppercase" placeholder="Coupon code" value={coupon} onChange={(e) => setCoupon(e.target.value)} autoFocus />
            <button className="btn btn-dark btn-sm">Apply</button>
          </form>
        ) : (
          <button onClick={() => setCouponOpen(true)} className="flex items-center gap-2 text-sm font-medium text-brand"><Tag className="size-4" /> Have a coupon code?</button>
        )}
      </div>

      <dl className="space-y-2.5 border-t border-line pt-4 text-sm">
        <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{money(quote?.subtotal ?? cart.subtotal)}</dd></div>
        {!!quote?.discount && <div className="flex justify-between text-emerald-700"><dt>Discount</dt><dd>−{money(quote.discount)}</dd></div>}
        <div className="flex justify-between"><dt className="text-muted">Delivery{quote?.zoneName && ` · ${quote.zoneName}`}</dt><dd>{form.zoneId ? (quote?.freeShipping ? <span className="font-medium text-emerald-700">Free</span> : money(quote?.shippingFee ?? 0)) : <span className="text-muted">Select area</span>}</dd></div>
        {!!quote?.paymentFee && <div className="flex justify-between"><dt className="text-muted">{method?.title} charge · {quote.paymentFeePercent}%</dt><dd>{money(quote.paymentFee)}</dd></div>}
      </dl>
      <div className="flex items-baseline justify-between border-t border-line pt-4">
        <span className="font-medium">Total</span>
        <span className="flex items-center gap-2 text-2xl font-semibold">{quoting && <Spinner className="size-4 text-muted" />}{money(quote?.total ?? cart.subtotal)}</span>
      </div>
    </div>
  );

  return (
    <div className="bg-gradient-to-b from-blush/60 to-white">
      <div className="container-x py-8 sm:py-12">
        <div className="mb-8 flex items-center justify-between">
          <h1 className="font-display text-3xl sm:text-4xl">Checkout</h1>
          <span className="flex items-center gap-1.5 text-xs text-muted"><Lock className="size-3.5" /> Secure checkout</span>
        </div>

        {/* Mobile summary toggle */}
        <button onClick={() => setSummaryOpen((o) => !o)} className="card mb-6 flex w-full items-center justify-between p-4 lg:hidden">
          <span className="flex items-center gap-2 text-sm font-medium"><ShoppingBag className="size-4 text-brand" /> {summaryOpen ? "Hide" : "Show"} order summary <ChevronDown className={cn("size-4 transition", summaryOpen && "rotate-180")} /></span>
          <span className="font-semibold">{money(quote?.total ?? cart.subtotal)}</span>
        </button>
        {summaryOpen && <div className="card mb-6 p-5 lg:hidden">{summary}</div>}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_420px] lg:gap-12">
          <div className="space-y-6">
            <section className="card p-5 sm:p-7">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="flex items-center gap-3 font-display text-xl"><span className="grid size-7 place-items-center rounded-full bg-brand font-sans text-xs text-white">1</span>Contact</h2>
                {!user && <Link to="/login?next=/checkout" className="text-sm text-brand hover:underline">Have an account? Sign in</Link>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" required error={errors.name}><Input id="f-name" value={form.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" invalid={!!errors.name} /></Field>
                <Field label="Mobile number" required error={errors.phone}><Input id="f-phone" type="tel" inputMode="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="01XXXXXXXXX" autoComplete="tel" invalid={!!errors.phone} /></Field>
                <Field label="Email" required={commerce.requireEmail} hint={!commerce.requireEmail ? "Optional — for order updates" : undefined} error={errors.email} className="sm:col-span-2">
                  <Input id="f-email" type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} autoComplete="email" invalid={!!errors.email} />
                </Field>
              </div>
            </section>

            <section className="card p-5 sm:p-7">
              <h2 className="mb-5 flex items-center gap-3 font-display text-xl"><span className="grid size-7 place-items-center rounded-full bg-brand font-sans text-xs text-white">2</span>Delivery</h2>
              {addresses && addresses.length > 0 && (
                <div className="mb-5 flex flex-wrap gap-2">
                  {addresses.map((a) => (
                    <button key={a.id} onClick={() => applyAddress(a)} className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs", form.address === a.line ? "border-brand bg-blush text-brand" : "border-line hover:border-ink")}>
                      <MapPin className="size-3.5" />{a.label || a.name} · {a.city || a.line.slice(0, 18)}
                    </button>
                  ))}
                </div>
              )}
              {shippingZones.length > 0 && (
                <div id="f-zoneId" className="mb-5">
                  <p className="label">Delivery area<span className="ml-0.5 text-brand">*</span></p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {shippingZones.map((z) => (
                      <RadioCard key={z.id} checked={form.zoneId === z.id} onChange={() => set({ zoneId: z.id })} className={errors.zoneId ? "border-rose-300" : ""}>
                        <span className="block text-sm font-medium">{z.name}</span>
                        <span className="mt-0.5 block text-sm font-semibold text-brand">{money(z.rate)}</span>
                        {z.estimatedDays && <span className="mt-1 flex items-center gap-1 text-xs text-muted"><Truck className="size-3" />{z.estimatedDays}</span>}
                        {z.description && <span className="mt-1 block text-[11px] leading-snug text-muted">{z.description}</span>}
                      </RadioCard>
                    ))}
                  </div>
                  {errors.zoneId && <p className="mt-1.5 text-xs text-rose-600">{errors.zoneId}</p>}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full address" required error={errors.address} className="sm:col-span-2">
                  <Textarea id="f-address" rows={2} value={form.address} onChange={(e) => set({ address: e.target.value })} placeholder="House, road, block / village" autoComplete="street-address" className={errors.address ? "border-rose-400" : ""} />
                </Field>
                <Field label="Area / Thana"><Input value={form.area} onChange={(e) => set({ area: e.target.value })} placeholder="e.g. Dhanmondi" /></Field>
                <Field label="City / District"><Input value={form.city} onChange={(e) => set({ city: e.target.value })} placeholder="e.g. Dhaka" autoComplete="address-level2" /></Field>
                <Field label="Order note" className="sm:col-span-2"><Input value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Anything we should know? (optional)" /></Field>
              </div>
              {user && <Checkbox className="mt-4" checked={form.saveAddress} onChange={(v) => set({ saveAddress: v })} label="Save this address for next time" />}
            </section>

            <section className="card p-5 sm:p-7">
              <h2 className="mb-5 flex items-center gap-3 font-display text-xl"><span className="grid size-7 place-items-center rounded-full bg-brand font-sans text-xs text-white">3</span>Payment</h2>
              <div className={cn("grid gap-3", payments.length > 2 && "sm:grid-cols-2")}>
                {payments.map((p) => (
                  <RadioCard key={p.key} checked={form.paymentMethod === p.key} onChange={() => set({ paymentMethod: p.key })} className="items-center">
                    <span className="flex items-center gap-3">
                      <WalletMark method={p} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{p.title}</span>
                        <span className="block text-xs text-muted">
                          {p.type === "cod" ? "Pay in cash when it arrives" : p.type === "gateway" ? (p.provider === "bkash" ? "Pay with your bKash PIN · confirmed instantly" : "Card, bKash, Nagad or bank · secure") : `${/merchant/i.test(p.accountType) ? "Payment" : "Send Money"} · instant`}
                        </span>
                      </span>
                      {p.feePercent > 0 && <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-ink/70">+{p.feePercent}%</span>}
                    </span>
                  </RadioCard>
                ))}
              </div>
              {method?.type === "cod" && method.instructions && <p className="mt-4 flex gap-2 text-sm leading-relaxed text-muted"><Blossom className="mt-1 size-3.5 shrink-0 text-sakura" />{method.instructions}</p>}
              {method?.type === "cod" && commerce.verifyCodPhone && <p className="mt-2 flex gap-2 text-xs leading-relaxed text-muted"><MessageSquareText className="mt-0.5 size-3.5 shrink-0 text-brand" />We'll text a 4-digit code to your mobile to confirm the order.</p>}
              {method?.type === "gateway" && (
                <div className="mt-5 flex animate-fade-up gap-3 rounded-xl border border-sky-100 bg-sky-50/70 p-4 text-sm">
                  <ShieldCheck className="mt-0.5 size-5 shrink-0 text-sky-700" />
                  <div>
                    <p className="font-medium text-ink">You'll pay {money(quote?.total ?? cart.subtotal)} on the secure {method.provider === "bkash" ? "bKash" : "SSLCommerz"} page</p>
                    <p className="mt-1 leading-relaxed text-muted">{method.instructions || "After paying you come straight back here and your order is confirmed automatically."}</p>
                  </div>
                </div>
              )}

              {method?.type === "manual" && (
                <SendMoneyGuide key={method.key} className="mt-5 animate-fade-up" method={method} amount={quote?.total ?? cart.subtotal} fee={quote?.paymentFee}
                  reference={bdDigits(form.phone).length === 11 ? bdDigits(form.phone) : undefined}>
                  <WalletFields method={method} sender={form.paymentSender} trx={form.paymentTrxId}
                    onSender={(paymentSender) => set({ paymentSender })} onTrx={(paymentTrxId) => set({ paymentTrxId })}
                    errors={{ sender: errors.paymentSender, trx: errors.paymentTrxId }} />
                  {!method.requireTransactionId && <p className="text-xs text-muted">Paying later? Leave these empty — you can add the Transaction ID from your order page.</p>}
                </SendMoneyGuide>
              )}
            </section>

            {commerce.checkoutNote && <p className="flex gap-2 rounded-card bg-blush p-4 text-sm text-ink/80"><Blossom className="mt-0.5 size-4 shrink-0 text-brand" />{commerce.checkoutNote}</p>}

            <button className="btn btn-primary btn-lg w-full lg:hidden" onClick={(e) => place(e)} disabled={placing}>
              {placing ? <Spinner className="size-4" /> : <>{method?.type === "gateway" ? "Pay" : "Place order"} · {money(quote?.total ?? cart.subtotal)}</>}
            </button>
          </div>

          <aside className="hidden lg:block">
            <div className="card sticky top-[calc(var(--cx-header-h)+24px)] p-6">
              <h2 className="mb-5 font-display text-xl">Order summary</h2>
              {summary}
              <button className="btn btn-primary btn-lg mt-6 w-full" onClick={(e) => place(e)} disabled={placing}>
                {placing ? <Spinner className="size-4" /> : <><Lock className="size-4" /> {method?.type === "gateway" ? `Pay ${money(quote?.total ?? cart.subtotal)}` : "Place order"}</>}
              </button>
              <p className="mt-4 text-center text-xs leading-relaxed text-muted">By placing your order you agree to our <Link to="/pages/terms" className="underline">terms</Link> and <Link to="/pages/returns" className="underline">exchange policy</Link>.</p>
            </div>
          </aside>
        </div>
      </div>
      <CodeDialog open={!!codeFor} phone={codeFor ?? ""} busy={placing} error={codeError}
        onSubmit={(code) => place(undefined, code)} onClose={() => { setCodeFor(null); setCodeError(null); }} />
    </div>
  );
}
