import { useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, ArrowUpRight, BadgeCheck } from "lucide-react";
import { Blossom, SakuraBranch } from "@/components/icons";
import { Accented, Img, SectionHeading, Spinner, Stars } from "@/components/ui/Misc";
import { Reveal, staggerItem } from "@/components/ui/Reveal";
import { ProductGrid, ProductRail } from "./ProductCard";
import { Petals } from "./Petals";
import { useStore } from "@/context/StoreContext";
import { useToast } from "@/context/ToastContext";
import { errorMessage, post } from "@/lib/api";
import { track } from "@/lib/analytics";
import { burst } from "@/lib/burst";
import type { Banner, HomeSectionData } from "@/lib/types";
import { cn, isExternal, photoCrop } from "@/lib/utils";

function Cta({ to, children, className, onClick, label }: { to: string; children?: React.ReactNode; className?: string; onClick?: (e: React.MouseEvent<HTMLElement>) => void; label?: string }) {
  return isExternal(to)
    ? <a href={to} className={className} onClick={onClick} aria-label={label}>{children}</a>
    : <Link to={to} className={className} onClick={onClick} aria-label={label}>{children}</Link>;
}

/** "/product/maroon-panjabi" becomes "Maroon Panjabi"; other links have no product name to show. */
function productName(link?: string | null) {
  if (!link?.startsWith("/product/")) return null;
  return link.split("/").pop()!.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/** The tag sitting on a photo: what it shows, and an arrow when it opens something. */
function PhotoTag({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("absolute bottom-3 left-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-ink backdrop-blur transition group-hover:bg-white sm:text-[13px]", className)}>
      <span className="truncate">{children}</span>
      <ArrowUpRight className="size-3.5 shrink-0 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
    </span>
  );
}

/** A photo filling its rounded frame. */
function FramedPhoto({ src, mobileSrc, alt, eager, crop = "close" }: { src: string; mobileSrc?: string | null; alt: string; eager?: boolean; crop?: "worn" | "close" }) {
  return (
    <picture>
      {mobileSrc && <source media="(max-width: 767px)" srcSet={mobileSrc} />}
      <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" className={cn("absolute inset-0 size-full object-cover transition-transform duration-[1.6s] ease-out", photoCrop(src, crop))} />
    </picture>
  );
}

/**
 * The opening: headline on warm paper beside a framed collage, with the sakura branch growing in from the corner.
 * Slides 1 and 2 are the tall photos, slide 3 the small close-up. The slide with a title supplies the words.
 */
export function Hero({ slides }: { slides: Banner[] }) {
  const { theme } = useStore();
  const [main, side, detail] = slides;
  const lead = slides.find((s) => s.title) ?? main;
  if (!main) return null;

  const photo = (s: Banner, frame: string, crop: "worn" | "close") => {
    const name = productName(s.ctaLink);
    const body = (
      <>
        <FramedPhoto src={s.imageUrl} mobileSrc={s.mobileImageUrl} alt={name ?? s.title ?? ""} eager crop={crop} />
        {crop === "worn" && name && <PhotoTag>{name}</PhotoTag>}
      </>
    );
    const cls = cn("group block overflow-hidden rounded-card bg-blush", frame);
    return s.ctaLink ? <Cta to={s.ctaLink} className={cls} label={name ?? undefined}>{body}</Cta> : <div className={cls}>{body}</div>;
  };

  return (
    <section className="relative isolate overflow-hidden bg-paper">
      <SakuraBranch className="pointer-events-none absolute -right-6 -top-4 -z-10 w-[40vw] max-w-[620px] origin-top-right animate-[branch-sway_9s_ease-in-out_infinite] lg:w-[42vw]" />
      {theme.petalsScope === "hero" && <Petals density={theme.petals} className="z-[5]" />}

      <div className="container-x grid gap-10 pb-12 pt-10 lg:min-h-[calc(100svh-var(--cx-header-h)-2.25rem)] lg:grid-cols-12 lg:items-center lg:gap-6 lg:py-8">
        <div className="relative z-10 lg:col-span-5">
          {lead.eyebrow && <p className="eyebrow mb-5 animate-fade-up">{lead.eyebrow}</p>}
          {lead.title && (
            <h1 className="animate-fade-up font-display text-[clamp(3.8rem,7.4vw,8rem)] leading-[0.92] tracking-[-0.02em] [animation-delay:80ms]">
              <Accented text={lead.title} />
            </h1>
          )}
          {lead.subtitle && <p className="mt-7 max-w-md animate-fade-up text-[17px] leading-relaxed text-ink/70 [animation-delay:160ms]">{lead.subtitle}</p>}
          {lead.ctaLabel && lead.ctaLink && (
            <div className="mt-8 flex animate-fade-up flex-wrap items-center gap-x-6 gap-y-3 [animation-delay:240ms]">
              <Cta to={lead.ctaLink} className="btn btn-dark btn-lg" onClick={(e) => burst(e.currentTarget, 10)}>
                {lead.ctaLabel} <ArrowRight className="size-4" />
              </Cta>
              <Link to="/shop?sort=newest" className="link-underline text-[15px] font-medium">See what’s new</Link>
            </div>
          )}
        </div>

        <div className="relative grid animate-fade-up grid-cols-[3fr_2fr] items-end gap-3 [animation-delay:120ms] sm:gap-4 lg:col-span-7">
          {photo(main, "relative aspect-[3/4]", "worn")}
          {side && photo(side, "relative aspect-[3/4]", "worn")}
          {detail && photo(detail, "absolute -left-8 bottom-24 z-10 hidden aspect-square w-[22%] ring-[6px] ring-paper xl:block", "close")}
        </div>
      </div>
    </section>
  );
}

export function UspStrip({ items }: { items: NonNullable<HomeSectionData["items"]> }) {
  if (!items.length) return null;
  return (
    <section className="border-y border-line bg-paper">
      <div className="container-x grid grid-cols-2 gap-x-6 gap-y-5 py-6 lg:grid-cols-4">
        {items.map((it, i) => (
          <div key={i} className={cn(i > 0 && "lg:border-l lg:border-line lg:pl-6")}>
            <p className="text-[15px] font-medium text-ink">{it.title}</p>
            <p className="mt-0.5 text-[13px] leading-snug text-muted">{it.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ProductSection({ section }: { section: HomeSectionData }) {
  const products = section.products ?? [];
  return (
    <section className="container-x py-16 sm:py-24">
      <Reveal>
        <SectionHeading
          eyebrow={section.eyebrow}
          title={section.title}
          subtitle={section.subtitle}
          action={section.ctaLabel && section.ctaLink ? (
            <Cta to={section.ctaLink} className="btn btn-outline btn-sm shrink-0 self-start sm:self-end">
              {section.ctaLabel} <ArrowRight className="size-3.5" />
            </Cta>
          ) : undefined}
        />
      </Reveal>
      <Reveal stagger>{section.layout === "grid" ? <ProductGrid products={products} /> : <ProductRail products={products} />}</Reveal>
    </section>
  );
}

/** Close-ups of the embroidery and finishing: the words in one tile, the photos around it. */
export function DetailsSection({ section }: { section: HomeSectionData }) {
  const slides = (section.slides ?? []).slice(0, 4);
  // Grid positions on wide screens: one tall photo, one wide, two small.
  const spots = ["lg:col-span-4 lg:row-span-2", "lg:col-span-4", "lg:col-span-2", "lg:col-span-2"];
  return (
    <section className="bg-paper py-16 sm:py-24">
      <div className="container-x grid grid-cols-2 gap-3 sm:gap-4 lg:h-[min(84svh,760px)] lg:grid-cols-12 lg:grid-rows-2">
        <Reveal className="col-span-2 flex flex-col justify-center pb-6 lg:col-span-4 lg:row-span-2 lg:pb-0 lg:pr-10">
          {section.eyebrow && <p className="eyebrow mb-3">{section.eyebrow}</p>}
          {section.title && <h2 className="section-title"><Accented text={section.title} /></h2>}
          {section.text && <p className="mt-6 max-w-sm text-[17px] leading-relaxed text-ink/70">{section.text}</p>}
          {section.ctaLabel && section.ctaLink && (
            <Cta to={section.ctaLink} className="btn btn-dark mt-8 self-start">{section.ctaLabel} <ArrowRight className="size-4" /></Cta>
          )}
        </Reveal>
        {slides.map((s, i) => (
          <Cta key={s.id} to={s.ctaLink || "/shop"} label={s.title ?? undefined}
            className={cn("group relative block overflow-hidden rounded-card bg-blush", i === 0 ? "col-span-2 aspect-square lg:aspect-auto" : i === 1 ? "col-span-2 aspect-[2/1] lg:aspect-auto" : "aspect-square lg:aspect-auto", spots[i])}>
            <FramedPhoto src={s.imageUrl} mobileSrc={s.mobileImageUrl} alt={s.title ?? ""} />
            {s.title && <PhotoTag>{s.title}</PhotoTag>}
          </Cta>
        ))}
      </div>
    </section>
  );
}

export function CategoryTiles({ section }: { section: HomeSectionData }) {
  const cats = section.categories ?? [];
  const cols = cats.length === 2 ? "md:grid-cols-[2fr_1fr]" : cats.length === 3 ? "md:grid-cols-3" : cats.length > 3 ? "md:grid-cols-2 lg:grid-cols-4" : "";
  return (
    <section className="container-x pb-16 sm:pb-24">
      <Reveal><SectionHeading eyebrow={section.eyebrow} title={section.title} subtitle={section.subtitle} /></Reveal>
      <Reveal stagger className={cn("grid grid-cols-1 gap-3 sm:gap-4", cols)}>
        {cats.map((c, i) => {
          const photo = c.coverUrl;
          return (
            <Link key={c.id} to={`/category/${c.slug}`} {...staggerItem(i)} className={cn("stagger-item group relative block h-[36svh] min-h-[280px] overflow-hidden rounded-card md:h-[64svh] md:max-h-[620px]", photo ? "bg-ink" : "bg-blush")}>
              {photo ? (
                <Img src={photo} alt={c.name} className={cn("absolute inset-0 size-full object-cover object-top transition-transform duration-[1.6s] ease-out", photoCrop(photo, "close"))} />
              ) : (
                <Blossom center={false} className="absolute -right-14 -top-14 size-80 text-sakura/40 transition-transform duration-[1.6s] ease-out group-hover:rotate-[24deg]" />
              )}
              {photo && <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />}
              <div className={cn("absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5 sm:p-7", photo ? "text-white" : "text-ink")}>
                <h3 className="font-display text-5xl leading-none sm:text-6xl">{c.name}</h3>
                <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium", photo ? "bg-white text-ink" : "bg-white/70 text-ink")}>
                  {c.productCount > 0 ? `${c.productCount} styles` : "Coming soon"}
                  <ArrowRight className="size-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
                </span>
              </div>
            </Link>
          );
        })}
      </Reveal>
    </section>
  );
}

export function PromoBanner({ slides }: { slides: Banner[] }) {
  return (
    <section className="container-x pb-16 sm:pb-24">
      <Reveal className={cn("grid grid-cols-1 gap-3 sm:gap-4", slides.length > 1 && "md:grid-cols-2")}>
        {slides.map((s) => {
          const light = s.theme === "light";
          return (
            <div key={s.id} className="group relative isolate flex min-h-[320px] overflow-hidden rounded-card sm:min-h-[400px]">
              <picture>
                {s.mobileImageUrl && <source media="(max-width: 767px)" srcSet={s.mobileImageUrl} />}
                <img src={s.imageUrl} alt={s.title ?? ""} loading="lazy" className="absolute inset-0 -z-10 size-full object-cover transition-transform duration-[1.6s] ease-out group-hover:scale-[1.03]" />
              </picture>
              <div aria-hidden className={cn("absolute inset-0 -z-10", light ? "bg-gradient-to-t from-black/70 via-black/20 to-black/5" : "bg-gradient-to-t from-white/80 to-transparent")} />
              {s.overlay > 0 && <div className="absolute inset-0 -z-10" style={{ background: `rgba(20,10,12,${s.overlay / 100})` }} />}
              <div className={cn("mt-auto w-full p-5 sm:p-8", s.align === "center" && "text-center", s.align === "right" && "text-right")}>
                {s.eyebrow && <p className={cn("mb-2 text-sm font-medium", light ? "text-sakura" : "text-brand")}>{s.eyebrow}</p>}
                {s.title && <h2 className={cn("max-w-xl font-display text-4xl leading-[1.02] sm:text-5xl", light ? "text-white" : "text-ink", s.align === "center" && "mx-auto", s.align === "right" && "ml-auto")}>{s.title}</h2>}
                {s.subtitle && <p className={cn("mt-3 text-[15px]", light ? "text-white/85" : "text-ink/70")}>{s.subtitle}</p>}
                {s.ctaLabel && s.ctaLink && (
                  <Cta to={s.ctaLink} className={cn("btn btn-sm mt-5", light ? "btn-light" : "btn-dark")} onClick={(e) => burst(e.currentTarget, 10)}>
                    {s.ctaLabel} <ArrowRight className="size-3.5" />
                  </Cta>
                )}
              </div>
            </div>
          );
        })}
      </Reveal>
    </section>
  );
}

export function StorySection({ section }: { section: HomeSectionData }) {
  return (
    <section className="relative isolate overflow-hidden border-t border-line py-16 sm:py-24">
      <SakuraBranch className="pointer-events-none absolute -right-6 -top-4 -z-10 w-[44vw] max-w-[320px] opacity-80 sm:w-[22vw]" />
      <div className="container-x grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
        <Reveal className="group relative aspect-[4/5] overflow-hidden rounded-card bg-blush lg:col-span-5">
          {section.imageUrl && <FramedPhoto src={section.imageUrl} alt={section.title ?? ""} />}
        </Reveal>
        <Reveal className="lg:col-span-6 lg:col-start-7">
          {section.eyebrow && <p className="eyebrow mb-4">{section.eyebrow}</p>}
          {section.title && <h2 className="font-display text-[3.2rem] leading-[0.98] tracking-[-0.015em] sm:text-7xl xl:text-[5.5rem]"><Accented text={section.title} /></h2>}
          {section.text && <p className="mt-7 max-w-xl whitespace-pre-line text-[17px] leading-relaxed text-ink/70">{section.text}</p>}
          {section.ctaLabel && section.ctaLink && (
            <Cta to={section.ctaLink} className="btn btn-outline mt-8">{section.ctaLabel} <ArrowRight className="size-4" /></Cta>
          )}
        </Reveal>
      </div>
    </section>
  );
}

export function ReviewsSection({ section }: { section: HomeSectionData }) {
  const reviews = section.reviews ?? [];
  return (
    <section className="container-x pb-16 sm:pb-24">
      <Reveal><SectionHeading eyebrow={section.eyebrow} title={section.title} /></Reveal>
      <Reveal stagger className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-3">
        {reviews.slice(0, 6).map((r, i) => (
          <figure key={r.id} {...staggerItem(i)} className="stagger-item w-[85%] shrink-0 snap-start rounded-card bg-paper p-6 sm:w-auto">
            <Stars value={r.rating} />
            {r.title && <p className="mt-4 font-display text-2xl leading-tight">{r.title}</p>}
            <blockquote className="mt-3 line-clamp-5 text-[15px] leading-relaxed text-ink/75">{r.body}</blockquote>
            <figcaption className="mt-5 flex items-center justify-between gap-3 text-[13px] text-muted">
              <span className="flex min-w-0 items-center gap-1.5 font-medium text-ink">
                <span className="truncate">{r.name}</span>
                {r.isVerifiedPurchase && <BadgeCheck className="size-3.5 shrink-0 text-emerald-600" aria-label="Verified purchase" />}
              </span>
              <Link to={`/product/${r.product.slug}`} className="max-w-[50%] truncate hover:text-brand">{r.product.name}</Link>
            </figcaption>
          </figure>
        ))}
      </Reveal>
    </section>
  );
}

export function NewsletterSection({ section }: { section: HomeSectionData }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await post<{ message: string }>("/api/newsletter", { email });
      toast.success(res.message);
      track.lead();
      if (button.current) burst(button.current, 16);
      setDone(true);
      setEmail("");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="container-x pb-4 sm:pb-6">
      <Reveal className="relative isolate overflow-hidden rounded-card bg-blush px-6 py-14 sm:px-12 sm:py-20">
        <SakuraBranch className="pointer-events-none absolute -right-6 -top-4 -z-10 w-[38%] max-w-[480px] opacity-90 lg:w-[70%]" />
        <div className="grid grid-cols-1 items-end gap-8 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="max-w-[12ch] font-display text-[3.2rem] leading-[0.98] tracking-[-0.015em] sm:text-7xl"><Accented text={section.title ?? ""} /></h2>
            {section.text && <p className="mt-5 max-w-md text-[17px] leading-relaxed text-ink/70">{section.text}</p>}
          </div>
          {done ? (
            <p className="font-display text-4xl text-brand">Thank you. Welcome to the circle.</p>
          ) : (
            <form onSubmit={submit} className="flex items-center gap-2 rounded-full bg-white p-1.5 pl-5 ring-1 ring-line transition focus-within:ring-brand">
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email address" aria-label="Email address"
                className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-ink outline-none placeholder:text-muted" />
              <button ref={button} className="btn btn-dark btn-sm shrink-0 py-2.5" disabled={busy}>
                {busy ? <Spinner className="size-4" /> : <>Subscribe <ArrowRight className="size-3.5" /></>}
              </button>
            </form>
          )}
        </div>
      </Reveal>
    </section>
  );
}
