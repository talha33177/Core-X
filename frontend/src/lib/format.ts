import type { Bootstrap } from "./types";

type Currency = Pick<Bootstrap["commerce"], "currencySymbol" | "currencyPosition" | "decimals">;

let currency: Currency = { currencySymbol: "৳", currencyPosition: "before", decimals: 0 };

export function configureCurrency(c: Currency) {
  currency = c;
}

export function money(amount: number | null | undefined, opts?: { free?: boolean }) {
  const value = Number(amount ?? 0);
  if (opts?.free && value === 0) return "Free";
  const formatted = value.toLocaleString("en-US", {
    minimumFractionDigits: currency.decimals,
    maximumFractionDigits: currency.decimals,
  });
  const negative = formatted.startsWith("-");
  const digits = negative ? formatted.slice(1) : formatted;
  const out = currency.currencyPosition === "after" ? `${digits} ${currency.currencySymbol}` : `${currency.currencySymbol}${digits}`;
  return negative ? `−${out}` : out;
}

export function date(value: string | Date, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  return new Date(value).toLocaleDateString("en-GB", opts);
}

export function dateTime(value: string | Date) {
  return new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function relative(value: string | Date) {
  const diff = (Date.now() - new Date(value).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return date(value);
}

export function compact(n: number) {
  return Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
  unpaid: "Unpaid",
  paid: "Paid",
  refunded: "Refunded",
};

export const PAYMENT_LABEL: Record<string, string> = {
  unpaid: "Unpaid",
  pending: "Verifying payment",
  paid: "Paid",
  refunded: "Refunded",
};

export const STATUS_TONE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  confirmed: "bg-sky-50 text-sky-700 ring-sky-200",
  processing: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  shipped: "bg-violet-50 text-violet-700 ring-violet-200",
  delivered: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  cancelled: "bg-rose-50 text-rose-700 ring-rose-200",
  returned: "bg-stone-100 text-stone-700 ring-stone-200",
  unpaid: "bg-stone-100 text-stone-600 ring-stone-200",
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  refunded: "bg-stone-100 text-stone-600 ring-stone-200",
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  draft: "bg-stone-100 text-stone-600 ring-stone-200",
  archived: "bg-stone-100 text-stone-500 ring-stone-200",
  approved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  rejected: "bg-rose-50 text-rose-700 ring-rose-200",
  sent: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  failed: "bg-rose-50 text-rose-700 ring-rose-200",
  skipped: "bg-stone-100 text-stone-600 ring-stone-200",
};
