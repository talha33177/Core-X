import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, History, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { del, errorMessage, get, post, put } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { Paged } from "@/lib/types";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Drawer, Modal, useConfirm } from "@/components/ui/Overlay";
import { Spinner } from "@/components/ui/Misc";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/Form";
import { AdminPage, ColorField, DataTable, FilterSelect, Pager, Panel, SearchBox, Thumb } from "@/components/admin/kit";
import { ImageField } from "@/components/admin/media";
import { cn } from "@/lib/utils";

function useAction() {
  const toast = useToast();
  const qc = useQueryClient();
  return async (fn: () => Promise<unknown>, success: string, keys: string[][]) => {
    try {
      await fn();
      toast.success(success);
      keys.forEach((k) => qc.invalidateQueries({ queryKey: k }));
      return true;
    } catch (err) {
      toast.error(errorMessage(err));
      return false;
    }
  };
}

// ───────────── categories ─────────────

interface Category {
  id: number; name: string; slug: string; description: string | null; imageUrl: string | null; bannerUrl: string | null; parentId: number | null; sortOrder: number;
  isActive: boolean; showInMenu: boolean; showOnHome: boolean; sizeChartId: number | null; seoTitle: string | null; seoDescription: string | null; productCount: number;
}

const emptyCategory = { name: "", slug: "", description: "", imageUrl: "", bannerUrl: "", parentId: null as number | null, sortOrder: 0, isActive: true, showInMenu: true, showOnHome: true, sizeChartId: null as number | null, seoTitle: "", seoDescription: "" };

export function CategoriesPage() {
  const { user } = useAuth();
  const confirm = useConfirm();
  const act = useAction();
  const canEdit = user?.role !== "staff";
  const { data } = useQuery({ queryKey: ["admin", "categories"], queryFn: () => get<Category[]>("/api/admin/categories") });
  const { data: charts } = useQuery({ queryKey: ["admin", "size-charts"], queryFn: () => get<{ id: number; name: string }[]>("/api/admin/size-charts") });
  const [editing, setEditing] = useState<(typeof emptyCategory & { id?: number }) | null>(null);
  const [saving, setSaving] = useState(false);

  const ordered = (data ?? []).filter((c) => !c.parentId).flatMap((c) => [c, ...(data ?? []).filter((s) => s.parentId === c.id)]);
  const orphans = (data ?? []).filter((c) => c.parentId && !(data ?? []).some((p) => p.id === c.parentId));
  const keys = [["admin", "categories"], ["store"]];

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    const body = { ...editing, slug: editing.slug || null };
    const ok = await act(() => (editing.id ? put(`/api/admin/categories/${editing.id}`, body) : post("/api/admin/categories", body)), "Category saved", keys);
    setSaving(false);
    if (ok) setEditing(null);
  };
  const move = async (c: Category, dir: number) => {
    const siblings = (data ?? []).filter((x) => x.parentId === c.parentId);
    const idx = siblings.findIndex((x) => x.id === c.id);
    const other = siblings[idx + dir];
    if (!other) return;
    await act(() => put("/api/admin/categories/reorder", siblings.map((s, i) => ({ id: s.id, sortOrder: s.id === c.id ? idx + dir : s.id === other.id ? idx : i }))), "Order updated", keys);
  };

  return (
    <AdminPage title="Categories" description="Organise products into collections. Subcategories appear in the shop menu."
      actions={canEdit && <button className="btn btn-primary btn-sm rounded-xl!" onClick={() => setEditing({ ...emptyCategory })}><Plus className="size-4" /> New category</button>}>
      <DataTable
        rows={[...ordered, ...orphans]}
        rowKey={(c) => c.id}
        onRowClick={canEdit ? (c) => setEditing({ ...emptyCategory, ...c, description: c.description ?? "", imageUrl: c.imageUrl ?? "", bannerUrl: c.bannerUrl ?? "", seoTitle: c.seoTitle ?? "", seoDescription: c.seoDescription ?? "" }) : undefined}
        columns={[
          { key: "name", header: "Category", cell: (c) => (
            <div className={cn("flex items-center gap-3", c.parentId !== null && "pl-8")}>
              <Thumb src={c.imageUrl} />
              <div><p className="font-medium">{c.parentId !== null && "↳ "}{c.name}</p><p className="text-xs text-stone-500">/category/{c.slug}</p></div>
            </div>
          ) },
          { key: "products", header: "Products", cell: (c) => <span className="tabular-nums">{c.productCount}</span> },
          { key: "flags", header: "Visibility", cell: (c) => (
            <div className="flex flex-wrap gap-1">
              <span className={cn("chip", c.isActive ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-500")}>{c.isActive ? "Active" : "Hidden"}</span>
              {c.showInMenu && <span className="chip bg-stone-100 text-stone-600">Menu</span>}
              {c.showOnHome && <span className="chip bg-stone-100 text-stone-600">Home</span>}
            </div>
          ) },
          { key: "actions", header: "", className: "text-right", cell: (c) => canEdit && (
            <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              <button onClick={() => move(c, -1)} className="rounded-lg p-2 text-stone-400 hover:bg-stone-100" aria-label="Move up"><ArrowUp className="size-4" /></button>
              <button onClick={() => move(c, 1)} className="rounded-lg p-2 text-stone-400 hover:bg-stone-100" aria-label="Move down"><ArrowDown className="size-4" /></button>
              <button onClick={async () => { if (await confirm({ title: `Delete “${c.name}”?`, message: "Products stay but become uncategorised; subcategories move up a level.", danger: true, confirmLabel: "Delete" })) await act(() => del(`/api/admin/categories/${c.id}`), "Category deleted", keys); }}
                className="rounded-lg p-2 text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete"><Trash2 className="size-4" /></button>
            </div>
          ) },
        ]}
      />
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Edit category" : "New category"} size="lg"
        footer={<><button className="btn btn-outline btn-sm rounded-xl!" onClick={() => setEditing(null)}>Cancel</button><button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={saving}>{saving ? <Spinner className="size-4" /> : "Save category"}</button></>}>
        {editing && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
            <Field label="URL handle" hint="Leave blank to generate"><Input value={editing.slug} onChange={(e) => setEditing({ ...editing, slug: e.target.value })} /></Field>
            <Field label="Parent category">
              <Select value={editing.parentId ?? ""} onChange={(e) => setEditing({ ...editing, parentId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">None (top level)</option>
                {data?.filter((c) => c.id !== editing.id && !c.parentId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Default size chart">
              <Select value={editing.sizeChartId ?? ""} onChange={(e) => setEditing({ ...editing, sizeChartId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">None</option>
                {charts?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Description" className="sm:col-span-2"><Textarea rows={2} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></Field>
            <ImageField label="Tile image" value={editing.imageUrl} onChange={(imageUrl) => setEditing({ ...editing, imageUrl })} folder="categories" aspect="aspect-[4/5]" />
            <ImageField label="Collection banner (optional)" value={editing.bannerUrl} onChange={(bannerUrl) => setEditing({ ...editing, bannerUrl })} folder="banners" aspect="aspect-[16/7]" hint="Wide image shown at the top of the collection page" />
            <div className="space-y-3 sm:col-span-2">
              <Switch checked={editing.isActive} onChange={(isActive) => setEditing({ ...editing, isActive })} label="Active" description="Hidden categories don't appear anywhere in the store" />
              <Switch checked={editing.showInMenu} onChange={(showInMenu) => setEditing({ ...editing, showInMenu })} label="Show in shop menu" />
              <Switch checked={editing.showOnHome} onChange={(showOnHome) => setEditing({ ...editing, showOnHome })} label="Show on homepage" />
            </div>
            <Field label="SEO title"><Input value={editing.seoTitle} onChange={(e) => setEditing({ ...editing, seoTitle: e.target.value })} /></Field>
            <Field label="SEO description"><Input value={editing.seoDescription} onChange={(e) => setEditing({ ...editing, seoDescription: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </AdminPage>
  );
}

// ───────────── colours & sizes ─────────────

export function AttributesPage() {
  const confirm = useConfirm();
  const act = useAction();
  const { data } = useQuery({ queryKey: ["admin", "attributes"], queryFn: () => get<{ colors: { id: number; name: string; hex: string; sortOrder: number; usage: number }[]; sizes: { id: number; name: string; sortOrder: number; usage: number }[] }>("/api/admin/attributes") });
  const [color, setColor] = useState<{ id?: number; name: string; hex: string; sortOrder: number } | null>(null);
  const [size, setSize] = useState<{ id?: number; name: string; sortOrder: number } | null>(null);
  const keys = [["admin", "attributes"]];

  return (
    <AdminPage title="Colours & sizes" description="Reusable options for product variants. Shoppers can filter by them.">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel title="Colours" actions={<button className="btn btn-outline btn-sm rounded-xl!" onClick={() => setColor({ name: "", hex: "#000000", sortOrder: data?.colors.length ?? 0 })}><Plus className="size-4" /> Add colour</button>} bodyClass="p-0">
          <ul className="divide-y divide-stone-100">
            {data?.colors.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-5 py-3">
                <span className="size-8 rounded-full ring-1 ring-black/10" style={{ background: c.hex }} />
                <div className="flex-1"><p className="font-medium">{c.name}</p><p className="font-mono text-xs text-stone-500">{c.hex} · used by {c.usage} variant(s)</p></div>
                <button onClick={() => setColor(c)} className="rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-ink" aria-label="Edit"><Pencil className="size-4" /></button>
                <button onClick={async () => { if (await confirm({ title: `Delete ${c.name}?`, danger: true, confirmLabel: "Delete" })) await act(() => del(`/api/admin/colors/${c.id}`), "Colour deleted", keys); }} className="rounded-lg p-2 text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete"><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Sizes" actions={<button className="btn btn-outline btn-sm rounded-xl!" onClick={() => setSize({ name: "", sortOrder: (data?.sizes.length ?? 0) + 1 })}><Plus className="size-4" /> Add size</button>} bodyClass="p-0">
          <ul className="divide-y divide-stone-100">
            {data?.sizes.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                <span className="grid size-9 place-items-center rounded-full border border-stone-200 text-xs font-semibold">{s.name}</span>
                <div className="flex-1"><p className="text-xs text-stone-500">Order {s.sortOrder} · used by {s.usage} variant(s)</p></div>
                <button onClick={() => setSize(s)} className="rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-ink" aria-label="Edit"><Pencil className="size-4" /></button>
                <button onClick={async () => { if (await confirm({ title: `Delete size ${s.name}?`, danger: true, confirmLabel: "Delete" })) await act(() => del(`/api/admin/sizes/${s.id}`), "Size deleted", keys); }} className="rounded-lg p-2 text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete"><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <Modal open={!!color} onClose={() => setColor(null)} title={color?.id ? "Edit colour" : "New colour"} size="sm"
        footer={<button className="btn btn-primary btn-sm rounded-xl!" onClick={async () => { if (color && await act(() => (color.id ? put(`/api/admin/colors/${color.id}`, color) : post("/api/admin/colors", color)), "Colour saved", keys)) setColor(null); }}>Save</button>}>
        {color && <div className="space-y-4">
          <Field label="Name"><Input value={color.name} onChange={(e) => setColor({ ...color, name: e.target.value })} placeholder="e.g. Dusty Rose" /></Field>
          <ColorField label="Swatch" value={color.hex} onChange={(hex) => setColor({ ...color, hex })} />
          <Field label="Sort order"><Input type="number" value={color.sortOrder} onChange={(e) => setColor({ ...color, sortOrder: Number(e.target.value) })} /></Field>
        </div>}
      </Modal>
      <Modal open={!!size} onClose={() => setSize(null)} title={size?.id ? "Edit size" : "New size"} size="sm"
        footer={<button className="btn btn-primary btn-sm rounded-xl!" onClick={async () => { if (size && await act(() => (size.id ? put(`/api/admin/sizes/${size.id}`, size) : post("/api/admin/sizes", size)), "Size saved", keys)) setSize(null); }}>Save</button>}>
        {size && <div className="space-y-4">
          <Field label="Size"><Input value={size.name} onChange={(e) => setSize({ ...size, name: e.target.value })} placeholder="e.g. XXL or 42" /></Field>
          <Field label="Sort order" hint="Smaller numbers appear first"><Input type="number" value={size.sortOrder} onChange={(e) => setSize({ ...size, sortOrder: Number(e.target.value) })} /></Field>
        </div>}
      </Modal>
    </AdminPage>
  );
}

// ───────────── size charts ─────────────

interface Chart { id?: number; name: string; unit: string; columns: string[]; rows: string[][]; note: string | null; imageUrl: string | null }

export function SizeChartsPage() {
  const confirm = useConfirm();
  const act = useAction();
  const { data } = useQuery({ queryKey: ["admin", "size-charts"], queryFn: () => get<Chart[]>("/api/admin/size-charts") });
  const [chart, setChart] = useState<Chart | null>(null);
  const keys = [["admin", "size-charts"]];
  const setCell = (r: number, c: number, v: string) => chart && setChart({ ...chart, rows: chart.rows.map((row, i) => (i === r ? row.map((cell, j) => (j === c ? v : cell)) : row)) });

  return (
    <AdminPage title="Size charts" description="Shown in the “Size guide” on product pages. Assign one per category or per product."
      actions={<button className="btn btn-primary btn-sm rounded-xl!" onClick={() => setChart({ name: "", unit: "inch", columns: ["Size", "Chest", "Length"], rows: [["M", "", ""]], note: "", imageUrl: "" })}><Plus className="size-4" /> New size chart</button>}>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.map((c) => (
          <button key={c.id} onClick={() => setChart(c)} className="rounded-2xl border border-stone-200 bg-white p-5 text-left transition hover:border-brand/40">
            <p className="font-semibold">{c.name}</p>
            <p className="text-xs text-stone-500">{c.columns.length} columns · {c.rows.length} sizes · {c.unit}</p>
            <div className="mt-3 flex flex-wrap gap-1">{c.rows.map((r) => <span key={r[0]} className="chip bg-stone-100 text-stone-600">{r[0]}</span>)}</div>
          </button>
        ))}
      </div>
      <Modal open={!!chart} onClose={() => setChart(null)} title={chart?.id ? "Edit size chart" : "New size chart"} size="xl"
        footer={<>
          {chart?.id && <button className="btn btn-sm mr-auto rounded-xl! text-rose-600 hover:bg-rose-50" onClick={async () => { if (await confirm({ title: "Delete this size chart?", danger: true, confirmLabel: "Delete" }) && await act(() => del(`/api/admin/size-charts/${chart.id}`), "Size chart deleted", keys)) setChart(null); }}>Delete</button>}
          <button className="btn btn-primary btn-sm rounded-xl!" onClick={async () => { if (chart && await act(() => (chart.id ? put(`/api/admin/size-charts/${chart.id}`, chart) : post("/api/admin/size-charts", chart)), "Size chart saved", keys)) setChart(null); }}>Save</button>
        </>}>
        {chart && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
              <Field label="Name"><Input value={chart.name} onChange={(e) => setChart({ ...chart, name: e.target.value })} placeholder="e.g. Panjabi size chart" /></Field>
              <Field label="Unit"><Select value={chart.unit} onChange={(e) => setChart({ ...chart, unit: e.target.value })}><option value="inch">inch</option><option value="cm">cm</option></Select></Field>
            </div>
            <div className="overflow-x-auto rounded-xl border border-stone-200">
              <table className="w-full text-sm">
                <thead className="bg-stone-50">
                  <tr>
                    {chart.columns.map((col, c) => (
                      <th key={c} className="p-2">
                        <div className="flex gap-1">
                          <input className="input input-sm font-semibold" value={col} onChange={(e) => setChart({ ...chart, columns: chart.columns.map((x, j) => (j === c ? e.target.value : x)) })} />
                          {chart.columns.length > 1 && <button className="px-1 text-stone-400 hover:text-rose-600" onClick={() => setChart({ ...chart, columns: chart.columns.filter((_, j) => j !== c), rows: chart.rows.map((r) => r.filter((_, j) => j !== c)) })} aria-label="Remove column"><Minus className="size-3.5" /></button>}
                        </div>
                      </th>
                    ))}
                    <th className="w-10 p-2"><button className="rounded-lg p-1.5 text-brand hover:bg-blush" onClick={() => setChart({ ...chart, columns: [...chart.columns, "New"], rows: chart.rows.map((r) => [...r, ""]) })} aria-label="Add column"><Plus className="size-4" /></button></th>
                  </tr>
                </thead>
                <tbody>
                  {chart.rows.map((row, r) => (
                    <tr key={r} className="border-t border-stone-100">
                      {chart.columns.map((_, c) => <td key={c} className="p-2"><input className="input input-sm" value={row[c] ?? ""} onChange={(e) => setCell(r, c, e.target.value)} /></td>)}
                      <td className="p-2"><button className="rounded-lg p-1.5 text-stone-400 hover:text-rose-600" onClick={() => setChart({ ...chart, rows: chart.rows.filter((_, i) => i !== r) })} aria-label="Remove row"><Trash2 className="size-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="inline-flex items-center gap-1.5 text-sm font-medium text-brand" onClick={() => setChart({ ...chart, rows: [...chart.rows, chart.columns.map(() => "")] })}><Plus className="size-4" /> Add size row</button>
            <Field label="Note"><Textarea rows={2} value={chart.note ?? ""} onChange={(e) => setChart({ ...chart, note: e.target.value })} placeholder="e.g. Between sizes? Choose the larger one." /></Field>
            <ImageField label="How-to-measure image (optional)" value={chart.imageUrl} onChange={(imageUrl) => setChart({ ...chart, imageUrl })} folder="content" aspect="aspect-[16/9]" contain />
          </div>
        )}
      </Modal>
    </AdminPage>
  );
}

// ───────────── inventory ─────────────

interface InvRow { id: number; productId: number; product: string; productStatus: string; trackInventory: boolean; manualStockOut: boolean; sku: string | null; stock: number; isActive: boolean; color: string | null; hex: string | null; size: string | null; image: string | null }
interface Movement { id: number; change: number; stockAfter: number; reason: string; reference: string | null; note: string | null; actorName: string | null; createdAt: string; product: string | null; variant: string | null }

function StockEditor({ row, onDone }: { row: InvRow; onDone: () => void }) {
  const [value, setValue] = useState(String(row.stock));
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => setValue(String(row.stock)), [row.stock]);
  const submit = async (mode: "set" | "adjust", amount: number, reason = "manual") => {
    setBusy(true);
    try {
      await put(`/api/admin/inventory/${row.id}`, { mode, amount, reason });
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      <button className="grid size-8 place-items-center rounded-lg border border-stone-200 hover:bg-stone-50" onClick={() => submit("adjust", -1)} disabled={busy} aria-label="Remove one"><Minus className="size-3.5" /></button>
      <input className={cn("h-8 w-16 rounded-lg border border-stone-200 text-center text-sm tabular-nums outline-none focus:border-brand", row.stock <= 0 && "text-rose-600")} value={value}
        onChange={(e) => setValue(e.target.value.replace(/[^\d-]/g, ""))} onKeyDown={(e) => e.key === "Enter" && submit("set", Number(value))} onBlur={() => Number(value) !== row.stock && value !== "" && submit("set", Number(value))} />
      <button className="grid size-8 place-items-center rounded-lg border border-stone-200 hover:bg-stone-50" onClick={() => submit("adjust", 1, "restock")} disabled={busy} aria-label="Add one"><Plus className="size-3.5" /></button>
      {busy && <Spinner className="ml-1 size-3.5 text-brand" />}
    </div>
  );
}

export function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const [history, setHistory] = useState<InvRow | null>(null);
  const page = Number(params.get("page") ?? 1);
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v && v !== "all" ? next.set(k, v) : next.delete(k);
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };
  const { data, isFetching } = useQuery({
    queryKey: ["admin", "inventory", params.toString()],
    queryFn: () => get<Paged<InvRow> & { lowStockThreshold: number }>("/api/admin/inventory", { q: params.get("q"), filter: params.get("filter"), page }),
    placeholderData: keepPreviousData,
  });
  const { data: moves } = useQuery({ queryKey: ["admin", "movements", history?.id], queryFn: () => get<Paged<Movement>>("/api/admin/inventory/movements", { variantId: history!.id }), enabled: !!history });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "inventory"] });
    qc.invalidateQueries({ queryKey: ["admin", "movements"] });
  };

  return (
    <AdminPage title="Inventory" description="Every size and colour you stock. Type a number and press Enter to update — each change is logged.">
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchBox className="w-full sm:w-72" value={params.get("q") ?? ""} onChange={(q) => set({ q })} placeholder="Product name or SKU…" />
        <FilterSelect label="Filter" value={params.get("filter") ?? "all"} onChange={(v) => set({ filter: v })} options={[{ value: "all", label: "All variants" }, { value: "low", label: `Low stock (≤ ${data?.lowStockThreshold ?? 3})` }, { value: "out", label: "Out of stock" }, { value: "untracked", label: "Not tracked" }]} />
      </div>
      <DataTable rows={data?.items} loading={isFetching} rowKey={(r) => r.id} empty="No variants match."
        columns={[
          { key: "product", header: "Product", cell: (r) => <Link to={`/admin/products/${r.productId}`} className="flex items-center gap-3 hover:text-brand"><Thumb src={r.image} className="size-10" /><div><p className="font-medium">{r.product}</p><p className="text-xs text-stone-500">{r.sku ?? "No SKU"}{r.productStatus !== "active" && ` · ${r.productStatus}`}</p></div></Link> },
          { key: "variant", header: "Variant", cell: (r) => <span className="flex items-center gap-2">{r.hex && <span className="size-3.5 rounded-full ring-1 ring-black/10" style={{ background: r.hex }} />}{[r.color, r.size].filter(Boolean).join(" / ") || "Default"}</span> },
          { key: "state", header: "State", cell: (r) => !r.trackInventory ? <span className="chip bg-stone-100 text-stone-500">Not tracked</span> : r.manualStockOut ? <span className="chip bg-rose-50 text-rose-700">Marked sold out</span> : r.stock <= 0 ? <span className="chip bg-rose-50 text-rose-700">Out of stock</span> : r.stock <= (data?.lowStockThreshold ?? 3) ? <span className="chip bg-amber-50 text-amber-800">Low</span> : <span className="chip bg-emerald-50 text-emerald-700">In stock</span> },
          { key: "stock", header: "Stock", cell: (r) => <StockEditor row={r} onDone={refresh} /> },
          { key: "history", header: "", className: "text-right", cell: (r) => <button onClick={() => setHistory(r)} className="rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-ink" title="History"><History className="size-4" /></button> },
        ]} />
      {data && <Pager page={data.page} totalPages={data.totalPages} total={data.total} onChange={(p) => set({ page: String(p) })} />}
      <Drawer open={!!history} onClose={() => setHistory(null)} title="Stock history" width="max-w-lg">
        <div className="p-5">
          <p className="font-medium">{history?.product}</p>
          <p className="mb-4 text-sm text-stone-500">{[history?.color, history?.size].filter(Boolean).join(" / ")}</p>
          <ul className="divide-y divide-stone-100">
            {moves?.items.map((m) => (
              <li key={m.id} className="flex items-start gap-3 py-3 text-sm">
                <span className={cn("mt-0.5 w-12 text-right font-semibold tabular-nums", m.change > 0 ? "text-emerald-700" : "text-rose-600")}>{m.change > 0 ? "+" : ""}{m.change}</span>
                <div className="flex-1">
                  <p className="capitalize">{m.reason}{m.reference && <span className="text-stone-500"> · {m.reference}</span>}</p>
                  {m.note && <p className="text-xs text-stone-500">{m.note}</p>}
                  <p className="text-xs text-stone-400">{dateTime(m.createdAt)} · {m.actorName ?? "system"}</p>
                </div>
                <span className="text-xs text-stone-500">→ {m.stockAfter}</span>
              </li>
            ))}
            {moves && moves.items.length === 0 && <li className="py-8 text-center text-sm text-stone-500">No stock changes recorded yet.</li>}
          </ul>
        </div>
      </Drawer>
    </AdminPage>
  );
}
