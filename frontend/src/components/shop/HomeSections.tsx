import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, ArrowUpRight, Award, BadgeCheck, Banknote, ChevronLeft, ChevronRight, Clock, Gift, Headset, RefreshCw, ShieldCheck, Sparkles, Truck } from "lucide-react";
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

const HERO_INTERVAL = 7000;

/**
 * The opening: a full-width campaign photo with the headline laid over it, crossfading between the hero slides.
 * Works with any photo (model, lifestyle or product). Each slide's own words are used, falling back to the slide
 * that has a title, so the headline stays while the photos change. Text position, colour and darkening follow each slide.
 */
export function Hero({ slides }: { slides: Banner[] }) {
  const { theme } = useStore();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;

  useEffect(() => {
    if (count < 2 || paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % count), HERO_INTERVAL);
    return () => clearTimeout(t);
  }, [index, paused, count]);

  if (!count) return null;
  const lead = slides.find((s) => s.title) ?? slides[0];
  const active = slides[Math.min(index, count - 1)];
  const words = active.title ? active : lead;
  const light = active.theme === "light";
  const align = active.align;
  const go = (i: number) => setIndex(((i % count) + count) % count);
  const next = slides[(index + 1) % count];
  const featured = productName(active.ctaLink);

  return (
    <section className="relative isolate bg-paper pb-4 pt-3 sm:pb-6 sm:pt-4">
      {theme.petalsScope === "hero" && <Petals density={theme.petals} className="z-[5]" />}
      <div className="container-x">
        <div
          className="group relative isolate h-[min(82svh,720px)] min-h-[540px] overflow-hidden rounded-[22px] bg-blush shadow-[0_40px_80px_-50px_rgb(60_20_30/0.55)] sm:rounded-[32px] lg:h-[calc(100svh-var(--cx-header-h)-2.5rem)] lg:max-h-[860px] lg:min-h-[600px]"
          onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
          aria-roledescription="carousel"
        >
          {/* Photos, crossfading. The whole photo opens the slide's link. */}
          {slides.map((s, i) => {
            const img = (
              <picture>
                {s.mobileImageUrl && <source media="(max-width: 767px)" srcSet={s.mobileImageUrl} />}
                <img src={s.imageUrl} alt={i === index ? (productName(s.ctaLink) ?? s.title ?? "") : ""} loading={i === 0 ? "eager" : "lazy"} decoding="async"
                  className={cn("absolute inset-0 size-full object-cover object-[50%_28%] transition-transform duration-[1.8s] ease-out", photoCrop(s.imageUrl, "close"))} />
              </picture>
            );
            const cls = cn("absolute inset-0 block transition-opacity duration-[1100ms] ease-out", i === index ? "z-[1] opacity-100" : "pointer-events-none opacity-0");
            return s.ctaLink
              ? <Cta key={s.id} to={s.ctaLink} className={cls} label={productName(s.ctaLink) ?? s.title ?? undefined}>{img}</Cta>
              : <div key={s.id} className={cls}>{img}</div>;
          })}

          {/* Darkening chosen in admin, then a soft wash behind the words so they read on any photo */}
          <div className="pointer-events-none absolute inset-0 z-[2] bg-black transition-opacity duration-700" style={{ opacity: active.overlay / 100 }} />
          <div className={cn("pointer-events-none absolute inset-0 z-[2] transition-opacity duration-700 lg:hidden bg-gradient-to-t", light ? "from-black/80 via-black/35 to-transparent" : "from-paper via-paper/75 to-transparent")} />
          <div className={cn("pointer-events-none absolute inset-0 z-[2] hidden transition-all duration-700 lg:block",
            align === "center" ? (light ? "bg-[radial-gradient(60%_70%_at_50%_55%,rgb(0_0_0/0.55),transparent)]" : "bg-[radial-gradient(60%_70%_at_50%_55%,color-mix(in_oklab,var(--cx-paper)_88%,transparent),transparent)]")
              : cn(align === "right" ? "bg-gradient-to-l" : "bg-gradient-to-r", light ? "from-black/70 via-black/30 to-transparent" : "from-paper/90 via-paper/45 via-35% to-transparent to-70%"))} />

          {/* The words */}
          <div className={cn("pointer-events-none absolute inset-0 z-[3] flex items-end p-6 pb-28 sm:p-10 sm:pb-32 lg:items-center lg:p-16 lg:pb-16 xl:p-20",
            align === "center" ? "lg:justify-center lg:text-center" : align === "right" ? "lg:justify-end lg:text-right" : "")}>
            <div key={index} className={cn("pointer-events-auto max-w-[640px]", light ? "text-white [&_em]:text-sakura" : "text-ink")}>
              {words.eyebrow && (
                <p className={cn("mb-5 inline-flex animate-fade-up items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-4 text-sm font-medium backdrop-blur-md",
                  light ? "bg-white/15 text-white ring-1 ring-white/25" : "bg-white/70 text-brand ring-1 ring-brand/10")}>
                  <span className="grid size-6 place-items-center rounded-full bg-brand text-white"><Blossom className="size-3.5" /></span>
                  {words.eyebrow}
                </p>
              )}
              {words.title && (
                <h1 className="animate-fade-up font-display text-[clamp(3rem,6.6vw,7.4rem)] leading-[0.92] tracking-[-0.025em] [animation-delay:80ms]">
                  <Accented text={words.title} />
                </h1>
              )}
              {words.subtitle && (
                <p className={cn("mt-5 max-w-md animate-fade-up text-base leading-relaxed sm:mt-6 sm:text-[17px] [animation-delay:160ms]", align === "center" && "lg:mx-auto", align === "right" && "lg:ml-auto", light ? "text-white/85" : "text-ink/75")}>
                  {words.subtitle}
                </p>
              )}
              {words.ctaLabel && words.ctaLink && (
                <div className={cn("mt-7 flex animate-fade-up flex-wrap items-center gap-x-7 gap-y-3 sm:mt-8 [animation-delay:240ms]", align === "center" && "lg:justify-center", align === "right" && "lg:justify-end")}>
                  <Cta to={words.ctaLink} className={cn("btn btn-lg shadow-[0_14px_30px_-14px_rgb(0_0_0/0.55)]", light ? "btn-light" : "btn-dark")} onClick={(e) => burst(e.currentTarget, 10)}>
                    {words.ctaLabel} <ArrowRight className="size-4" />
                  </Cta>
                  <Link to="/shop?sort=newest" className={cn("link-underline text-[15px] font-medium", light && "text-white")}>See what’s new</Link>
                </div>
              )}
            </div>
          </div>

          {/* Bottom bar: progress, arrows, what's in the photo, and a peek at the next slide */}
          <div className="absolute inset-x-0 bottom-0 z-[4] flex items-end justify-between gap-4 p-5 sm:p-8 lg:px-16 xl:px-20">
            <div className={cn("flex items-center gap-4", light ? "text-white" : "text-ink")}>
              {count > 1 && (
                <>
                  <span className="font-display text-xl tabular-nums">{String(index + 1).padStart(2, "0")}<span className="opacity-40"> / {String(count).padStart(2, "0")}</span></span>
                  <div className="flex gap-1.5">
                    {slides.map((s, i) => (
                      <button key={s.id} type="button" onClick={() => go(i)} aria-label={`Show slide ${i + 1}`} aria-current={i === index}
                        className={cn("relative h-1 overflow-hidden rounded-full transition-all duration-500", i === index ? "w-14" : "w-6 hover:w-9", light ? "bg-white/30" : "bg-ink/15")}>
                        {i === index && <span key={`${index}-${paused}`} className={cn("absolute inset-y-0 left-0 rounded-full", light ? "bg-white" : "bg-ink", paused ? "w-full" : "animate-[hero-progress_7s_linear_both]")} />}
                      </button>
                    ))}
                  </div>
                  <div className="hidden gap-2 sm:flex">
                    {[{ d: -1, Icon: ChevronLeft, l: "Previous" }, { d: 1, Icon: ChevronRight, l: "Next" }].map(({ d, Icon, l }) => (
                      <button key={l} type="button" onClick={() => go(index + d)} aria-label={`${l} slide`}
                        className={cn("grid size-10 place-items-center rounded-full ring-1 backdrop-blur-md transition hover:scale-105", light ? "bg-white/10 ring-white/30 hover:bg-white hover:text-ink" : "bg-white/60 ring-ink/10 hover:bg-ink hover:text-white")}>
                        <Icon className="size-4" />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="flex items-end gap-3">
              {featured && active.ctaLink && (
                <Cta to={active.ctaLink} className="hidden items-center gap-1.5 rounded-full bg-white/90 px-4 py-2 text-[13px] font-medium text-ink shadow-sm backdrop-blur transition hover:bg-white sm:inline-flex">
                  <span className="text-muted">In the picture ·</span> {featured} <ArrowUpRight className="size-3.5" />
                </Cta>
              )}
              {count > 1 && (
                <button type="button" onClick={() => go(index + 1)} aria-label="Next slide"
                  className="group/next relative hidden h-28 w-44 overflow-hidden rounded-2xl ring-4 ring-white/70 shadow-lg md:block xl:h-32 xl:w-52">
                  <img src={next.imageUrl} alt="" className={cn("absolute inset-0 size-full object-cover object-[50%_28%] transition-transform duration-700", next.imageUrl.includes("/uploads/legacy/") ? "scale-[1.18] group-hover/next:scale-125" : "group-hover/next:scale-110")} />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                  <span className="absolute bottom-2.5 left-3 inline-flex items-center gap-1 text-xs font-medium text-white">Next <ArrowRight className="size-3.5" /></span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** The icon names the admin picks for trust badges. */
const USP_ICONS: Record<string, typeof Truck> = { truck: Truck, banknote: Banknote, refresh: RefreshCw, sparkles: Sparkles, shield: ShieldCheck, gift: Gift, clock: Clock, support: Headset, badge: Award };

export function UspStrip({ items }: { items: NonNullable<HomeSectionData["items"]> }) {
  if (!items.length) return null;
  return (
    <section className="bg-paper">
      <div className="container-x grid grid-cols-2 gap-x-6 gap-y-6 py-7 lg:grid-cols-4 lg:py-9">
        {items.map((it, i) => {
          const Icon = USP_ICONS[it.icon] ?? Sparkles;
          return (
            <div key={i} className={cn("group flex items-start gap-3.5", i > 0 && "lg:border-l lg:border-ink/10 lg:pl-6")}>
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-brand shadow-[0_8px_20px_-12px_rgb(140_15_42/0.5)] ring-1 ring-brand/10 transition duration-500 group-hover:-translate-y-0.5 group-hover:bg-brand group-hover:text-white">
                <Icon className="size-[18px]" strokeWidth={1.7} />
              </span>
              <div>
                <p className="text-[15px] font-medium text-ink">{it.title}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted">{it.text}</p>
              </div>
            </div>
          );
        })}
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

/** One collection on show: the photo and an editorial panel side by side, instead of a lone full-width tile. */
function FeaturedCollection({ c }: { c: NonNullable<HomeSectionData["categories"]>[number] }) {
  const photo = c.coverUrl ?? c.bannerUrl;
  return (
    <Link to={`/category/${c.slug}`} className="group grid overflow-hidden rounded-[22px] bg-paper shadow-soft ring-1 ring-ink/5 sm:rounded-[32px] md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="relative h-[52svh] min-h-[320px] overflow-hidden bg-blush md:h-[min(72svh,660px)]">
        {photo ? (
          <Img src={photo} alt={c.name} className={cn("absolute inset-0 size-full object-cover object-top transition-transform duration-[1.8s] ease-out group-hover:scale-[1.04]", photoCrop(photo, "close"))} />
        ) : (
          <Blossom center={false} className="absolute -right-14 -top-14 size-80 text-sakura/40" />
        )}
      </div>
      <div className="relative isolate flex flex-col justify-between gap-10 overflow-hidden p-7 sm:p-12 xl:p-16">
        <Blossom center={false} className="pointer-events-none absolute -bottom-24 -right-24 -z-10 size-80 text-sakura/25 transition-transform duration-[2s] ease-out group-hover:rotate-[30deg]" />
        <p className="eyebrow">The collection</p>
        <div>
          <h3 className="font-display text-[4rem] leading-[0.9] tracking-[-0.02em] sm:text-[6rem] xl:text-[7.5rem]">{c.name}</h3>
          {c.description && <p className="mt-6 max-w-sm text-[17px] leading-relaxed text-ink/70">{c.description}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 pt-6">
          <span className="text-sm text-muted">{c.productCount > 0 ? `${c.productCount} styles to explore` : "Coming soon"}</span>
          <span className="btn btn-dark">Shop {c.name} <ArrowRight className="size-4" /></span>
        </div>
      </div>
    </Link>
  );
}

export function CategoryTiles({ section }: { section: HomeSectionData }) {
  const cats = section.categories ?? [];
  if (cats.length === 1) {
    return (
      <section className="container-x pb-16 sm:pb-24">
        <Reveal><SectionHeading eyebrow={section.eyebrow} title={section.title} subtitle={section.subtitle} /></Reveal>
        <Reveal><FeaturedCollection c={cats[0]} /></Reveal>
      </section>
    );
  }
  const cols = cats.length === 2 ? "md:grid-cols-[2fr_1fr]" : cats.length === 3 ? "md:grid-cols-3" : cats.length > 3 ? "md:grid-cols-2 lg:grid-cols-4" : "";
  return (
    <section className="container-x pb-16 sm:pb-24">
      <Reveal><SectionHeading eyebrow={section.eyebrow} title={section.title} subtitle={section.subtitle} /></Reveal>
      <Reveal stagger className={cn("grid grid-cols-1 gap-3 sm:gap-4", cols)}>
        {cats.map((c, i) => {
          // A product photo from the collection first, then the collection banner set in admin.
          const photo = c.coverUrl ?? c.bannerUrl;
          return (
            <Link key={c.id} to={`/category/${c.slug}`} {...staggerItem(i)} className={cn("stagger-item group relative block h-[36svh] min-h-[280px] overflow-hidden rounded-card md:h-[64svh] md:max-h-[620px]", photo ? "bg-ink" : "bg-blush")}>
              {photo ? (
                <Img src={photo} alt={c.name} className={cn("absolute inset-0 size-full object-cover object-top transition-transform duration-[1.6s] ease-out", photoCrop(photo, "close"))} />
              ) : (
                <Blossom center={false} className="absolute -right-14 -top-14 size-80 text-sakura/40 transition-transform duration-[1.6s] ease-out group-hover:rotate-[24deg]" />
              )}
              {photo && <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />}
              <div className={cn("absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5 sm:p-7", photo ? "text-white" : "text-ink")}>
                <div className="min-w-0">
                  <h3 className="font-display text-5xl leading-none sm:text-6xl">{c.name}</h3>
                  {c.description && <p className={cn("mt-3 line-clamp-2 max-w-sm text-sm leading-relaxed opacity-0 transition-all duration-500 group-hover:opacity-100 max-md:opacity-100", photo ? "text-white/80" : "text-ink/70")}>{c.description}</p>}
                </div>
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

/** Editorial cards: one wide, or two side by side with the second set lower like a magazine spread. */
export function PromoBanner({ slides }: { slides: Banner[] }) {
  const two = slides.length > 1;
  return (
    <section className="container-x pb-16 sm:pb-24">
      <Reveal className={cn("grid grid-cols-1 gap-3 sm:gap-4", two && "md:grid-cols-[1.25fr_1fr] md:items-end")}>
        {slides.map((s, i) => {
          const light = s.theme === "light";
          const body = (
            <>
              <picture>
                {s.mobileImageUrl && <source media="(max-width: 767px)" srcSet={s.mobileImageUrl} />}
                <img src={s.imageUrl} alt={s.title ?? ""} loading="lazy" className={cn("absolute inset-0 -z-10 size-full object-cover transition-transform duration-[1.8s] ease-out", photoCrop(s.imageUrl, "close"))} />
              </picture>
              <div aria-hidden className={cn("absolute inset-0 -z-10", light ? "bg-gradient-to-t from-black/75 via-black/25 to-black/0" : "bg-gradient-to-t from-paper/95 via-paper/40 to-transparent")} />
              {s.overlay > 0 && <div className="absolute inset-0 -z-10" style={{ background: `rgba(20,10,12,${s.overlay / 100})` }} />}
              {/* Index in the corner, like a page number */}
              <span className={cn("absolute right-5 top-5 font-display text-lg tabular-nums sm:right-7 sm:top-7", light ? "text-white/70" : "text-ink/50")}>{String(i + 1).padStart(2, "0")}</span>
              <div className={cn("mt-auto flex w-full items-end justify-between gap-6 p-6 sm:p-9", s.align === "center" && "flex-col items-center text-center", s.align === "right" && "flex-row-reverse text-right")}>
                <div className="max-w-md">
                  {s.eyebrow && (
                    <p className={cn("mb-4 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] backdrop-blur-md", light ? "bg-white/15 text-white ring-1 ring-white/25" : "bg-white/70 text-brand ring-1 ring-brand/10")}>
                      <Blossom className="size-3" />{s.eyebrow}
                    </p>
                  )}
                  {s.title && <h2 className={cn("font-display text-[2.6rem] leading-[0.98] tracking-[-0.015em] sm:text-6xl", light ? "text-white [&_em]:text-sakura" : "text-ink")}><Accented text={s.title} /></h2>}
                  {s.subtitle && <p className={cn("mt-3 max-w-sm text-[15px] leading-relaxed", light ? "text-white/80" : "text-ink/70")}>{s.subtitle}</p>}
                  {s.ctaLabel && <p className={cn("mt-5 text-sm font-medium underline decoration-1 underline-offset-[6px] md:hidden", light ? "text-white" : "text-ink")}>{s.ctaLabel}</p>}
                </div>
                {s.ctaLink && (
                  <span className={cn("hidden shrink-0 items-center gap-2 rounded-full py-2 pl-5 pr-2 text-sm font-medium transition-all duration-500 md:inline-flex", light ? "bg-white text-ink group-hover:bg-sakura" : "bg-ink text-white group-hover:bg-brand")}>
                    {s.ctaLabel || "Shop now"}
                    <span className={cn("grid size-8 place-items-center rounded-full transition-transform duration-500 group-hover:-rotate-45", light ? "bg-ink text-white" : "bg-white text-ink")}><ArrowRight className="size-4" /></span>
                  </span>
                )}
              </div>
            </>
          );
          const cls = cn("group relative isolate flex overflow-hidden rounded-[22px] bg-blush shadow-[0_30px_60px_-40px_rgb(60_20_30/0.6)] sm:rounded-[28px]",
            two ? (i === 0 ? "min-h-[440px] md:min-h-[600px]" : "min-h-[400px] md:min-h-[480px]") : "min-h-[380px] sm:min-h-[520px]");
          return s.ctaLink
            ? <Cta key={s.id} to={s.ctaLink} className={cls} label={s.title ?? undefined}>{body}</Cta>
            : <div key={s.id} className={cls}>{body}</div>;
        })}
      </Reveal>
    </section>
  );
}

/** The brand story: a framed photo with a small second photo overlapping its corner, beside the words. */
export function StorySection({ section }: { section: HomeSectionData }) {
  return (
    <section className="relative isolate mb-16 overflow-hidden py-16 sm:mb-24 sm:py-28">
      {/* Warm paper band behind the photos */}
      <div aria-hidden className="absolute inset-y-0 left-0 -z-20 w-full bg-paper lg:w-[46%] lg:rounded-r-[48px]" />
      <SakuraBranch className="pointer-events-none absolute -right-6 -top-4 -z-10 w-[44vw] max-w-[320px] opacity-80 sm:w-[22vw]" />
      <div className="container-x grid items-center gap-14 lg:grid-cols-12 lg:gap-8">
        <Reveal className="relative mx-auto w-[86%] max-w-[520px] lg:col-span-5 lg:mx-0 lg:w-full">
          <span aria-hidden className="absolute inset-0 -translate-x-4 -translate-y-4 rounded-card border border-brand/25 sm:-translate-x-6 sm:-translate-y-6" />
          <div className="group relative aspect-[4/5] overflow-hidden rounded-card bg-blush shadow-[0_40px_70px_-45px_rgb(60_20_30/0.7)]">
            {section.imageUrl && <FramedPhoto src={section.imageUrl} alt={section.title ?? ""} />}
          </div>
          {section.secondImageUrl && (
            <div className="group absolute -bottom-10 -right-8 aspect-[4/5] w-[44%] overflow-hidden rounded-card bg-blush shadow-2xl ring-[6px] ring-white sm:-right-14">
              <FramedPhoto src={section.secondImageUrl} alt="" />
            </div>
          )}
          <span aria-hidden className="absolute -left-5 bottom-10 grid size-16 place-items-center rounded-full bg-brand text-white shadow-lg sm:-left-8 sm:size-20">
            <Blossom className="size-8 animate-[spin-slow_24s_linear_infinite] sm:size-10" />
          </span>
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
      <Reveal className={cn("relative isolate overflow-hidden rounded-card bg-blush", section.imageUrl && "grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]")}>
        {section.imageUrl && (
          <div className="group relative min-h-[240px] overflow-hidden sm:min-h-[320px]">
            <FramedPhoto src={section.imageUrl} alt="" />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-transparent to-blush/30" />
          </div>
        )}
        <div className="relative isolate overflow-hidden px-6 py-14 sm:px-12 sm:py-20">
        <SakuraBranch className="pointer-events-none absolute -right-6 -top-4 -z-10 w-[38%] max-w-[480px] opacity-90 lg:w-[70%]" />
        <div className={cn("grid grid-cols-1 items-end gap-8", !section.imageUrl && "lg:grid-cols-2 lg:gap-16")}>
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
        </div>
      </Reveal>
    </section>
  );
}
