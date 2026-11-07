import { useState, type ReactNode } from "react";
import { Banknote, Check, Copy, CreditCard, Info, Smartphone } from "lucide-react";
import { money } from "@/lib/format";
import type { PaymentMethod } from "@/lib/types";
import { Field, Input } from "@/components/ui/Form";
import { cn } from "@/lib/utils";

/** Brand colours for the wallets most Bangladeshi shoppers use. Unknown wallets fall back to the store colour. */
const BRANDS: Record<string, { color: string; soft: string }> = {
  bkash: { color: "#E2136E", soft: "#FDEAF3" },
  nagad: { color: "#EC1C24", soft: "#FEECE6" },
  rocket: { color: "#8C3494", soft: "#F5EAF7" },
  upay: { color: "#0B4EA2", soft: "#E8EFF9" },
};

export type WalletLike = Pick<PaymentMethod, "key" | "type" | "title" | "accountNumber" | "accountType" | "instructions"> &
  Partial<Pick<PaymentMethod, "feePercent" | "ussdCode" | "logoUrl" | "qrImageUrl">>;

export function walletBrand(key: string) {
  return BRANDS[key] ?? { color: "var(--cx-primary)", soft: "var(--cx-blush)" };
}

/** Digits only, ready to paste into a wallet app. */
const digits = (s: string) => s.replace(/[^\d]/g, "");

export function WalletMark({ method, className, onBrand, size = "md" }: { method: Pick<WalletLike, "key" | "type" | "title" | "logoUrl"> & { provider?: string }; className?: string; onBrand?: boolean; size?: "sm" | "md" }) {
  const box = size === "sm" ? "size-7 rounded-lg text-[8px]" : onBrand ? "size-11 rounded-xl text-[11px]" : "size-10 rounded-xl text-[10px]";
  if (method.logoUrl) return <img src={method.logoUrl} alt="" className={cn("shrink-0 bg-white object-contain p-1 ring-1 ring-line", box, className)} />;
  if (method.type === "cod")
    return <span className={cn("grid shrink-0 place-items-center bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100", box, className)}><Banknote className={size === "sm" ? "size-4" : "size-5"} strokeWidth={1.7} /></span>;
  if (method.type === "gateway" && method.provider !== "bkash")
    return <span className={cn("grid shrink-0 place-items-center bg-sky-50 text-sky-700 ring-1 ring-sky-100", box, className)}><CreditCard className={size === "sm" ? "size-4" : "size-5"} strokeWidth={1.7} /></span>;
  const brand = walletBrand(method.type === "gateway" ? "bkash" : method.key);
  const title = method.type === "gateway" ? "bKash" : method.title;
  const label = title.length <= 6 ? title : title.slice(0, 2).toUpperCase();
  return onBrand ? (
    <span className={cn("grid shrink-0 place-items-center bg-white font-bold tracking-tight shadow-md", box, className)} style={{ color: brand.color }}>{label}</span>
  ) : (
    <span className={cn("grid shrink-0 place-items-center font-bold tracking-tight text-white shadow-sm", box, className)} style={{ background: `linear-gradient(140deg, ${brand.color}, color-mix(in oklab, ${brand.color} 70%, black))` }}>
      {label}
    </span>
  );
}

function CopyTile({ label, value, copy, hint, accent }: { label: string; value: ReactNode; copy: string; hint?: ReactNode; accent: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard?.writeText(copy).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); })}
      className="group/tile relative flex min-w-0 flex-col items-start rounded-xl border border-line bg-white px-4 py-3 text-left transition hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-[0_14px_30px_-20px_var(--accent)]"
      style={{ ["--accent" as string]: accent }}
      aria-label={`Copy ${label.toLowerCase()}`}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">{label}</span>
        <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition",
          copied ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-ink/60 group-hover/tile:bg-[var(--accent)] group-hover/tile:text-white")}>
          {copied ? <><Check className="size-3" /> Copied</> : <><Copy className="size-3" /> Copy</>}
        </span>
      </span>
      <span className="mt-1 max-w-full break-words font-display text-xl tracking-wide @[34rem]:text-2xl">{value}</span>
      {hint && <span className="mt-0.5 text-[11px] text-muted">{hint}</span>}
    </button>
  );
}

/**
 * The "Send Money" guide: copyable number and amount, numbered steps (with a tap-to-dial USSD code on phones)
 * and an optional QR code. Used at checkout, on the order page and as the admin preview.
 */
export function SendMoneyGuide({ method, amount, fee, reference, children, className }: {
  method: WalletLike;
  amount: number;
  fee?: number;
  reference?: string;
  children?: ReactNode;
  className?: string;
}) {
  const brand = walletBrand(method.key);
  const merchant = /merchant/i.test(method.accountType);
  const action = merchant ? "Payment" : "Send Money";
  const amountText = money(amount);
  const steps: ReactNode[] = [
    method.ussdCode
      ? <>Open the <b>{method.title}</b> app, or dial <a href={`tel:${method.ussdCode.replace("#", "%23")}`} className="font-semibold underline decoration-dotted underline-offset-2">{method.ussdCode}</a></>
      : <>Open your <b>{method.title}</b> app</>,
    <>Choose <b>“{action}”</b></>,
    <>Enter our number <b className="font-mono tracking-wide">{method.accountNumber || "—"}</b></>,
    <>Send exactly <b>{amountText}</b></>,
    reference ? <>Reference: <b>{reference}</b> <span className="text-muted">(optional)</span></> : <>Add your phone number as the reference <span className="text-muted">(optional)</span></>,
    <>Confirm with your PIN and keep the <b>Transaction ID</b> from the SMS</>,
  ];

  return (
    <div className={cn("@container overflow-hidden rounded-card border bg-white", className)} style={{ borderColor: `color-mix(in oklab, ${brand.color} 28%, white)` }}>
      <div className="relative flex items-center gap-3 overflow-hidden px-5 py-4 text-white" style={{ background: `linear-gradient(120deg, ${brand.color}, color-mix(in oklab, ${brand.color} 72%, black))` }}>
        <span aria-hidden className="pointer-events-none absolute -right-6 -top-10 size-36 rounded-full bg-white/10" />
        <span aria-hidden className="pointer-events-none absolute right-16 -bottom-14 size-28 rounded-full bg-white/10" />
        <WalletMark method={method} onBrand className="relative" />
        <div className="relative min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-white/75">Pay with {method.title}</p>
          <p className="font-display text-xl leading-tight">{action}{method.accountType && <span className="ml-2 align-middle text-xs font-sans font-medium text-white/80">· {method.accountType} number</span>}</p>
        </div>
        <Smartphone className="relative ml-auto hidden size-6 text-white/70 sm:block" />
      </div>

      <div className="space-y-5 p-5" style={{ background: `linear-gradient(180deg, ${brand.soft}, white 70%)` }}>
        <div className="grid gap-3 @[26rem]:grid-cols-2">
          <CopyTile label="Send to" value={<span className="font-mono">{method.accountNumber || "—"}</span>} copy={digits(method.accountNumber)} accent={brand.color} />
          <CopyTile label="Amount" value={amountText} copy={String(amount)} accent={brand.color}
            hint={fee ? <>includes {money(fee)} {method.title} charge</> : undefined} />
        </div>

        <div className={cn("grid gap-5", method.qrImageUrl && "@[30rem]:grid-cols-[1fr_auto]")}>
          <ol className="space-y-2.5 text-sm">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold text-white" style={{ background: brand.color }}>{i + 1}</span>
                <span className="pt-0.5 leading-relaxed text-ink/80">{s}</span>
              </li>
            ))}
          </ol>
          {method.qrImageUrl && (
            <figure className="mx-auto w-36 text-center sm:mx-0">
              <img src={method.qrImageUrl} alt={`${method.title} QR code`} className="aspect-square w-full rounded-xl border border-line bg-white object-contain p-2" />
              <figcaption className="mt-1.5 text-[11px] text-muted">Or scan with the {method.title} app</figcaption>
            </figure>
          )}
        </div>
        {method.instructions && <p className="flex gap-2 rounded-xl bg-white/80 p-3 text-xs leading-relaxed text-muted ring-1 ring-line"><Info className="mt-0.5 size-3.5 shrink-0" />{method.instructions}</p>}
        {children}
      </div>
    </div>
  );
}

/** Wallet number + Transaction ID inputs, shared by checkout and the order page. */
export function WalletFields({ method, sender, trx, onSender, onTrx, errors, idPrefix = "f-" }: {
  method: Pick<WalletLike, "title">;
  sender: string;
  trx: string;
  onSender: (v: string) => void;
  onTrx: (v: string) => void;
  errors?: { sender?: string; trx?: string };
  idPrefix?: string;
}) {
  return (
    <div className="grid gap-4 border-t border-dashed border-line pt-5 @[30rem]:grid-cols-2">
      <Field label={`Your ${method.title} number`} required error={errors?.sender}>
        <Input id={`${idPrefix}paymentSender`} type="tel" inputMode="tel" autoComplete="tel" value={sender} onChange={(e) => onSender(e.target.value)} placeholder="01XXXXXXXXX" invalid={!!errors?.sender} />
      </Field>
      <Field label="Transaction ID (TrxID)" required error={errors?.trx} hint={!errors?.trx ? "It's in the SMS you get after paying" : undefined}>
        <Input id={`${idPrefix}paymentTrxId`} value={trx} autoCapitalize="characters" spellCheck={false}
          onChange={(e) => onTrx(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          placeholder="e.g. 9BG7XK2L1M" className="font-mono uppercase tracking-[0.12em]" invalid={!!errors?.trx} maxLength={20} />
      </Field>
    </div>
  );
}
