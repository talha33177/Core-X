import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, ExternalLink, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import { del, download, errorMessage, get, post, put } from "@/lib/api";
import { money, relative } from "@/lib/format";
import type { Paged } from "@/lib/types";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { useConfirm } from "@/components/ui/Overlay";
import { PageLoader, Spinner, StatusPill } from "@/components/ui/Misc";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/Form";
import { AdminPage, DataTable, FilterSelect, KeyValueEditor, Pager, Panel, SaveBar, SearchBox, Tabs, TagsInput, Thumb } from "@/components/admin/kit";
import { GalleryEditor, type GalleryImage } from "@/components/admin/media";
import { RichText } from "@/components/admin/RichText";
import { cn, discountPercent, slugify } from "@/lib/utils";

interface ProductRow {
  id: number; name: string; slug: string; sku: string | null; price: number; salePrice: number | null; finalPrice: number; costPrice: number | null; status: string;
  totalStock: number; salesCount: number; isFeatured: boolean; manualStockOut: boolean; trackInventory: boolean; updatedAt: string; category: string | null; image: string | null; variants: number; lowStock: number;
}
interface CategoryOpt { id: number; name: string; parentId: number | null; sizeChartId: number | null }
interface Attributes { colors: { id: number; name: string; hex: string }[]; sizes: { id: number; name: string; sortOrder: number }[] }

export function ProductsList() {
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<Set<string | number>>(new Set());
  const status = params.get("status") ?? "all";
  const page = Number(params.get("page") ?? 1);
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v && v !== "all" ? next.set(k, v) : next.delete(k);
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };
  const query = { q: params.get("q"), status, categoryId: params.get("categoryId"), stock: params.get("stock"), sort: params.get("sort") };
  const { data, isFetching } = useQuery({ queryKey: ["admin", "products", params.toString()], queryFn: () => get<Paged<ProductRow>>("/api/admin/products", { ...query, page }), placeholderData: keepPreviousData });
  const { data: categories } = useQuery({ queryKey: ["admin", "categories"], queryFn: () => get<CategoryOpt[]>("/api/admin/categories") });

  const bulk = async (action: string) => {
    try {
      const res = await post<{ affected: number }>("/api/admin/products/bulk", { ids: [...selected], action });
      toast.success(`${res.affected} product(s) updated`);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["admin", "products"] });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const remove = async (p: ProductRow) => {
    if (!(await confirm({ title: `Delete “${p.name}”?`, message: "Products with orders are archived instead, so your sales history stays intact.", danger: true, confirmLabel: "Delete" }))) return;
    try {
      const res = await del<{ message?: string }>(`/api/admin/products/${p.id}`);
      toast.success(res.message ?? "Product deleted");
      qc.invalidateQueries({ queryKey: ["admin", "products"] });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const duplicate = async (p: ProductRow) => {
    const res = await post<{ id: number }>(`/api/admin/products/${p.id}/duplicate`);
    toast.success("Duplicated as a draft");
    navigate(`/admin/products/${res.id}`);
  };

  return (
    <AdminPage title="Products" description="Everything you sell — prices, variants, stock and photos."
      actions={<>
        <button className="btn btn-outline btn-sm rounded-xl!" onClick={() => download("/api/admin/products/export", query).catch((e) => toast.error(errorMessage(e)))}><Download className="size-4" /> Export</button>
        <Link to="/admin/products/new" className="btn btn-primary btn-sm rounded-xl!"><Plus className="size-4" /> Add product</Link>
      </>}>
      <Tabs className="mb-4" value={status} onChange={(v) => set({ status: v })} tabs={[{ value: "all", label: "All" }, { value: "active", label: "Active" }, { value: "draft", label: "Drafts" }, { value: "archived", label: "Archived" }]} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchBox className="w-full sm:w-72" value={params.get("q") ?? ""} onChange={(q) => set({ q })} placeholder="Search name, SKU, tag…" />
        <FilterSelect label="Category" value={params.get("categoryId") ?? "all"} onChange={(v) => set({ categoryId: v })} options={[{ value: "all", label: "All categories" }, ...(categories ?? []).map((c) => ({ value: String(c.id), label: c.name }))]} />
        <FilterSelect label="Stock" value={params.get("stock") ?? "all"} onChange={(v) => set({ stock: v })} options={[{ value: "all", label: "Any stock" }, { value: "in", label: "In stock" }, { value: "low", label: "Low stock" }, { value: "out", label: "Out of stock" }]} />
        <FilterSelect label="Sort" value={params.get("sort") ?? "newest"} onChange={(v) => set({ sort: v === "newest" ? null : v })} options={[{ value: "newest", label: "Newest" }, { value: "oldest", label: "Oldest" }, { value: "name", label: "Name" }, { value: "price", label: "Price ↑" }, { value: "price-desc", label: "Price ↓" }, { value: "stock", label: "Stock ↑" }, { value: "sales", label: "Best selling" }]} />
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-ink px-3 py-1.5 text-xs text-white">
            <span className="mr-1 font-medium">{selected.size} selected</span>
            {[["activate", "Activate"], ["draft", "Draft"], ["archive", "Archive"], ["feature", "Feature"], ["unfeature", "Unfeature"], ["stock-out", "Mark sold out"], ["stock-in", "Back in stock"]].map(([a, l]) => (
              <button key={a} onClick={() => bulk(a)} className="rounded-lg bg-white/10 px-2 py-1 hover:bg-white/20">{l}</button>
            ))}
          </div>
        )}
      </div>
      <DataTable
        rows={data?.items}
        loading={isFetching}
        rowKey={(p) => p.id}
        selected={selected}
        onToggle={(k) => setSelected((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })}
        onToggleAll={(keys) => setSelected(new Set(keys))}
        onRowClick={(p) => navigate(`/admin/products/${p.id}`)}
        empty={<span>No products yet. <Link to="/admin/products/new" className="text-brand underline">Add your first product</Link>.</span>}
        columns={[
          { key: "product", header: "Product", cell: (p) => (
            <div className="flex items-center gap-3">
              <Thumb src={p.image} />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate font-medium">{p.name}{p.isFeatured && <Sparkles className="size-3.5 text-amber-500" />}</p>
                <p className="text-xs text-stone-500">{p.sku ?? "—"} · {p.variants} variant{p.variants === 1 ? "" : "s"}</p>
              </div>
            </div>
          ) },
          { key: "category", header: "Category", cell: (p) => <span className="text-stone-600">{p.category ?? "—"}</span>, className: "hidden md:table-cell" },
          { key: "price", header: "Price", cell: (p) => <div className="tabular-nums"><p className="font-medium">{money(p.finalPrice)}</p>{p.salePrice && <p className="text-xs text-stone-400 line-through">{money(p.price)}</p>}</div> },
          { key: "stock", header: "Stock", cell: (p) => p.manualStockOut ? <span className="chip bg-rose-50 text-rose-700">Sold out</span> : !p.trackInventory ? <span className="text-xs text-stone-500">Not tracked</span> : (
            <span className={cn("tabular-nums", p.totalStock <= 0 ? "text-rose-600" : p.lowStock > 0 ? "text-amber-700" : "")}>{p.totalStock} in stock{p.lowStock > 0 && p.totalStock > 0 && <span className="block text-[11px]">{p.lowStock} low</span>}</span>
          ) },
          { key: "status", header: "Status", cell: (p) => <StatusPill status={p.status} /> },
          { key: "sales", header: "Sold", cell: (p) => <span className="tabular-nums text-stone-600">{p.salesCount}</span>, className: "hidden lg:table-cell" },
          { key: "updated", header: "Updated", cell: (p) => <span className="text-xs text-stone-500">{relative(p.updatedAt)}</span>, className: "hidden xl:table-cell" },
          { key: "actions", header: "", className: "text-right", cell: (p) => (
            <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              <a href={`/product/${p.slug}`} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-ink" title="View on store"><ExternalLink className="size-4" /></a>
              <button onClick={() => duplicate(p)} className="rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-ink" title="Duplicate"><Copy className="size-4" /></button>
              {user?.role !== "staff" && <button onClick={() => remove(p)} className="rounded-lg p-2 text-stone-400 hover:bg-rose-50 hover:text-rose-600" title="Delete"><Trash2 className="size-4" /></button>}
            </div>
          ) },
        ]}
      />
      {data && <Pager page={data.page} totalPages={data.totalPages} total={data.total} onChange={(p) => set({ page: String(p) })} />}
    </AdminPage>
  );
}

interface VariantForm { id?: number; colorId: number | null; sizeId: number | null; sku: string; stock: number; price: string; isActive: boolean }
interface ProductForm {
  name: string; slug: string; sku: string; shortDescription: string; description: string; price: string; salePrice: string; costPrice: string;
  categoryId: number | null; gender: string; tags: string[]; status: string; isFeatured: boolean; manualStockOut: boolean; trackInventory: boolean; allowBackorder: boolean;
  sizeChartId: number | null; badge: string; specs: { label: string; value: string }[]; seoTitle: string; seoDescription: string; images: GalleryImage[]; variants: VariantForm[];
}

const EMPTY: ProductForm = {
  name: "", slug: "", sku: "", shortDescription: "", description: "", price: "", salePrice: "", costPrice: "", categoryId: null, gender: "men", tags: [], status: "active",
  isFeatured: false, manualStockOut: false, trackInventory: true, allowBackorder: false, sizeChartId: null, badge: "", specs: [], seoTitle: "", seoDescription: "", images: [],
  variants: [{ colorId: null, sizeId: null, sku: "", stock: 0, price: "", isActive: true }],
};

export function ProductEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState<ProductForm>(EMPTY);
  const [initial, setInitial] = useState<string>(JSON.stringify(EMPTY));
  const [saving, setSaving] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [bulkStock, setBulkStock] = useState("");

  const { data: categories } = useQuery({ queryKey: ["admin", "categories"], queryFn: () => get<CategoryOpt[]>("/api/admin/categories") });
  const { data: attrs } = useQuery({ queryKey: ["admin", "attributes"], queryFn: () => get<Attributes>("/api/admin/attributes") });
  const { data: charts } = useQuery({ queryKey: ["admin", "size-charts"], queryFn: () => get<{ id: number; name: string }[]>("/api/admin/size-charts") });
  const { data: product, isLoading } = useQuery({
    queryKey: ["admin", "product", id],
    queryFn: () => get<Record<string, unknown>>(`/api/admin/products/${id}`),
    enabled: !isNew,
  });

  useEffect(() => {
    if (!product) return;
    const p = product as unknown as ProductForm & { price: number; salePrice: number | null; costPrice: number | null; variants: (Omit<VariantForm, "price" | "sku"> & { price: number | null; sku: string | null })[]; specs: { label: string; value: string }[] };
    const next: ProductForm = {
      ...EMPTY, ...p,
      sku: p.sku ?? "", shortDescription: p.shortDescription ?? "", description: p.description ?? "", gender: p.gender ?? "", badge: p.badge ?? "",
      seoTitle: p.seoTitle ?? "", seoDescription: p.seoDescription ?? "",
      price: String(p.price ?? ""), salePrice: p.salePrice ? String(p.salePrice) : "", costPrice: p.costPrice ? String(p.costPrice) : "",
      variants: p.variants.map((v) => ({ ...v, sku: v.sku ?? "", price: v.price ? String(v.price) : "" })),
    };
    setForm(next);
    setInitial(JSON.stringify(next));
    setSlugTouched(true);
  }, [product]);

  const dirty = JSON.stringify(form) !== initial;
  const set = (patch: Partial<ProductForm>) => setForm((f) => ({ ...f, ...patch }));
  const usedColors = useMemo(() => [...new Set(form.variants.map((v) => v.colorId).filter((x): x is number => x !== null))], [form.variants]);
  const usedSizes = useMemo(() => [...new Set(form.variants.map((v) => v.sizeId).filter((x): x is number => x !== null))], [form.variants]);
  const [pickColors, setPickColors] = useState<number[]>([]);
  const [pickSizes, setPickSizes] = useState<number[]>([]);
  useEffect(() => { setPickColors(usedColors); setPickSizes(usedSizes); }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isNew && (isLoading || !product)) return <PageLoader />;

  const generate = () => {
    const colors: (number | null)[] = pickColors.length ? pickColors : [null];
    const sizes: (number | null)[] = pickSizes.length ? [...pickSizes].sort((a, b) => (attrs?.sizes.find((s) => s.id === a)?.sortOrder ?? 0) - (attrs?.sizes.find((s) => s.id === b)?.sortOrder ?? 0)) : [null];
    const next: VariantForm[] = [];
    for (const c of colors) for (const s of sizes) {
      const existing = form.variants.find((v) => v.colorId === c && v.sizeId === s);
      const sizeName = attrs?.sizes.find((x) => x.id === s)?.name;
      next.push(existing ?? { colorId: c, sizeId: s, sku: form.sku && sizeName ? `${form.sku}-${sizeName}` : "", stock: 0, price: "", isActive: true });
    }
    set({ variants: next });
  };

  const save = async () => {
    if (!form.name.trim()) return toast.error("Give the product a name.");
    if (!form.price || Number(form.price) <= 0) return toast.error("Enter a regular price.");
    setSaving(true);
    try {
      const body = {
        ...form,
        price: Number(form.price), salePrice: form.salePrice ? Number(form.salePrice) : null, costPrice: form.costPrice ? Number(form.costPrice) : null,
        variants: form.variants.map((v) => ({ ...v, price: v.price ? Number(v.price) : null, stock: Number(v.stock) || 0 })),
      };
      const res = isNew ? await post<{ id: number }>("/api/admin/products", body) : await put<{ id: number }>(`/api/admin/products/${id}`, body);
      toast.success(isNew ? "Product created 🌸" : "Product saved");
      qc.invalidateQueries({ queryKey: ["admin", "products"] });
      qc.invalidateQueries({ queryKey: ["admin", "product", String(res.id)] });
      setInitial(JSON.stringify(form));
      if (isNew) navigate(`/admin/products/${res.id}`, { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const price = Number(form.price) || 0;
  const sale = Number(form.salePrice) || 0;
  const final = sale > 0 && sale < price ? sale : price;
  const cost = Number(form.costPrice) || 0;
  const margin = final > 0 && cost > 0 ? ((final - cost) / final) * 100 : null;
  const colorName = (cid: number | null) => attrs?.colors.find((c) => c.id === cid);
  const sizeName = (sid: number | null) => attrs?.sizes.find((s) => s.id === sid)?.name;

  return (
    <AdminPage back="/admin/products" title={isNew ? "Add product" : form.name || "Edit product"}
      description={!isNew && product ? `/${(product as { slug: string }).slug}` : "Fill in the details, add photos and set your sizes."}
      actions={<>
        {!isNew && <a href={`/product/${form.slug}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm rounded-xl!"><ExternalLink className="size-4" /> Preview</a>}
        <button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={saving}>{saving ? <Spinner className="size-4" /> : isNew ? "Create product" : "Save"}</button>
      </>}>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Panel title="Basics">
            <div className="space-y-4">
              <Field label="Product name" required><Input value={form.name} onChange={(e) => set({ name: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) })} placeholder="e.g. Cool Grey Panjabi" /></Field>
              <Field label="URL handle" hint={`yourstore.com/product/${form.slug || "…"}`}>
                <Input value={form.slug} onChange={(e) => { setSlugTouched(true); set({ slug: slugify(e.target.value) }); }} />
              </Field>
              <Field label="Short description" hint="Shown under the price and in search results">
                <Textarea rows={2} maxLength={600} value={form.shortDescription} onChange={(e) => set({ shortDescription: e.target.value })} />
              </Field>
              <Field label="Description"><RichText value={form.description} onChange={(description) => set({ description })} /></Field>
            </div>
          </Panel>

          <Panel title="Photos" description="Upload as many as you like — they're optimised automatically.">
            <GalleryEditor images={form.images} onChange={(images) => set({ images })} colors={(attrs?.colors ?? []).filter((c) => usedColors.includes(c.id))} />
          </Panel>

          <Panel title="Variants & stock" description="Choose the colours and sizes you offer, then generate the combinations.">
            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <p className="label">Colours</p>
                <div className="flex flex-wrap gap-2">
                  {attrs?.colors.map((c) => (
                    <button key={c.id} type="button" onClick={() => setPickColors((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]))}
                      className={cn("flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition", pickColors.includes(c.id) ? "border-ink bg-ink text-white" : "border-stone-200 hover:border-stone-400")}>
                      <span className="size-3.5 rounded-full ring-1 ring-black/10" style={{ background: c.hex }} />{c.name}
                    </button>
                  ))}
                  <Link to="/admin/attributes" className="rounded-full border border-dashed border-stone-300 px-3 py-1.5 text-xs text-stone-500 hover:text-brand">+ Manage</Link>
                </div>
              </div>
              <div>
                <p className="label">Sizes</p>
                <div className="flex flex-wrap gap-2">
                  {attrs?.sizes.map((s) => (
                    <button key={s.id} type="button" onClick={() => setPickSizes((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                      className={cn("min-w-11 rounded-full border px-3 py-1.5 text-xs transition", pickSizes.includes(s.id) ? "border-ink bg-ink text-white" : "border-stone-200 hover:border-stone-400")}>{s.name}</button>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-dark btn-sm rounded-xl!" onClick={generate}><Wand2 className="size-4" /> Generate {Math.max(1, pickColors.length) * Math.max(1, pickSizes.length)} variant(s)</button>
              <div className="ml-auto flex items-center gap-2">
                <input className="input input-sm w-28" inputMode="numeric" placeholder="Stock for all" value={bulkStock} onChange={(e) => setBulkStock(e.target.value.replace(/[^\d-]/g, ""))} />
                <button type="button" className="btn btn-outline btn-sm rounded-xl!" disabled={!bulkStock} onClick={() => { set({ variants: form.variants.map((v) => ({ ...v, stock: Number(bulkStock) })) }); setBulkStock(""); }}>Apply</button>
              </div>
            </div>
            <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200">
              <table className="w-full text-sm">
                <thead className="bg-stone-50 text-left text-[11px] uppercase tracking-wider text-stone-500">
                  <tr><th className="px-3 py-2.5">Variant</th><th className="px-3 py-2.5">SKU</th><th className="px-3 py-2.5">Stock</th><th className="px-3 py-2.5">Price override</th><th className="px-3 py-2.5">Active</th><th /></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {form.variants.map((v, i) => {
                    const c = colorName(v.colorId);
                    const upd = (patch: Partial<VariantForm>) => set({ variants: form.variants.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                    return (
                      <tr key={`${v.colorId}-${v.sizeId}-${i}`} className={cn(!v.isActive && "opacity-50")}>
                        <td className="px-3 py-2"><span className="flex items-center gap-2 whitespace-nowrap">{c && <span className="size-3.5 rounded-full ring-1 ring-black/10" style={{ background: c.hex }} />}{[c?.name, sizeName(v.sizeId)].filter(Boolean).join(" / ") || "Default"}</span></td>
                        <td className="px-3 py-2"><input className="input input-sm w-32" value={v.sku} onChange={(e) => upd({ sku: e.target.value })} /></td>
                        <td className="px-3 py-2"><input className={cn("input input-sm w-20 tabular-nums", v.stock <= 0 && "text-rose-600")} inputMode="numeric" value={v.stock} onChange={(e) => upd({ stock: Number(e.target.value.replace(/[^\d-]/g, "")) || 0 })} /></td>
                        <td className="px-3 py-2"><input className="input input-sm w-24" inputMode="decimal" placeholder={String(final || "")} value={v.price} onChange={(e) => upd({ price: e.target.value.replace(/[^\d.]/g, "") })} /></td>
                        <td className="px-3 py-2"><Switch checked={v.isActive} onChange={(isActive) => upd({ isActive })} /></td>
                        <td className="px-3 py-2 text-right">{form.variants.length > 1 && <button type="button" onClick={() => set({ variants: form.variants.filter((_, j) => j !== i) })} className="p-1 text-stone-400 hover:text-rose-600" aria-label="Remove variant"><Trash2 className="size-4" /></button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-stone-500">Total stock: <strong>{form.variants.filter((v) => v.isActive).reduce((s, v) => s + Math.max(0, Number(v.stock) || 0), 0)}</strong>. Stock changes are recorded in the inventory history.</p>
          </Panel>

          <Panel title="Details" description="Fabric, fit, care… shown in the “Details” tab.">
            <KeyValueEditor items={form.specs} onChange={(specs) => set({ specs })} keyLabel="e.g. Fabric" valueLabel="e.g. Bamboo viscose" />
          </Panel>

          <Panel title="Search engine listing">
            <div className="mb-4 rounded-xl border border-stone-200 p-4">
              <p className="text-xs text-emerald-800">{location.host}/product/{form.slug || "…"}</p>
              <p className="mt-0.5 truncate text-lg text-[#1a0dab]">{form.seoTitle || form.name || "Product title"}</p>
              <p className="line-clamp-2 text-sm text-stone-600">{form.seoDescription || form.shortDescription || "Add a short description to control how this product appears on Google."}</p>
            </div>
            <div className="grid gap-4">
              <Field label="SEO title" hint={`${(form.seoTitle || form.name).length}/60 characters`}><Input value={form.seoTitle} onChange={(e) => set({ seoTitle: e.target.value })} placeholder={form.name} /></Field>
              <Field label="Meta description" hint={`${(form.seoDescription || form.shortDescription).length}/160 characters`}><Textarea rows={2} value={form.seoDescription} onChange={(e) => set({ seoDescription: e.target.value })} placeholder={form.shortDescription} /></Field>
            </div>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Status">
            <Select value={form.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="active">Active — visible in store</option>
              <option value="draft">Draft — hidden</option>
              <option value="archived">Archived</option>
            </Select>
            <Switch className="mt-4" checked={form.isFeatured} onChange={(isFeatured) => set({ isFeatured })} label="Featured product" description="Shown in “Featured” homepage sections" />
          </Panel>

          <Panel title="Pricing">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Regular price" required><Input inputMode="decimal" value={form.price} onChange={(e) => set({ price: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
              <Field label="Sale price"><Input inputMode="decimal" value={form.salePrice} onChange={(e) => set({ salePrice: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
              <Field label="Cost per item" hint="Private — used for profit reports" className="col-span-2"><Input inputMode="decimal" value={form.costPrice} onChange={(e) => set({ costPrice: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-3 text-center text-xs">
              <div><p className="text-stone-500">Selling at</p><p className="mt-0.5 font-semibold text-ink">{money(final)}</p></div>
              <div><p className="text-stone-500">Discount</p><p className="mt-0.5 font-semibold text-ink">{discountPercent(price, sale) || 0}%</p></div>
              <div><p className="text-stone-500">Margin</p><p className={cn("mt-0.5 font-semibold", margin !== null && margin < 20 ? "text-rose-600" : "text-emerald-700")}>{margin === null ? "—" : `${margin.toFixed(0)}%`}</p></div>
            </div>
          </Panel>

          <Panel title="Organisation">
            <div className="space-y-4">
              <Field label="Category">
                <Select value={form.categoryId ?? ""} onChange={(e) => { const cid = e.target.value ? Number(e.target.value) : null; const cat = categories?.find((c) => c.id === cid); set({ categoryId: cid, sizeChartId: form.sizeChartId ?? cat?.sizeChartId ?? null }); }}>
                  <option value="">Uncategorised</option>
                  {categories?.map((c) => <option key={c.id} value={c.id}>{c.parentId ? "— " : ""}{c.name}</option>)}
                </Select>
              </Field>
              <Field label="For">
                <Select value={form.gender} onChange={(e) => set({ gender: e.target.value })}>
                  <option value="">—</option><option value="men">Men</option><option value="women">Women</option><option value="unisex">Unisex</option><option value="kids">Kids</option>
                </Select>
              </Field>
              <Field label="Size chart" hint="Leave empty to use the category's chart">
                <Select value={form.sizeChartId ?? ""} onChange={(e) => set({ sizeChartId: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Use category default</option>
                  {charts?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field label="Tags" hint="Used by search"><TagsInput value={form.tags} onChange={(tags) => set({ tags })} /></Field>
              <Field label="Badge" hint="Optional label on the product card, e.g. “Eid Special”"><Input value={form.badge} maxLength={40} onChange={(e) => set({ badge: e.target.value })} /></Field>
              <Field label="Product SKU"><Input value={form.sku} onChange={(e) => set({ sku: e.target.value.toUpperCase() })} placeholder="e.g. PNCG01" /></Field>
            </div>
          </Panel>

          <Panel title="Inventory">
            <div className="space-y-4">
              <Switch checked={form.trackInventory} onChange={(trackInventory) => set({ trackInventory })} label="Track stock" description="Stock goes down with each order and returns on cancellation" />
              <Switch checked={form.allowBackorder} onChange={(allowBackorder) => set({ allowBackorder })} label="Allow pre-orders" description="Keep selling when stock reaches zero" disabled={!form.trackInventory} />
              <Switch checked={form.manualStockOut} onChange={(manualStockOut) => set({ manualStockOut })} label="Mark as sold out" description="Hide the buy button regardless of stock" />
            </div>
          </Panel>
        </div>
      </div>
      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => setForm(JSON.parse(initial))} />
    </AdminPage>
  );
}
