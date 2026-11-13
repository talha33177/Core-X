import { useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { ChevronLeft, ChevronRight, Heart, Plus } from "lucide-react";
import { Img, Price, Stars } from "@/components/ui/Misc";
import { useCart } from "@/context/CartContext";
import { useWishlist } from "@/context/WishlistContext";
import { burst } from "@/lib/burst";
import type { ProductCard as Card } from "@/lib/types";
import { cn, discountPercent, photoCrop } from "@/lib/utils";

const TAG = "rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none tracking-wide shadow-[0_4px_12px_-6px_rgb(0_0_0/0.25)]";
const PHOTO = "absolute inset-0 size-full object-cover transition duration-[1.4s] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.045]";

export function ProductCard({ product: p, eager }: { product: Card; eager?: boolean }) {
  const cart = useCart();
  const wishlist = useWishlist();
  const [quick, setQuick] = useState(false);
  const [popped, setPopped] = useState(0);
  const wished = wishlist.has(p.id);
  const pct = discountPercent(p.price, p.salePrice);
  const sizes = p.variants.filter((v) => v.size);
  const single = p.variants.length === 1 ? p.variants[0] : null;

  const addVariant = (variantId: number, from?: HTMLElement) => {
    const v = p.variants.find((x) => x.id === variantId);
    if (!v?.available) return;
    if (from) burst(from, 10);
    cart.add({
      variantId: v.id, productId: p.id, slug: p.slug, name: p.name, image: p.image, size: v.size, color: v.color,
      price: p.finalPrice, compareAt: p.salePrice ? p.price : null, quantity: 1, category: p.category,
    });
    setQuick(false);
  };

  return (
    <article className="group relative">
      <div className="aspect-product relative overflow-hidden rounded-card bg-blush">
        <Link to={`/product/${p.slug}`} className="absolute inset-0" aria-label={p.name}>
          <Img src={p.image} alt={p.name} eager={eager} className={cn(PHOTO, photoCrop(p.image, "worn"), !p.inStock && "saturate-[.55]")} />
          {p.hoverImage && (
            <Img src={p.hoverImage} alt="" className={cn(PHOTO, photoCrop(p.hoverImage, "close"), "hidden opacity-0! group-hover:opacity-100! lg:block")} />
          )}
          {/* A hairline inner edge keeps pale photos from melting into the page */}
          <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-ink/[0.06]" />
        </Link>

        <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap items-start gap-1">
          {!p.inStock && <span className={cn(TAG, "bg-ink text-white")}>Sold out</span>}
          {p.inStock && pct > 0 && <span className={cn(TAG, "bg-white text-brand")}>−{pct}%</span>}
          {p.inStock && !pct && p.isNew && <span className={cn(TAG, "bg-white text-ink")}>New</span>}
          {p.badge && <span className={cn(TAG, "bg-sakura text-ink")}>{p.badge}</span>}
        </div>

        <button
          type="button"
          onClick={(e) => {
            if (!wished) burst(e.currentTarget, 8);
            setPopped((n) => n + 1);
            wishlist.toggle(p.id, p.name);
          }}
          className={cn(
            "absolute right-1.5 top-1.5 grid size-9 place-items-center transition duration-300 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100",
            wished ? "text-brand lg:opacity-100" : "text-ink hover:text-brand",
          )}
          aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
          aria-pressed={wished}
        >
          <span className="grid size-7 place-items-center rounded-full bg-white/85 backdrop-blur-sm">
            <Heart key={popped} className={cn("size-3.5", popped > 0 && "animate-[heart-pop_.45s_cubic-bezier(.34,1.56,.64,1)]")} fill={wished ? "currentColor" : "none"} />
          </span>
        </button>

        {p.inStock && (
          <>
            <button
              type="button"
              onClick={(e) => (single ? addVariant(single.id, e.currentTarget) : setQuick((q) => !q))}
              className="absolute bottom-2 right-2 grid size-9 place-items-center rounded-full bg-white text-ink transition active:scale-95 lg:hidden"
              aria-label="Quick add"
              aria-expanded={quick}
            >
              <Plus className={cn("size-4 transition-transform", quick && "rotate-45")} />
            </button>
            <div
              className={cn(
                "absolute inset-x-2 overflow-hidden rounded-[calc(var(--cx-radius)-4px)] bg-white/95 backdrop-blur-sm transition-all duration-300",
                quick ? "bottom-12 translate-y-0 opacity-100 lg:bottom-2" : "pointer-events-none bottom-2 translate-y-[calc(100%+0.5rem)] opacity-0 lg:group-hover:pointer-events-auto lg:group-hover:translate-y-0 lg:group-hover:opacity-100 lg:group-focus-within:pointer-events-auto lg:group-focus-within:translate-y-0 lg:group-focus-within:opacity-100",
              )}
            >
              {sizes.length > 0 ? (
                <div className="flex items-center gap-3 px-3 py-2">
                  <span className="text-[13px] font-medium text-ink">Quick add</span>
                  <div className="flex flex-1 flex-wrap justify-end gap-1">
                    {sizes.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        disabled={!v.available}
                        onClick={(e) => addVariant(v.id, e.currentTarget)}
                        aria-label={`Add size ${v.size} to bag`}
                        className="min-w-8 rounded-full px-2 py-1 text-[13px] font-medium transition hover:bg-ink hover:text-white disabled:cursor-not-allowed disabled:text-stone-300 disabled:line-through disabled:hover:bg-transparent"
                      >
                        {v.size}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <button type="button" className="w-full px-3 py-2.5 text-[13px] font-medium transition hover:bg-ink hover:text-white" onClick={(e) => single && addVariant(single.id, e.currentTarget)}>
                  Add to bag
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="px-0.5 pt-3.5">
        <h3 className="line-clamp-1 font-sans text-[15px] font-medium tracking-normal">
          <Link to={`/product/${p.slug}`} className="link-underline">{p.name}</Link>
        </h3>
        <Price price={p.price} sale={p.salePrice} size="sm" className="mt-0.5" />
        {(p.colors.length > 1 || p.ratingCount > 0) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            {p.colors.length > 1 && (
              <span className="flex gap-1">
                {p.colors.slice(0, 5).map((c) => (
                  <span key={c.name} title={c.name} className="size-3 rounded-full ring-1 ring-line" style={{ background: c.hex }} />
                ))}
              </span>
            )}
            {p.ratingCount > 0 && <span className="flex items-center gap-1"><Stars value={p.rating} size="size-3" /> ({p.ratingCount})</span>}
          </div>
        )}
      </div>
    </article>
  );
}

/** Index for staggered arrival when the grid sits inside a <Reveal stagger>. */
const order = (i: number) => ({ "--i": i % 8 }) as CSSProperties;

export function ProductGrid({ products, columns = 4, className }: { products: Card[]; columns?: 3 | 4; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 sm:gap-y-12", columns === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3", className)}>
      {products.map((p, i) => (
        <div key={p.id} className="stagger-item" style={order(i)}>
          <ProductCard product={p} eager={i < 4} />
        </div>
      ))}
    </div>
  );
}

export function ProductRail({ products }: { products: Card[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="relative">
      <div ref={ref} className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:gap-3 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0">
        {products.map((p, i) => (
          <div key={p.id} className="stagger-item w-[64%] shrink-0 snap-start sm:w-[40%] md:w-[30%] lg:w-[calc(25%-9px)]" style={order(i)}>
            <ProductCard product={p} eager={i < 4} />
          </div>
        ))}
      </div>
      {products.length > 4 && (
        <>
          <button onClick={() => scroll(-1)} className="absolute left-2 top-[38%] hidden size-11 place-items-center rounded-full bg-white/90 shadow-lift ring-1 ring-ink/5 backdrop-blur transition hover:bg-ink hover:text-white lg:grid" aria-label="Scroll left">
            <ChevronLeft className="size-4" />
          </button>
          <button onClick={() => scroll(1)} className="absolute right-2 top-[38%] hidden size-11 place-items-center rounded-full bg-white/90 shadow-lift ring-1 ring-ink/5 backdrop-blur transition hover:bg-ink hover:text-white lg:grid" aria-label="Scroll right">
            <ChevronRight className="size-4" />
          </button>
        </>
      )}
    </div>
  );
}

export function ProductCardSkeleton() {
  return (
    <div>
      <div className="skeleton aspect-product rounded-card" />
      <div className="skeleton mt-4 h-3 w-3/4" />
      <div className="skeleton mt-2 h-3 w-1/3" />
    </div>
  );
}
