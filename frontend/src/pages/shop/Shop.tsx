import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, LayoutGrid, Rows3, SlidersHorizontal, X } from "lucide-react";
import { get } from "@/lib/api";
import { money } from "@/lib/format";
import type { ProductCard } from "@/lib/types";
import { useStore } from "@/context/StoreContext";
import { ProductCardSkeleton, ProductGrid } from "@/components/shop/ProductCard";
import { Drawer } from "@/components/ui/Overlay";
import { Accented, EmptyState, Img, Pagination, useTitle } from "@/components/ui/Misc";
import { Select, Switch } from "@/components/ui/Form";
import { Blossom } from "@/components/icons";
import { cn } from "@/lib/utils";

interface ListResponse {
  items: ProductCard[];
  total: number;
  page: number;
  totalPages: number;
  notFound?: boolean;
  category: { id: number; name: string; slug: string; description: string | null; bannerUrl: string | null; imageUrl: string | null; seoTitle: string | null; seoDescription: string | null; parent: { name: string; slug: string } | null } | null;
  facets: { sizes: string[]; colors: { name: string; hex: string }[]; price: { min: number; max: number } };
}

const SORTS = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "popular", label: "Best selling" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "rating", label: "Top rated" },
];

function csv(v: string | null) {
  return v ? v.split(",").filter(Boolean) : [];
}

function Filters({ data, params, update }: { data?: ListResponse; params: URLSearchParams; update: (patch: Record<string, string | null>) => void }) {
  const { categories } = useStore();
  const { slug } = useParams();
  const sizes = csv(params.get("sizes"));
  const colors = csv(params.get("colors"));
  const [min, setMin] = useState(params.get("minPrice") ?? "");
  const [max, setMax] = useState(params.get("maxPrice") ?? "");
  useEffect(() => {
    setMin(params.get("minPrice") ?? "");
    setMax(params.get("maxPrice") ?? "");
  }, [params]);
  const toggle = (key: string, list: string[], value: string) =>
    update({ [key]: (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]).join(",") || null });

  const heading = "mb-4 text-[11px] font-semibold uppercase tracking-[0.22em] text-ink";
  return (
    <div className="space-y-9">
      <div>
        <p className={heading}>Category</p>
        <ul className="space-y-2 text-[15px]">
          <li><Link to={{ pathname: "/shop", search: params.get("q") ? `?q=${params.get("q")}` : "" }} className={cn("hover:text-brand", !slug && "font-medium text-brand")}>All products</Link></li>
          {categories.filter((c) => !c.parentId).map((c) => (
            <li key={c.id}>
              <Link to={`/category/${c.slug}`} className={cn("flex items-center justify-between hover:text-brand", slug === c.slug && "font-medium text-brand")}>
                {c.name} <span className="text-xs text-muted">{c.productCount}</span>
              </Link>
              {categories.filter((s) => s.parentId === c.id).map((s) => (
                <Link key={s.id} to={`/category/${s.slug}`} className={cn("mt-1.5 block pl-3 text-sm text-muted hover:text-brand", slug === s.slug && "text-brand")}>{s.name}</Link>
              ))}
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-4">
        <Switch label="In stock only" checked={params.get("inStock") === "true"} onChange={(v) => update({ inStock: v ? "true" : null })} />
        <Switch label="On sale" checked={params.get("onSale") === "true"} onChange={(v) => update({ onSale: v ? "true" : null })} />
      </div>

      {data && data.facets.sizes.length > 0 && (
        <div>
          <p className={heading}>Size</p>
          <div className="flex flex-wrap gap-2">
            {data.facets.sizes.map((s) => (
              <button key={s} onClick={() => toggle("sizes", sizes, s)}
                className={cn("min-w-12 rounded-full border px-3.5 py-2 text-sm transition", sizes.includes(s) ? "border-ink bg-ink text-white" : "border-line hover:border-ink")}>
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {data && data.facets.colors.length > 0 && (
        <div>
          <p className={heading}>Colour</p>
          <div className="grid grid-cols-2 gap-2.5">
            {data.facets.colors.map((c) => (
              <button key={c.name} onClick={() => toggle("colors", colors, c.name)} className="flex items-center gap-2.5 text-left text-sm hover:text-brand">
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-full ring-1 ring-line ring-offset-2", colors.includes(c.name) && "ring-2 ring-ink")} style={{ background: c.hex }}>
                  {colors.includes(c.name) && <Check className={cn("size-3.5", parseInt(c.hex.slice(1, 3), 16) > 180 ? "text-ink" : "text-white")} strokeWidth={3} />}
                </span>
                <span className="truncate">{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {data && data.facets.price.max > 0 && (
        <div>
          <p className={heading}>Price</p>
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); update({ minPrice: min || null, maxPrice: max || null }); }}>
            <input className="input input-sm" inputMode="numeric" placeholder={String(Math.floor(data.facets.price.min))} value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} aria-label="Minimum price" />
            <span className="text-muted">–</span>
            <input className="input input-sm" inputMode="numeric" placeholder={String(Math.ceil(data.facets.price.max))} value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} aria-label="Maximum price" />
            <button className="btn btn-dark btn-sm px-3">Go</button>
          </form>
          <p className="mt-2 text-xs text-muted">{money(data.facets.price.min)} – {money(data.facets.price.max)}</p>
        </div>
      )}
    </div>
  );
}

export function ShopPage() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const { categories } = useStore();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dense, setDense] = useState(() => localStorage.getItem("corex.grid") !== "3");

  const page = Number(params.get("page") ?? 1);
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["products", slug ?? "", params.toString()],
    queryFn: () =>
      get<ListResponse>("/api/products", {
        category: slug, q: params.get("q"), sort: params.get("sort"), sizes: params.get("sizes"), colors: params.get("colors"),
        minPrice: params.get("minPrice"), maxPrice: params.get("maxPrice"), inStock: params.get("inStock"), onSale: params.get("onSale"),
        page, pageSize: 24,
      }),
    placeholderData: keepPreviousData,
  });

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    if (!("page" in patch)) next.delete("page");
    setParams(next);
  };

  const q = params.get("q");
  const onSale = params.get("onSale") === "true";
  const cat = data?.category;
  const title = cat?.name ?? (q ? `Results for “${q}”` : onSale ? "Sale" : params.get("sort") === "newest" ? "New Arrivals" : "Shop all");
  useTitle(cat?.seoTitle ?? title, cat?.seoDescription ?? cat?.description);

  const chips = [
    ...csv(params.get("sizes")).map((s) => ({ label: `Size ${s}`, clear: () => update({ sizes: csv(params.get("sizes")).filter((x) => x !== s).join(",") || null }) })),
    ...csv(params.get("colors")).map((c) => ({ label: c, clear: () => update({ colors: csv(params.get("colors")).filter((x) => x !== c).join(",") || null }) })),
    ...(params.get("minPrice") || params.get("maxPrice") ? [{ label: `${money(Number(params.get("minPrice") ?? 0))} – ${params.get("maxPrice") ? money(Number(params.get("maxPrice"))) : "max"}`, clear: () => update({ minPrice: null, maxPrice: null }) }] : []),
    ...(params.get("inStock") ? [{ label: "In stock", clear: () => update({ inStock: null }) }] : []),
    ...(onSale ? [{ label: "On sale", clear: () => update({ onSale: null }) }] : []),
    ...(q ? [{ label: `“${q}”`, clear: () => update({ q: null }) }] : []),
  ];

  if (data?.notFound) {
    return <EmptyState title="Collection not found" text="This collection may have moved or no longer exists." action={<Link to="/shop" className="btn btn-primary">Shop all products</Link>} className="py-32" />;
  }

  return (
    <div>
      {cat?.bannerUrl ? (
        <section className="container-x pt-3 sm:pt-4">
          <div className="relative isolate h-72 overflow-hidden rounded-[22px] sm:h-[420px] sm:rounded-[32px]">
            <img src={cat.bannerUrl} alt={cat.name} className="absolute inset-0 -z-10 size-full object-cover" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink/75 via-ink/20 to-transparent" />
            <div className="flex h-full flex-col justify-end p-6 text-white sm:p-12">
              <nav className="mb-4 flex items-center gap-1.5 text-xs text-white/70" aria-label="Breadcrumb">
                <Link to="/" className="hover:text-white">Home</Link>
                <ChevronRight className="size-3" />
                <span className="text-white">{cat.name}</span>
              </nav>
              <h1 className="font-display text-[3.2rem] leading-[0.95] tracking-[-0.02em] sm:text-7xl [&_em]:text-sakura">
                <Accented text={cat.name} />
                {data && <sup className="ml-2 align-super font-sans text-base font-medium tracking-normal text-white/70 sm:text-lg">{data.total}</sup>}
              </h1>
              {cat.description && <p className="mt-3 max-w-xl text-white/80">{cat.description}</p>}
            </div>
          </div>
        </section>
      ) : (
        <section className="container-x pt-3 sm:pt-4">
          <div className="relative isolate overflow-hidden rounded-[22px] bg-paper px-6 py-12 sm:rounded-[32px] sm:px-12 sm:py-16">
            <Blossom center={false} className="absolute -right-16 -top-16 -z-10 size-72 text-sakura/30" />
            <Blossom center={false} className="absolute -bottom-20 right-[22%] -z-10 hidden size-40 text-sakura/20 sm:block" />
            <nav className="mb-6 flex items-center gap-1.5 text-xs text-muted" aria-label="Breadcrumb">
              <Link to="/" className="hover:text-brand">Home</Link>
              <ChevronRight className="size-3" />
              {cat?.parent && <><Link to={`/category/${cat.parent.slug}`} className="hover:text-brand">{cat.parent.name}</Link><ChevronRight className="size-3" /></>}
              <span className="text-ink">{title}</span>
            </nav>
            <h1 className="font-display text-[3.2rem] leading-[0.95] tracking-[-0.02em] sm:text-7xl">
              <Accented text={title} />
              {data && <sup className="ml-2 align-super font-sans text-base font-medium tracking-normal text-muted sm:text-lg">{data.total}</sup>}
            </h1>
            {cat?.description && <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-ink/70">{cat.description}</p>}
            {!slug && (
              <div className="no-scrollbar mt-8 flex gap-2 overflow-x-auto p-1">
                {categories.filter((c) => !c.parentId && c.showInMenu).map((c) => (
                  <Link key={c.id} to={`/category/${c.slug}`} className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-4 text-sm shadow-soft ring-1 ring-ink/5 transition hover:-translate-y-0.5 hover:text-brand">
                    <Img src={c.imageUrl} alt="" className="size-7 rounded-full bg-blush object-contain p-0.5 mix-blend-multiply" />
                    {c.name}
                    <span className="text-xs text-muted">{c.productCount}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Sort and view controls float under the header as a slim frosted bar */}
      <div className="sticky top-[var(--cx-header-h)] z-30 pt-3">
        <div className="container-x">
        <div className="glass flex h-14 items-center justify-between gap-3 rounded-full pl-2 pr-2 sm:pl-5">
          <div className="flex items-center gap-3">
            <button onClick={() => setFiltersOpen(true)} className="btn btn-outline btn-sm lg:hidden"><SlidersHorizontal className="size-4" /> Filters{chips.length > 0 && ` (${chips.length})`}</button>
            <p className="hidden text-sm text-muted sm:block">{data ? `${data.total} ${data.total === 1 ? "product" : "products"}` : " "}</p>
          </div>
          <div className="flex items-center gap-2">
            <Select className="input-sm w-auto min-w-44 rounded-full! py-2" value={params.get("sort") ?? "featured"} onChange={(e) => update({ sort: e.target.value === "featured" ? null : e.target.value })} aria-label="Sort products">
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Select>
            <div className="hidden items-center rounded-full border border-line p-0.5 lg:flex">
              <button onClick={() => { setDense(false); localStorage.setItem("corex.grid", "3"); }} className={cn("grid size-8 place-items-center rounded-full", !dense && "bg-ink text-white")} aria-label="3 columns"><Rows3 className="size-4 rotate-90" /></button>
              <button onClick={() => { setDense(true); localStorage.setItem("corex.grid", "4"); }} className={cn("grid size-8 place-items-center rounded-full", dense && "bg-ink text-white")} aria-label="4 columns"><LayoutGrid className="size-4" /></button>
            </div>
          </div>
        </div>
        </div>
      </div>

      <div className="container-x grid grid-cols-1 gap-10 py-10 lg:grid-cols-[240px_1fr] xl:gap-14">
        <aside className="hidden lg:block">
          <div className="sticky top-[calc(var(--cx-header-h)+80px)] max-h-[calc(100vh-var(--cx-header-h)-100px)] overflow-y-auto pb-10 pr-2">
            <Filters data={data} params={params} update={update} />
          </div>
        </aside>

        <div className={cn("transition-opacity", isFetching && !isLoading && "opacity-60")}>
          {chips.length > 0 && (
            <div className="mb-6 flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <button key={c.label} onClick={c.clear} className="chip gap-1.5 bg-blush px-3 py-1.5 text-ink hover:bg-sakura/40">{c.label}<X className="size-3.5" /></button>
              ))}
              <button onClick={() => setParams(new URLSearchParams(params.get("sort") ? { sort: params.get("sort")! } : {}))} className="text-xs font-medium text-brand hover:underline">Clear all</button>
            </div>
          )}

          {isLoading ? (
            <div className="grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <ProductCardSkeleton key={i} />)}</div>
          ) : data && data.items.length > 0 ? (
            <>
              <ProductGrid products={data.items} columns={dense ? 4 : 3} className={dense ? "lg:grid-cols-3 xl:grid-cols-4" : ""} />
              <Pagination className="mt-14" page={data.page} totalPages={data.totalPages} onChange={(p) => { update({ page: p > 1 ? String(p) : null }); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
            </>
          ) : (
            <EmptyState title="Nothing matches yet" text="Try removing a filter or searching for something else." action={<button className="btn btn-primary" onClick={() => setParams(new URLSearchParams())}>Clear filters</button>} />
          )}
        </div>
      </div>

      <Drawer open={filtersOpen} onClose={() => setFiltersOpen(false)} side="left" title="Filters" width="max-w-sm" floating
        footer={<button className="btn btn-dark w-full" onClick={() => setFiltersOpen(false)}>Show {data?.total ?? ""} results</button>}>
        <div className="p-5"><Filters data={data} params={params} update={update} /></div>
      </Drawer>
    </div>
  );
}
