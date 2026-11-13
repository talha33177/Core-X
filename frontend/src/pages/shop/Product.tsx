import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, ChevronLeft, ChevronRight, Expand, Heart, Info, Link2, RefreshCw, Ruler, ShieldCheck, ShoppingBag, Truck, X, Zap } from "lucide-react";
import { errorMessage, get, post } from "@/lib/api";
import { money, date } from "@/lib/format";
import { track } from "@/lib/analytics";
import { burst } from "@/lib/burst";
import type { Paged, ProductCard, ProductDetail, Review } from "@/lib/types";
import { cn, discountPercent, storage } from "@/lib/utils";
import { useStore } from "@/context/StoreContext";
import { useCart } from "@/context/CartContext";
import { useWishlist } from "@/context/WishlistContext";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Modal } from "@/components/ui/Overlay";
import { Accordion, EmptyState, Img, PageLoader, Pagination, Price, QuantityStepper, SectionHeading, Spinner, StarInput, Stars, useTitle } from "@/components/ui/Misc";
import { Field, Input, Textarea } from "@/components/ui/Form";
import { ProductRail } from "@/components/shop/ProductCard";
import { Blossom, Facebook, WhatsApp } from "@/components/icons";

const recent = storage<number[]>("corex.recent.v1", []);

function Gallery({ images, name, onOpen }: { images: ProductDetail["images"]; name: string; onOpen: (i: number) => void }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => setActive(0), [images]);

  if (images.length === 0) return <Img src={null} alt={name} className="aspect-product w-full rounded-card" />;

  return (
    <div className="lg:flex lg:gap-4">
      {images.length > 1 && (
        <div className="no-scrollbar hidden max-h-[720px] w-20 shrink-0 flex-col gap-3 overflow-y-auto lg:flex">
          {images.map((img, i) => (
            <button key={img.id} onClick={() => setActive(i)} className={cn("overflow-hidden rounded-xl ring-offset-2 ring-offset-canvas transition duration-300", i === active ? "ring-[1.5px] ring-ink" : "opacity-55 hover:opacity-100")} aria-label={`View image ${i + 1}`}>
              <Img src={img.thumbUrl ?? img.url} alt="" className="aspect-product w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {/* Desktop main image with hover zoom */}
      <div
        className="relative hidden flex-1 cursor-zoom-in overflow-hidden rounded-card bg-blush lg:block"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
        }}
        onMouseLeave={() => setZoom(null)}
        onClick={() => onOpen(active)}
      >
        <Img src={images[active].url} alt={images[active].alt ?? name} eager className="aspect-product w-full object-cover transition-transform duration-200"
          sizes="(min-width: 1024px) 55vw, 100vw" />
        {zoom && (
          <div className="pointer-events-none absolute inset-0 bg-no-repeat" style={{ backgroundImage: `url(${images[active].url})`, backgroundSize: "200%", backgroundPosition: `${zoom.x}% ${zoom.y}%` }} />
        )}
        <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-ink/[0.06]" />
        <span className="pointer-events-none absolute bottom-4 right-4 grid size-11 place-items-center rounded-full bg-white/85 shadow-soft backdrop-blur"><Expand className="size-4" /></span>
      </div>

      {/* Mobile swipe gallery */}
      <div className="relative lg:hidden">
        <div ref={scroller} className="no-scrollbar -mx-4 flex snap-x snap-mandatory overflow-x-auto sm:mx-0"
          onScroll={(e) => setActive(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
          {images.map((img, i) => (
            <button key={img.id} className="w-full shrink-0 snap-center" onClick={() => onOpen(i)}>
              <Img src={img.url} alt={img.alt ?? name} eager={i === 0} className="aspect-product w-full bg-blush object-cover sm:rounded-card" />
            </button>
          ))}
        </div>
        {images.length > 1 && (
          <div className="absolute inset-x-0 bottom-4 flex justify-center gap-1.5">
            {images.map((img, i) => <span key={img.id} className={cn("h-1.5 rounded-full bg-white shadow transition-all", i === active ? "w-6" : "w-1.5 opacity-60")} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function Lightbox({ images, index, onClose, setIndex }: { images: ProductDetail["images"]; index: number | null; onClose: () => void; setIndex: (i: number) => void }) {
  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setIndex((index + 1) % images.length);
      if (e.key === "ArrowLeft") setIndex((index - 1 + images.length) % images.length);
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [index, images.length, onClose, setIndex]);
  if (index === null) return null;
  return (
    <div className="fixed inset-0 z-[95] flex animate-[fade-in_.2s] flex-col bg-white">
      <div className="flex items-center justify-between p-4">
        <span className="text-sm text-muted">{index + 1} / {images.length}</span>
        <button className="icon-btn" onClick={onClose} aria-label="Close"><X className="size-6" /></button>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-4 pb-6">
        <img src={images[index].url} alt={images[index].alt ?? ""} className="max-h-full max-w-full object-contain" />
        {images.length > 1 && (
          <>
            <button onClick={() => setIndex((index - 1 + images.length) % images.length)} className="absolute left-4 grid size-12 place-items-center rounded-full border border-line bg-white shadow" aria-label="Previous"><ChevronLeft /></button>
            <button onClick={() => setIndex((index + 1) % images.length)} className="absolute right-4 grid size-12 place-items-center rounded-full border border-line bg-white shadow" aria-label="Next"><ChevronRight /></button>
          </>
        )}
      </div>
    </div>
  );
}

function SizeGuide({ chart, open, onClose }: { chart: NonNullable<ProductDetail["sizeChart"]>; open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={chart.name} size="lg">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>{chart.columns.map((c, i) => <th key={i} className="bg-blush px-4 py-3 text-left font-semibold first:rounded-l-xl last:rounded-r-xl">{c}{i > 0 && <span className="ml-1 font-normal text-muted">({chart.unit})</span>}</th>)}</tr>
          </thead>
          <tbody>
            {chart.rows.map((row, r) => (
              <tr key={r} className="border-b border-line last:border-0">
                {row.map((cell, i) => <td key={i} className={cn("px-4 py-3 tabular-nums", i === 0 && "font-semibold")}>{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {chart.imageUrl && <img src={chart.imageUrl} alt="Size chart" className="mt-6 w-full rounded-card" />}
      {chart.note && <p className="mt-5 flex gap-2 rounded-xl bg-blush p-4 text-sm text-ink/80"><Ruler className="mt-0.5 size-4 shrink-0 text-brand" />{chart.note}</p>}
    </Modal>
  );
}

function Reviews({ product }: { product: ProductDetail }) {
  const { commerce } = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  const [form, setForm] = useState({ rating: 5, name: user?.name ?? "", email: user?.email ?? "", title: "", body: "" });
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({
    queryKey: ["reviews", product.slug, page],
    queryFn: () => get<Paged<Review>>(`/api/products/${product.slug}/reviews`, { page }),
  });
  const canWrite = commerce.enableReviews && (user || commerce.allowGuestReviews);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await post<{ message: string }>(`/api/products/${product.slug}/reviews`, form);
      toast.success(res.message);
      setWriting(false);
      setForm((f) => ({ ...f, title: "", body: "" }));
      qc.invalidateQueries({ queryKey: ["reviews", product.slug] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="reviews" className="container-x scroll-mt-28 py-16">
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[320px_1fr]">
        <div>
          <h2 className="section-title">Reviews</h2>
          <div className="mt-6 flex items-center gap-4">
            <span className="font-display text-6xl">{product.rating.count ? product.rating.average.toFixed(1) : "–"}</span>
            <div>
              <Stars value={product.rating.average} size="size-4" />
              <p className="mt-1 text-sm text-muted">{product.rating.count} {product.rating.count === 1 ? "review" : "reviews"}</p>
            </div>
          </div>
          <div className="mt-6 space-y-2">
            {product.rating.breakdown.map((b) => (
              <div key={b.star} className="flex items-center gap-3 text-sm">
                <span className="w-3 text-muted">{b.star}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                  <div className="h-full rounded-full bg-amber-400" style={{ width: `${product.rating.count ? (b.count / product.rating.count) * 100 : 0}%` }} />
                </div>
                <span className="w-6 text-right text-xs text-muted">{b.count}</span>
              </div>
            ))}
          </div>
          {canWrite && <button className="btn btn-outline mt-8 w-full" onClick={() => setWriting(true)}>Write a review</button>}
          {!canWrite && commerce.enableReviews && <p className="mt-8 text-sm text-muted"><Link to="/login" className="text-brand underline">Sign in</Link> to write a review.</p>}
        </div>

        <div>
          {data && data.items.length > 0 ? (
            <ul className="divide-y divide-line">
              {data.items.map((r) => (
                <li key={r.id} className="py-6 first:pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Stars value={r.rating} />
                    <span className="text-xs text-muted">{date(r.createdAt)}</span>
                  </div>
                  {r.title && <p className="mt-3 font-medium">{r.title}</p>}
                  <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-ink/80">{r.body}</p>
                  <p className="mt-3 flex items-center gap-2 text-sm font-medium">
                    {r.name}
                    {r.isVerifiedPurchase && <span className="inline-flex items-center gap-1 text-xs font-normal text-emerald-700"><BadgeCheck className="size-3.5" /> Verified buyer</span>}
                  </p>
                  {r.adminReply && (
                    <div className="mt-4 rounded-xl bg-blush p-4 text-sm">
                      <p className="mb-1 flex items-center gap-1.5 font-medium text-brand"><Blossom className="size-3.5" /> Reply from the team</p>
                      <p className="text-ink/80">{r.adminReply}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No reviews yet" text="Be the first to share what you think." className="py-10" />
          )}
          {data && <Pagination className="mt-6" page={data.page} totalPages={data.totalPages} onChange={setPage} />}
        </div>
      </div>

      <Modal open={writing} onClose={() => setWriting(false)} title="Write a review">
        <form onSubmit={submit} className="space-y-5">
          <Field label="Your rating"><StarInput value={form.rating} onChange={(rating) => setForm({ ...form, rating })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Email" hint="Never shown publicly"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          </div>
          <Field label="Title"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Sum it up in a few words" /></Field>
          <Field label="Review" required><Textarea required minLength={10} rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="How was the fit, fabric and quality?" /></Field>
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Submit review"}</button>
        </form>
      </Modal>
    </section>
  );
}

function RecentlyViewed({ excludeId }: { excludeId: number }) {
  const ids = recent.read().filter((id) => id !== excludeId).slice(0, 8);
  const { data } = useQuery({
    queryKey: ["recent", ids.join(",")],
    queryFn: () => post<ProductCard[]>("/api/products/by-ids", { ids }),
    enabled: ids.length > 0,
  });
  if (!data || data.length === 0) return null;
  return (
    <section className="container-x py-12">
      <SectionHeading eyebrow="Your picks" title="Recently viewed" />
      <ProductRail products={data} />
    </section>
  );
}

export function ProductPage() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { commerce, shippingZones } = useStore();
  const cart = useCart();
  const wishlist = useWishlist();
  const toast = useToast();
  const { data: p, isLoading, error } = useQuery({
    queryKey: ["product", slug],
    queryFn: () => get<ProductDetail>(`/api/products/${slug}`),
  });

  const [colorId, setColorId] = useState<number | null>(null);
  const [sizeId, setSizeId] = useState<number | null>(null);
  const [qty, setQty] = useState(1);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [guide, setGuide] = useState(false);
  const [sizeError, setSizeError] = useState(false);
  const buyBox = useRef<HTMLDivElement>(null);
  const [showSticky, setShowSticky] = useState(false);

  useTitle(p?.seo.title ?? p?.name, p?.seo.description ?? p?.shortDescription);

  // Old website links used the product id (/product/14): move to the proper address.
  useEffect(() => {
    if (p && p.slug !== slug) navigate(`/product/${p.slug}`, { replace: true });
  }, [p, slug, navigate]);

  useEffect(() => {
    if (!p) return;
    const firstAvailable = p.variants.find((v) => v.available);
    setColorId(p.colors.length ? firstAvailable?.colorId ?? p.colors[0].id : null);
    setSizeId(p.sizes.length === 1 ? p.sizes[0].id : null);
    setQty(1);
    track.viewItem({ id: p.id, name: p.name, price: p.finalPrice, category: p.category?.name });
    recent.write([p.id, ...recent.read().filter((id) => id !== p.id)].slice(0, 12));
  }, [p]);

  useEffect(() => {
    const el = buyBox.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setShowSticky(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [p]);

  const images = useMemo(() => {
    if (!p) return [];
    const tagged = p.images.filter((i) => i.colorId === colorId);
    return tagged.length ? [...tagged, ...p.images.filter((i) => i.colorId === null)] : p.images;
  }, [p, colorId]);

  if (isLoading) return <PageLoader />;
  if (error || !p) {
    return <EmptyState title="Product not found" text="It may have sold out or moved." action={<Link to="/shop" className="btn btn-primary">Continue shopping</Link>} className="py-32" />;
  }

  const variantFor = (sId: number | null) => p.variants.find((v) => (p.colors.length ? v.colorId === colorId : true) && (p.sizes.length ? v.sizeId === sId : true));
  const variant = variantFor(sizeId);
  const price = variant?.price ?? p.finalPrice;
  const compare = p.price > price ? p.price : null;
  const maxQty = Math.min(commerce.maxQuantityPerItem, variant?.stockLeft ?? commerce.maxQuantityPerItem);
  const wished = wishlist.has(p.id);
  const pct = discountPercent(p.price, price < p.price ? price : null);
  const colorName = p.colors.find((c) => c.id === colorId)?.name ?? null;
  const sizeName = p.sizes.find((s) => s.id === sizeId)?.name ?? null;

  const add = (buyNow = false, from?: HTMLElement) => {
    if (p.sizes.length > 0 && !sizeId) {
      setSizeError(true);
      toast.error("Please choose a size first.");
      buyBox.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!variant || !variant.available) return;
    if (from && !buyNow) burst(from, 14);
    cart.add(
      { variantId: variant.id, productId: p.id, slug: p.slug, name: p.name, image: images[0]?.thumbUrl ?? images[0]?.url ?? null, size: sizeName, color: colorName, price, compareAt: compare, quantity: qty, maxQuantity: maxQty, category: p.category?.name },
      { silent: buyNow },
    );
    if (buyNow) navigate("/checkout");
  };

  const share = async () => {
    const url = location.href;
    if (navigator.share) {
      try { await navigator.share({ title: p.name, url }); } catch { /* cancelled */ }
    } else {
      await navigator.clipboard?.writeText(url);
      toast.success("Link copied");
    }
  };

  const soldOut = !p.inStock;
  const canAdd = !!variant?.available || (p.sizes.length > 0 && !sizeId && !soldOut);

  return (
    <>
      <div className="container-x pt-6 sm:pt-8">
        <nav className="mb-6 flex items-center gap-1.5 text-xs text-muted" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-brand">Home</Link>
          <ChevronRight className="size-3" />
          {p.category?.parent && <><Link to={`/category/${p.category.parent.slug}`} className="hover:text-brand">{p.category.parent.name}</Link><ChevronRight className="size-3" /></>}
          {p.category && <><Link to={`/category/${p.category.slug}`} className="hover:text-brand">{p.category.name}</Link><ChevronRight className="size-3" /></>}
          <span className="truncate text-ink">{p.name}</span>
        </nav>
        {p.status !== "active" && <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Preview — this product is <strong>{p.status}</strong> and hidden from customers.</p>}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-7">
            <Gallery images={images} name={p.name} onOpen={setLightbox} />
          </div>

          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-[calc(var(--cx-header-h)+24px)]">
              {p.category && <Link to={`/category/${p.category.slug}`} className="eyebrow">{p.category.name}</Link>}
              <h1 className="mt-4 text-balance font-display text-[2.6rem] leading-[1] tracking-[-0.015em] sm:text-[3.5rem]">{p.name}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                {p.rating.count > 0 && (
                  <a href="#reviews" className="flex items-center gap-1.5 text-muted hover:text-brand"><Stars value={p.rating.average} /> {p.rating.average.toFixed(1)} ({p.rating.count})</a>
                )}
                {p.sku && <span className="text-xs text-muted">SKU: {variant?.sku ?? p.sku}</span>}
                {p.isNew && <span className="chip bg-blush text-brand">New</span>}
                {p.badge && <span className="chip bg-sakura/40 text-ink">{p.badge}</span>}
              </div>

              <div className="mt-6 flex items-end gap-3">
                <Price price={compare ?? price} sale={compare ? price : null} size="lg" />
                {pct > 0 && <span className="mb-1.5 rounded-full bg-brand px-2.5 py-1 text-xs font-medium leading-none text-white">−{pct}%</span>}
              </div>
              <p className="mt-1 text-xs text-muted">Inclusive of all taxes</p>
              {p.shortDescription && <p className="mt-5 text-[15px] leading-relaxed text-ink/75">{p.shortDescription}</p>}

              <div ref={buyBox} className="mt-8 space-y-7">
                {p.colors.length > 1 && (
                  <div>
                    <p className="mb-3 text-sm"><span className="font-medium">Colour:</span> <span className="text-muted">{colorName}</span></p>
                    <div className="flex flex-wrap gap-2.5">
                      {p.colors.map((c) => (
                        <button key={c.id} onClick={() => { setColorId(c.id); setSizeId(p.sizes.length === 1 ? p.sizes[0].id : null); }}
                          className={cn("size-10 rounded-full ring-1 ring-line ring-offset-2 transition", c.id === colorId ? "ring-2 ring-ink" : "hover:ring-ink/40")}
                          style={{ background: c.hex }} title={c.name} aria-label={c.name} aria-pressed={c.id === colorId} />
                      ))}
                    </div>
                  </div>
                )}

                {p.sizes.length > 0 && (
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-sm"><span className="font-medium">Size:</span> <span className="text-muted">{sizeName ?? "Select a size"}</span></p>
                      {p.sizeChart && (
                        <button onClick={() => setGuide(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-brand hover:underline"><Ruler className="size-3.5" /> Size guide</button>
                      )}
                    </div>
                    <div className={cn("flex flex-wrap gap-2", sizeError && "animate-[pop_.4s]")}>
                      {p.sizes.map((s) => {
                        const v = variantFor(s.id);
                        const available = !!v?.available;
                        return (
                          <button key={s.id} disabled={!available} onClick={() => { setSizeId(s.id); setSizeError(false); setQty(1); }}
                            className={cn(
                              "relative h-12 min-w-14 rounded-full border px-4 text-sm font-medium transition duration-300",
                              s.id === sizeId ? "border-ink bg-ink text-white shadow-[0_10px_22px_-12px_rgba(29,21,23,.7)]" : "border-line hover:-translate-y-0.5 hover:border-ink hover:shadow-[0_8px_18px_-12px_rgba(29,21,23,.5)]",
                              !available && "cursor-not-allowed border-dashed text-stone-300 line-through hover:border-line",
                              sizeError && !sizeId && available && "border-brand",
                            )}>
                            {s.name}
                            {available && v?.stockLeft && <span className="absolute -right-1 -top-2 rounded-full bg-brand px-1.5 text-[9px] leading-4 text-white">{v.stockLeft} left</span>}
                          </button>
                        );
                      })}
                    </div>
                    {variant?.stockLeft && <p className="mt-3 flex items-center gap-1.5 text-sm text-brand"><Zap className="size-4" /> Hurry — only {variant.stockLeft} left in this size</p>}
                  </div>
                )}

                {soldOut ? (
                  <div className="rounded-card border border-dashed border-line p-5 text-center">
                    <p className="font-medium">Currently sold out</p>
                    <p className="mt-1 text-sm text-muted">Message us and we'll let you know when it's back.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex gap-2 sm:gap-3">
                      <QuantityStepper value={qty} onChange={setQty} max={Math.max(1, maxQty)} />
                      <button className="btn btn-primary min-w-0 flex-1 px-4 py-4 sm:px-8" onClick={(e) => add(false, e.currentTarget)} disabled={!canAdd}>
                        <ShoppingBag className="size-4 shrink-0" /> <span className="truncate">Add to bag</span>
                      </button>
                      <button onClick={(e) => { if (!wished) burst(e.currentTarget, 10); wishlist.toggle(p.id, p.name); }} className={cn("grid size-[52px] shrink-0 place-items-center rounded-full border transition duration-300 hover:scale-105", wished ? "border-brand bg-blush text-brand" : "border-line hover:border-brand hover:text-brand")} aria-label="Save to wishlist" aria-pressed={wished}>
                        <Heart key={String(wished)} className={cn("size-5", wished && "animate-[heart-pop_.45s_cubic-bezier(.34,1.56,.64,1)]")} fill={wished ? "currentColor" : "none"} />
                      </button>
                    </div>
                    <button className="btn btn-dark btn-lg w-full" onClick={() => add(true)} disabled={!canAdd}>Buy it now</button>
                  </div>
                )}

                <div className="grid grid-cols-3 divide-x divide-ink/10 rounded-card bg-paper py-4 text-center text-[12px] leading-tight text-ink/70">
                  {[{ Icon: Truck, t: "Nationwide delivery" }, { Icon: ShieldCheck, t: "Cash on delivery" }, { Icon: RefreshCw, t: "Easy exchange" }].map(({ Icon, t }) => (
                    <div key={t} className="flex flex-col items-center gap-2 px-2">
                      <span className="grid size-9 place-items-center rounded-full bg-white text-brand shadow-soft"><Icon className="size-4" strokeWidth={1.7} /></span>
                      {t}
                    </div>
                  ))}
                </div>

                {commerce.productNote && (
                  <p className="flex gap-2.5 rounded-xl border border-brand/15 bg-blush p-4 text-[13px] leading-relaxed text-brand-dark"><Info className="mt-0.5 size-4 shrink-0" />{commerce.productNote}</p>
                )}
              </div>

              <div className="mt-8 border-t border-line">
                {p.description && <Accordion title="Description" defaultOpen><div className="prose-cx" dangerouslySetInnerHTML={{ __html: p.description }} /></Accordion>}
                {p.specs.length > 0 && (
                  <Accordion title="Details">
                    <dl className="divide-y divide-line text-sm">
                      {p.specs.map((s) => (
                        <div key={s.label} className="grid grid-cols-[120px_1fr] gap-4 py-2.5"><dt className="text-muted">{s.label}</dt><dd>{s.value}</dd></div>
                      ))}
                    </dl>
                  </Accordion>
                )}
                <Accordion title="Delivery & returns">
                  <div className="space-y-4 text-sm leading-relaxed text-ink/80">
                    {commerce.deliveryInfo && <p>{commerce.deliveryInfo}</p>}
                    {shippingZones.length > 0 && (
                      <ul className="divide-y divide-line rounded-xl border border-line">
                        {shippingZones.map((z) => (
                          <li key={z.id} className="flex justify-between gap-4 px-4 py-2.5"><span>{z.name}{z.estimatedDays && <span className="text-muted"> · {z.estimatedDays}</span>}</span><span className="font-medium">{money(z.rate)}</span></li>
                        ))}
                      </ul>
                    )}
                    {commerce.returnInfo && <p>{commerce.returnInfo}</p>}
                  </div>
                </Accordion>
              </div>

              <div className="mt-6 flex items-center gap-2 text-sm text-muted">
                Share:
                <a href={`https://wa.me/?text=${encodeURIComponent(`${p.name} ${location.href}`)}`} target="_blank" rel="noreferrer" className="icon-btn size-9" aria-label="Share on WhatsApp"><WhatsApp className="size-4" /></a>
                <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(location.href)}`} target="_blank" rel="noreferrer" className="icon-btn size-9" aria-label="Share on Facebook"><Facebook className="size-4" /></a>
                <button onClick={share} className="icon-btn size-9" aria-label="Copy link"><Link2 className="size-4" /></button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Reviews product={p} />

      {p.related.length > 0 && (
        <section className="container-x py-12">
          <SectionHeading eyebrow="Complete the look" title="You may also like" />
          <ProductRail products={p.related} />
        </section>
      )}
      <RecentlyViewed excludeId={p.id} />

      {/* Sticky mobile purchase bar */}
      {!soldOut && (
        <div className={cn("fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+10px)] z-[56] transition-all duration-500 ease-[cubic-bezier(.22,1,.36,1)] lg:hidden", showSticky ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-[130%] opacity-0")}>
          <div className="glass flex items-center gap-3 rounded-full py-1.5 pl-5 pr-1.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{p.name}</p>
              <p className="text-sm font-semibold text-brand">{money(price)}{sizeName && <span className="ml-2 font-normal text-muted">Size {sizeName}</span>}</p>
            </div>
            <button className="btn btn-primary" onClick={() => add(false)} disabled={!canAdd}><ShoppingBag className="size-4" /> Add</button>
          </div>
        </div>
      )}

      <Lightbox images={images} index={lightbox} onClose={() => setLightbox(null)} setIndex={setLightbox} />
      {p.sizeChart && <SizeGuide chart={p.sizeChart} open={guide} onClose={() => setGuide(false)} />}
    </>
  );
}
