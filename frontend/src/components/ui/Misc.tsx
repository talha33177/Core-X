import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Minus, Plus, Star } from "lucide-react";
import { Blossom } from "@/components/icons";
import { useStore } from "@/context/StoreContext";
import { money, PAYMENT_LABEL, STATUS_LABEL, STATUS_TONE } from "@/lib/format";
import { cn, discountPercent } from "@/lib/utils";

export function Spinner({ className }: { className?: string }) {
  return <span className={cn("inline-block size-5 animate-spin rounded-full border-2 border-current/25 border-t-current", className)} aria-label="Loading" />;
}

export function PageLoader() {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <Blossom className="size-10 animate-spin text-sakura [animation-duration:2.4s]" />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-xl", className)} />;
}

export function Price({ price, sale, className, size = "md", showSave }: { price: number; sale?: number | null; className?: string; size?: "sm" | "md" | "lg"; showSave?: boolean }) {
  const onSale = !!sale && sale < price;
  const pct = discountPercent(price, sale);
  const big = size === "lg" ? "text-3xl" : size === "md" ? "text-[17px]" : "text-sm";
  return (
    <div className={cn("flex flex-wrap items-baseline gap-x-2 gap-y-1", className)}>
      <span className={cn("font-medium tabular-nums", big, onSale ? "text-brand" : "text-ink")}>{money(onSale ? sale : price)}</span>
      {onSale && <span className={cn("tabular-nums text-muted line-through", size === "lg" ? "text-lg" : "text-[13px]")}>{money(price)}</span>}
      {onSale && showSave && <span className="chip bg-brand/10 font-semibold uppercase tracking-wider text-brand">Save {pct}%</span>}
    </div>
  );
}

export function Stars({ value, size = "size-3.5", className }: { value: number; size?: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="relative">
          <Star className={cn(size, "text-stone-200")} fill="currentColor" strokeWidth={0} />
          <span className="absolute inset-0 overflow-hidden" style={{ width: `${Math.max(0, Math.min(1, value - i + 1)) * 100}%` }}>
            <Star className={cn(size, "text-amber-400")} fill="currentColor" strokeWidth={0} />
          </span>
        </span>
      ))}
    </span>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0);
  return (
    <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button type="button" key={i} onMouseEnter={() => setHover(i)} onClick={() => onChange(i)} aria-label={`${i} stars`} className="transition hover:scale-110">
          <Star className={cn("size-7", (hover || value) >= i ? "text-amber-400" : "text-stone-200")} fill="currentColor" strokeWidth={0} />
        </button>
      ))}
    </div>
  );
}

export function QuantityStepper({ value, onChange, min = 1, max = 99, size = "md" }: { value: number; onChange: (v: number) => void; min?: number; max?: number; size?: "sm" | "md" }) {
  const btn = size === "sm" ? "size-8" : "size-11";
  return (
    <div className="inline-flex items-center border border-line bg-white" style={{ borderRadius: "var(--cx-btn-radius)" }}>
      <button type="button" className={cn("grid place-items-center text-ink/70 transition hover:text-brand disabled:opacity-30", btn)} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Decrease quantity">
        <Minus className="size-4" />
      </button>
      <span className={cn("min-w-8 text-center font-medium tabular-nums", size === "sm" ? "text-sm" : "")}>{value}</span>
      <button type="button" className={cn("grid place-items-center text-ink/70 transition hover:text-brand disabled:opacity-30", btn)} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Increase quantity">
        <Plus className="size-4" />
      </button>
    </div>
  );
}

export function Pagination({ page, totalPages, onChange, className }: { page: number; totalPages: number; onChange: (p: number) => void; className?: string }) {
  if (totalPages <= 1) return null;
  const pages: (number | "…")[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 1) pages.push(p);
    else if (pages[pages.length - 1] !== "…") pages.push("…");
  }
  const cls = "grid size-10 place-items-center rounded-full text-sm transition";
  return (
    <nav className={cn("flex items-center justify-center gap-1", className)} aria-label="Pagination">
      <button className={cn(cls, "hover:bg-blush disabled:opacity-30")} disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page">
        <ChevronLeft className="size-4" />
      </button>
      {pages.map((p, i) =>
        p === "…" ? (
          <span key={`e${i}`} className="px-1 text-muted">…</span>
        ) : (
          <button key={p} onClick={() => onChange(p)} className={cn(cls, p === page ? "bg-ink text-white" : "hover:bg-blush")} aria-current={p === page ? "page" : undefined}>
            {p}
          </button>
        ),
      )}
      <button className={cn(cls, "hover:bg-blush disabled:opacity-30")} disabled={page >= totalPages} onClick={() => onChange(page + 1)} aria-label="Next page">
        <ChevronRight className="size-4" />
      </button>
    </nav>
  );
}

export function EmptyState({ icon, title, text, action, className }: { icon?: ReactNode; title: string; text?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-16 text-center", className)}>
      <div className="relative mb-5 grid size-20 place-items-center rounded-full bg-blush text-brand">
        {icon ?? <Blossom className="size-9" />}
        <Blossom className="absolute -right-1 -top-1 size-5 text-sakura" />
      </div>
      <h3 className="font-display text-2xl">{title}</h3>
      {text && <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">{text}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/** Coloured status chip. Pass `payment` for payment statuses so "pending" reads as "Verifying payment". */
export function StatusPill({ status, className, payment }: { status: string; className?: string; payment?: boolean }) {
  const label = (payment && PAYMENT_LABEL[status]) || STATUS_LABEL[status] || status.charAt(0).toUpperCase() + status.slice(1);
  const tone = (payment && status === "pending" ? "bg-orange-50 text-orange-700 ring-orange-200" : STATUS_TONE[status]) ?? "bg-stone-100 text-stone-600 ring-stone-200";
  return (
    <span className={cn("chip ring-1 ring-inset", tone, className)}>
      {payment && status === "pending" && <span className="size-1.5 animate-pulse rounded-full bg-current" />}
      {label}
    </span>
  );
}

export function Accordion({ title, children, defaultOpen = false, className }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={cn("border-b border-line", className)}>
      <button type="button" className="flex w-full items-center justify-between gap-4 py-4 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="text-[13px] font-semibold uppercase tracking-[0.18em]">{title}</span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform duration-300", open && "rotate-180")} />
      </button>
      <div className={cn("grid transition-[grid-template-rows] duration-300", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          <div className="pb-5">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function CopyButton({ text, className, label = "Copy" }: { text: string; className?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={cn("inline-flex items-center gap-1.5 text-xs font-medium text-brand hover:underline", className)}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? "Copied" : label}
    </button>
  );
}

/** Lazy image with a soft fade-in and a branded fallback. */
export function Img({ src, alt, className, eager, sizes }: { src?: string | null; alt: string; className?: string; eager?: boolean; sizes?: string }) {
  // State is keyed by URL so a cached image that loads before effects run is never reset to hidden.
  const ref = useRef<HTMLImageElement>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const loaded = !!src && loadedSrc === src;
  const failed = !!src && failedSrc === src;
  useEffect(() => {
    const img = ref.current;
    if (src && img?.complete && img.naturalWidth > 0) setLoadedSrc(src);
  }, [src]);
  if (!src || failed)
    return (
      <div className={cn("grid place-items-center bg-blush text-sakura", className)} role="img" aria-label={alt}>
        <Blossom className="size-1/4 max-h-12 max-w-12" />
      </div>
    );
  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      sizes={sizes}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onLoad={() => setLoadedSrc(src)}
      onError={() => setFailedSrc(src)}
      className={cn("transition-opacity duration-500", loaded ? "opacity-100" : "opacity-0", className)}
    />
  );
}

/** A headline whose last word is set in crimson italic, the store's typographic signature. */
export function Accented({ text }: { text: string }) {
  const at = text.trimEnd().lastIndexOf(" ");
  if (at < 0) return <>{text}</>;
  return <>{text.slice(0, at + 1)}<em className="text-brand">{text.slice(at + 1)}</em></>;
}

export function SectionHeading({ eyebrow, title, subtitle, action, align = "left", className }: { eyebrow?: string; title?: string; subtitle?: string; action?: ReactNode; align?: "left" | "center"; className?: string }) {
  if (!title && !eyebrow) return null;
  const centered = align === "center";
  return (
    <div className={cn("mb-8 flex flex-col gap-4 sm:mb-12", centered ? "items-center text-center" : "sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className={cn("max-w-3xl", centered && "mx-auto")}>
        {eyebrow && <p className="eyebrow mb-4">{eyebrow}</p>}
        {title && <h2 className="section-title"><Accented text={title} /></h2>}
        {subtitle && <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Sets the document title (and meta description) for client-side navigations. */
export function useTitle(title?: string | null, description?: string | null) {
  const { seo, general } = useStore();
  useEffect(() => {
    document.title = title ? `${title}${seo.titleSuffix}` : seo.metaTitle || general.storeName;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute("content", description || seo.metaDescription);
  }, [title, description, seo, general.storeName]);
}

export function MoneyText({ value, className }: { value: number; className?: string }) {
  return <span className={cn("tabular-nums", className)}>{money(value)}</span>;
}
