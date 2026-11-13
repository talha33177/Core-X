import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, BadgeCheck, Check, ChevronDown, Eye, EyeOff, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { del, errorMessage, get, put, post } from "@/lib/api";
import { date, money } from "@/lib/format";
import type { Paged } from "@/lib/types";
import { useToast } from "@/context/ToastContext";
import { useStore } from "@/context/StoreContext";
import { Modal, useConfirm } from "@/components/ui/Overlay";
import { PageLoader, Spinner, Stars, StatusPill } from "@/components/ui/Misc";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/Form";
import { AdminPage, DataTable, Panel, SaveBar, Tabs, Thumb } from "@/components/admin/kit";
import { ImageField } from "@/components/admin/media";
import { cn } from "@/lib/utils";

// ───────────── coupons ─────────────

interface Coupon { id?: number; code: string; description: string | null; type: string; value: number; minOrderAmount: number | null; maxDiscount: number | null; usageLimit: number | null; perCustomerLimit: number | null; usedCount?: number; startsAt: string | null; endsAt: string | null; isActive: boolean }

const toLocal = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16) : "");
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

export function CouponsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin", "coupons"], queryFn: () => get<Coupon[]>("/api/admin/coupons") });
  const [edit, setEdit] = useState<Coupon | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      if (edit.id) await put(`/api/admin/coupons/${edit.id}`, edit);
      else await post("/api/admin/coupons", edit);
      toast.success("Coupon saved");
      setEdit(null);
      qc.invalidateQueries({ queryKey: ["admin", "coupons"] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const describe = (c: Coupon) => c.type === "percent" ? `${c.value}% off${c.maxDiscount ? ` (max ${money(c.maxDiscount)})` : ""}` : c.type === "fixed" ? `${money(c.value)} off` : "Free delivery";
  const state = (c: Coupon) => {
    const now = Date.now();
    if (!c.isActive) return ["Disabled", "bg-stone-100 text-stone-500"];
    if (c.endsAt && new Date(c.endsAt).getTime() < now) return ["Expired", "bg-stone-100 text-stone-500"];
    if (c.startsAt && new Date(c.startsAt).getTime() > now) return ["Scheduled", "bg-sky-50 text-sky-700"];
    if (c.usageLimit && (c.usedCount ?? 0) >= c.usageLimit) return ["Used up", "bg-stone-100 text-stone-500"];
    return ["Active", "bg-emerald-50 text-emerald-700"];
  };
  return (
    <AdminPage title="Coupons" description="Discount codes customers enter at checkout."
      actions={<button className="btn btn-primary btn-sm rounded-xl!" onClick={() => setEdit({ code: "", description: "", type: "percent", value: 10, minOrderAmount: null, maxDiscount: null, usageLimit: null, perCustomerLimit: 1, startsAt: null, endsAt: null, isActive: true })}><Plus className="size-4" /> New coupon</button>}>
      <DataTable rows={data} rowKey={(c) => c.id!} onRowClick={(c) => setEdit(c)} empty="No coupons yet."
        columns={[
          { key: "code", header: "Code", cell: (c) => <div><p className="font-mono font-semibold tracking-wider">{c.code}</p>{c.description && <p className="max-w-xs truncate text-xs text-stone-500">{c.description}</p>}</div> },
          { key: "discount", header: "Discount", cell: (c) => describe(c) },
          { key: "rules", header: "Rules", cell: (c) => <span className="text-xs text-stone-500">{[c.minOrderAmount && `min ${money(c.minOrderAmount)}`, c.perCustomerLimit && `${c.perCustomerLimit}× per customer`].filter(Boolean).join(" · ") || "—"}</span> },
          { key: "used", header: "Used", cell: (c) => <span className="tabular-nums">{c.usedCount ?? 0}{c.usageLimit ? ` / ${c.usageLimit}` : ""}</span> },
          { key: "dates", header: "Valid", cell: (c) => <span className="text-xs text-stone-500">{c.startsAt ? date(c.startsAt) : "Now"} → {c.endsAt ? date(c.endsAt) : "No end"}</span> },
          { key: "state", header: "Status", cell: (c) => { const [l, cls] = state(c); return <span className={cn("chip", cls)}>{l}</span>; } },
          { key: "x", header: "", className: "text-right", cell: (c) => <button onClick={async (e) => { e.stopPropagation(); if (await confirm({ title: `Delete ${c.code}?`, danger: true, confirmLabel: "Delete" })) { await del(`/api/admin/coupons/${c.id}`); qc.invalidateQueries({ queryKey: ["admin", "coupons"] }); } }} className="rounded-lg p-2 text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete"><Trash2 className="size-4" /></button> },
        ]} />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Edit ${edit.code}` : "New coupon"} size="lg"
        footer={<><button className="btn btn-outline btn-sm rounded-xl!" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={busy}>{busy ? <Spinner className="size-4" /> : "Save coupon"}</button></>}>
        {edit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Code" required hint="Letters, numbers, dashes"><Input className="font-mono uppercase" value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") })} placeholder="EID20" /></Field>
            <Field label="Type">
              <Select value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}>
                <option value="percent">Percentage off</option><option value="fixed">Fixed amount off</option><option value="free_shipping">Free delivery</option>
              </Select>
            </Field>
            {edit.type !== "free_shipping" && <Field label={edit.type === "percent" ? "Percent" : "Amount"}><Input inputMode="decimal" value={edit.value} onChange={(e) => setEdit({ ...edit, value: Number(e.target.value.replace(/[^\d.]/g, "")) })} /></Field>}
            {edit.type === "percent" && <Field label="Maximum discount" hint="Optional cap"><Input inputMode="decimal" value={edit.maxDiscount ?? ""} onChange={(e) => setEdit({ ...edit, maxDiscount: e.target.value ? Number(e.target.value) : null })} /></Field>}
            <Field label="Minimum order"><Input inputMode="decimal" value={edit.minOrderAmount ?? ""} onChange={(e) => setEdit({ ...edit, minOrderAmount: e.target.value ? Number(e.target.value) : null })} /></Field>
            <Field label="Total uses allowed" hint="Leave empty for unlimited"><Input inputMode="numeric" value={edit.usageLimit ?? ""} onChange={(e) => setEdit({ ...edit, usageLimit: e.target.value ? Number(e.target.value) : null })} /></Field>
            <Field label="Uses per customer" hint="Checked by account and phone number"><Input inputMode="numeric" value={edit.perCustomerLimit ?? ""} onChange={(e) => setEdit({ ...edit, perCustomerLimit: e.target.value ? Number(e.target.value) : null })} /></Field>
            <Field label="Starts"><Input type="datetime-local" value={toLocal(edit.startsAt)} onChange={(e) => setEdit({ ...edit, startsAt: fromLocal(e.target.value) })} /></Field>
            <Field label="Ends"><Input type="datetime-local" value={toLocal(edit.endsAt)} onChange={(e) => setEdit({ ...edit, endsAt: fromLocal(e.target.value) })} /></Field>
            <Field label="Internal description" className="sm:col-span-2"><Input value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Switch className="sm:col-span-2" checked={edit.isActive} onChange={(isActive) => setEdit({ ...edit, isActive })} label="Active" />
          </div>
        )}
      </Modal>
    </AdminPage>
  );
}

// ───────────── banners ─────────────

const BANNER_GROUPS = {
  hero: { title: "Hero photos", hint: "Full-width photos that fade from one to the next — any fashion photo works (wide, about 16:8; add a 4:5 mobile image for phones). A slide without a title shows the headline of the one that has one. Text position, text colour and darkening apply per photo, and a /product/… link shows the product's name on the photo." },
  details: { title: "Close-up tiles", hint: "Up to 4 close-up photos for “Worth a closer look”. The title is the caption on the photo." },
  promo: { title: "Promo banners", hint: "Recommended 1800 × 900px. Shown only when the Promo section is switched on in Homepage." },
};

interface BannerForm { id?: number; title: string | null; subtitle: string | null; eyebrow: string | null; ctaLabel: string | null; ctaLink: string | null; imageUrl: string; mobileImageUrl: string | null; align: string; theme: string; overlay: number; placement: string; sortOrder: number; isActive: boolean; startsAt: string | null; endsAt: string | null }

export function BannersPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin", "banners"], queryFn: () => get<BannerForm[]>("/api/admin/banners") });
  const [edit, setEdit] = useState<BannerForm | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin", "banners"] }); qc.invalidateQueries({ queryKey: ["home"] }); };
  const save = async () => {
    if (!edit) return;
    if (!edit.imageUrl) return toast.error("Add an image first.");
    setBusy(true);
    try {
      if (edit.id) await put(`/api/admin/banners/${edit.id}`, edit);
      else await post("/api/admin/banners", edit);
      toast.success("Banner saved");
      setEdit(null);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const move = async (list: BannerForm[], index: number, dir: number) => {
    const other = list[index + dir];
    if (!other) return;
    const reordered = [...list];
    [reordered[index], reordered[index + dir]] = [reordered[index + dir], reordered[index]];
    await put("/api/admin/banners/reorder", reordered.map((b, i) => ({ id: b.id, sortOrder: i })));
    refresh();
  };
  const group = (placement: string) => (data ?? []).filter((b) => b.placement === placement);
  const blank = (placement: string): BannerForm => ({ title: "", subtitle: "", eyebrow: "", ctaLabel: "Shop now", ctaLink: "/shop", imageUrl: "", mobileImageUrl: "", align: "left", theme: placement === "hero" ? "dark" : "light", overlay: 0, placement, sortOrder: group(placement).length, isActive: true, startsAt: null, endsAt: null });

  return (
    <AdminPage title="Banners" description="The hero photos at the top of the homepage, the close-up tiles and the promotional banners.">
      {(["hero", "details", "promo"] as const).map((placement) => (
        <Panel key={placement} className="mb-6" title={BANNER_GROUPS[placement].title} description={BANNER_GROUPS[placement].hint}
          actions={<button className="btn btn-outline btn-sm rounded-xl!" onClick={() => setEdit(blank(placement))}><Plus className="size-4" /> Add {placement === "promo" ? "banner" : "photo"}</button>}>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {group(placement).map((b, i, list) => (
              <div key={b.id} className={cn("overflow-hidden rounded-2xl border border-stone-200 bg-white", !b.isActive && "opacity-60")}>
                <div className="relative aspect-[16/8] bg-stone-100">
                  <img src={b.imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
                  <span className={cn("absolute left-3 top-3 chip", b.isActive ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-500")}>{b.isActive ? "Live" : "Hidden"}</span>
                </div>
                <div className="flex items-start gap-2 p-4">
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{b.title || "Untitled"}</p><p className="truncate text-xs text-stone-500">{b.ctaLabel} → {b.ctaLink}</p></div>
                  <button onClick={() => move(list, i, -1)} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100" aria-label="Move earlier"><ArrowUp className="size-4" /></button>
                  <button onClick={() => move(list, i, 1)} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100" aria-label="Move later"><ArrowDown className="size-4" /></button>
                  <button onClick={() => setEdit(b)} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-ink" aria-label="Edit"><Pencil className="size-4" /></button>
                  <button onClick={async () => { if (await confirm({ title: "Delete this banner?", danger: true, confirmLabel: "Delete" })) { await del(`/api/admin/banners/${b.id}`); refresh(); } }} className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete"><Trash2 className="size-4" /></button>
                </div>
              </div>
            ))}
            {group(placement).length === 0 && <p className="text-sm text-stone-500">Nothing here yet.</p>}
          </div>
        </Panel>
      ))}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit banner" : "New banner"} size="xl"
        footer={<><button className="btn btn-outline btn-sm rounded-xl!" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={busy}>{busy ? <Spinner className="size-4" /> : "Save banner"}</button></>}>
        {edit && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="space-y-4">
              <ImageField label="Image (desktop)" value={edit.imageUrl} onChange={(imageUrl) => setEdit({ ...edit, imageUrl })} folder="banners" aspect="aspect-[16/8]" />
              <ImageField label="Mobile image (optional)" value={edit.mobileImageUrl} onChange={(mobileImageUrl) => setEdit({ ...edit, mobileImageUrl })} folder="banners" aspect="aspect-[4/5] max-w-48" />
            </div>
            <div className="grid content-start gap-4 sm:grid-cols-2">
              <Field label="Small heading" className="sm:col-span-2"><Input value={edit.eyebrow ?? ""} onChange={(e) => setEdit({ ...edit, eyebrow: e.target.value })} placeholder="e.g. New season" /></Field>
              <Field label="Title" className="sm:col-span-2"><Input value={edit.title ?? ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
              <Field label="Subtitle" className="sm:col-span-2"><Textarea rows={2} value={edit.subtitle ?? ""} onChange={(e) => setEdit({ ...edit, subtitle: e.target.value })} /></Field>
              <Field label="Button text"><Input value={edit.ctaLabel ?? ""} onChange={(e) => setEdit({ ...edit, ctaLabel: e.target.value })} /></Field>
              <Field label="Button link"><Input value={edit.ctaLink ?? ""} onChange={(e) => setEdit({ ...edit, ctaLink: e.target.value })} placeholder="/shop" /></Field>
              <Field label="Text position"><Select value={edit.align} onChange={(e) => setEdit({ ...edit, align: e.target.value })}><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></Select></Field>
              <Field label="Text colour"><Select value={edit.theme} onChange={(e) => setEdit({ ...edit, theme: e.target.value })}><option value="dark">Dark text (light image)</option><option value="light">Light text (dark image)</option></Select></Field>
              <Field label={`Darken image · ${edit.overlay}%`} className="sm:col-span-2"><input type="range" min={0} max={80} value={edit.overlay} onChange={(e) => setEdit({ ...edit, overlay: Number(e.target.value) })} className="w-full accent-[var(--cx-primary)]" /></Field>
              <Field label="Show from"><Input type="datetime-local" value={toLocal(edit.startsAt)} onChange={(e) => setEdit({ ...edit, startsAt: fromLocal(e.target.value) })} /></Field>
              <Field label="Show until"><Input type="datetime-local" value={toLocal(edit.endsAt)} onChange={(e) => setEdit({ ...edit, endsAt: fromLocal(e.target.value) })} /></Field>
              <Switch className="sm:col-span-2" checked={edit.isActive} onChange={(isActive) => setEdit({ ...edit, isActive })} label="Live" />
            </div>
          </div>
        )}
      </Modal>
    </AdminPage>
  );
}

// ───────────── homepage builder ─────────────

interface Section { id: string; type: string; enabled: boolean; eyebrow: string; title: string; subtitle: string; source: string; categoryId: number | null; limit: number; layout: string; text: string; imageUrl: string; secondImageUrl?: string; ctaLabel: string; ctaLink: string; items: { icon: string; title: string; text: string }[] }

const SECTION_TYPES: Record<string, { label: string; hint: string }> = {
  hero: { label: "Hero", hint: "Headline beside a collage of up to 3 hero photos" },
  usp: { label: "Trust badges", hint: "Delivery, COD, exchange…" },
  details: { label: "Close-up tiles", hint: "Words beside up to 4 close-up photos" },
  categories: { label: "Shop by category", hint: "Category tiles" },
  products: { label: "Product row", hint: "New, featured, best sellers, sale or a category" },
  promo: { label: "Promo banners", hint: "Uses the promo banners" },
  story: { label: "Brand story", hint: "Image + text block" },
  reviews: { label: "Customer reviews", hint: "Approved 4★+ reviews" },
  newsletter: { label: "Newsletter signup", hint: "Email capture" },
};
const ICONS = ["truck", "banknote", "refresh", "sparkles", "shield", "gift", "clock", "support", "badge"];

export function HomepageBuilder() {
  const toast = useToast();
  const qc = useQueryClient();
  const { categories } = useStore();
  const { data } = useQuery({ queryKey: ["admin", "settings", "homepage"], queryFn: () => get<{ value: { sections: Section[] } }>("/api/admin/settings/homepage") });
  const [sections, setSections] = useState<Section[]>([]);
  const [initial, setInitial] = useState("[]");
  const [open, setOpen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!data) return;
    // A section type that no longer exists (the old scrolling text) is dropped the next time the page is published.
    const known = data.value.sections.filter((s) => SECTION_TYPES[s.type]);
    setSections(known);
    setInitial(JSON.stringify(known));
  }, [data]);
  if (!data) return <PageLoader />;

  const upd = (id: string, patch: Partial<Section>) => setSections((s) => s.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const move = (i: number, dir: number) => setSections((s) => { const n = [...s]; if (!n[i + dir]) return s; [n[i], n[i + dir]] = [n[i + dir], n[i]]; return n; });
  const add = (type: string) => {
    const id = Math.random().toString(36).slice(2, 10);
    setSections((s) => [...s, { id, type, enabled: true, eyebrow: "", title: SECTION_TYPES[type].label, subtitle: "", source: "new", categoryId: null, limit: 8, layout: "carousel", text: "", imageUrl: "", ctaLabel: "", ctaLink: "", items: type === "usp" ? [{ icon: "truck", title: "Fast delivery", text: "" }] : [] }]);
    setOpen(id);
  };
  const save = async () => {
    setSaving(true);
    try {
      await put("/api/admin/settings/homepage", { sections });
      setInitial(JSON.stringify(sections));
      qc.invalidateQueries({ queryKey: ["home"] });
      toast.success("Homepage updated — changes are live");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminPage title="Homepage" description="Choose which sections appear on your homepage, in what order, and what they say."
      actions={<><a href="/" target="_blank" rel="noreferrer" className="btn btn-outline btn-sm rounded-xl!"><Eye className="size-4" /> View homepage</a><button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={saving}>{saving ? <Spinner className="size-4" /> : "Publish"}</button></>}>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_300px]">
        <ol className="space-y-3">
          {sections.map((s, i) => (
            <li key={s.id} className={cn("rounded-2xl border border-stone-200 bg-white", !s.enabled && "opacity-60")}>
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="grid size-8 place-items-center rounded-lg bg-blush text-xs font-semibold text-brand">{i + 1}</span>
                <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === s.id ? null : s.id)}>
                  <p className="font-medium">{SECTION_TYPES[s.type]?.label ?? s.type}</p>
                  <p className="truncate text-xs text-stone-500">{s.title || SECTION_TYPES[s.type]?.hint}</p>
                </button>
                <button onClick={() => upd(s.id, { enabled: !s.enabled })} className="rounded-lg p-2 text-stone-400 hover:bg-stone-100" title={s.enabled ? "Hide" : "Show"}>{s.enabled ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</button>
                <button onClick={() => move(i, -1)} className="rounded-lg p-2 text-stone-400 hover:bg-stone-100" aria-label="Move up"><ArrowUp className="size-4" /></button>
                <button onClick={() => move(i, 1)} className="rounded-lg p-2 text-stone-400 hover:bg-stone-100" aria-label="Move down"><ArrowDown className="size-4" /></button>
                <button onClick={() => setSections((x) => x.filter((y) => y.id !== s.id))} className="rounded-lg p-2 text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove"><Trash2 className="size-4" /></button>
                <button onClick={() => setOpen(open === s.id ? null : s.id)} className="rounded-lg p-2 text-stone-400 hover:bg-stone-100" aria-label="Expand"><ChevronDown className={cn("size-4 transition", open === s.id && "rotate-180")} /></button>
              </div>
              {open === s.id && (
                <div className="grid gap-4 border-t border-stone-100 p-4 sm:grid-cols-2">
                  {!["hero", "promo", "usp"].includes(s.type) && <>
                    <Field label="Small heading"><Input value={s.eyebrow} onChange={(e) => upd(s.id, { eyebrow: e.target.value })} /></Field>
                    <Field label="Title"><Input value={s.title} onChange={(e) => upd(s.id, { title: e.target.value })} /></Field>
                  </>}
                  {["categories", "products"].includes(s.type) && <Field label="Subtitle" className="sm:col-span-2"><Input value={s.subtitle} onChange={(e) => upd(s.id, { subtitle: e.target.value })} /></Field>}
                  {s.type === "products" && <>
                    <Field label="Show">
                      <Select value={s.source} onChange={(e) => upd(s.id, { source: e.target.value })}>
                        <option value="new">Newest products</option><option value="featured">Featured products</option><option value="bestsellers">Best sellers</option><option value="sale">On sale</option><option value="category">From a category</option>
                      </Select>
                    </Field>
                    {s.source === "category" && <Field label="Category"><Select value={s.categoryId ?? ""} onChange={(e) => upd(s.id, { categoryId: e.target.value ? Number(e.target.value) : null })}><option value="">Choose…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>}
                    <Field label="How many"><Input type="number" min={1} max={24} value={s.limit} onChange={(e) => upd(s.id, { limit: Number(e.target.value) })} /></Field>
                    <Field label="Layout"><Select value={s.layout} onChange={(e) => upd(s.id, { layout: e.target.value })}><option value="carousel">Scrolling row</option><option value="grid">Grid</option></Select></Field>
                  </>}
                  {["products", "story", "details"].includes(s.type) && <>
                    <Field label="Link text"><Input value={s.ctaLabel} onChange={(e) => upd(s.id, { ctaLabel: e.target.value })} /></Field>
                    <Field label="Link URL"><Input value={s.ctaLink} onChange={(e) => upd(s.id, { ctaLink: e.target.value })} /></Field>
                  </>}
                  {["story", "newsletter", "details"].includes(s.type) && <Field label="Text" className="sm:col-span-2"><Textarea rows={s.type === "story" ? 5 : 2} value={s.text} onChange={(e) => upd(s.id, { text: e.target.value })} /></Field>}
                  {s.type === "story" && <>
                    <ImageField label="Image" value={s.imageUrl} onChange={(imageUrl) => upd(s.id, { imageUrl })} folder="content" aspect="aspect-[4/5] max-w-56" />
                    <ImageField label="Small second image (optional)" value={s.secondImageUrl ?? ""} onChange={(secondImageUrl) => upd(s.id, { secondImageUrl })} folder="content" aspect="aspect-[4/5] max-w-40" hint="Overlaps the corner of the main image" />
                  </>}
                  {s.type === "newsletter" && <ImageField label="Image (optional)" value={s.imageUrl} onChange={(imageUrl) => upd(s.id, { imageUrl })} folder="content" aspect="aspect-square max-w-48" hint="Shown beside the signup form" />}
                  {s.type === "usp" && (
                    <div className="space-y-2 sm:col-span-2">
                      {s.items.map((it, j) => (
                        <div key={j} className="flex gap-2">
                          <select className="input input-sm w-32" value={it.icon} onChange={(e) => upd(s.id, { items: s.items.map((x, k) => (k === j ? { ...x, icon: e.target.value } : x)) })}>{ICONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}</select>
                          <input className="input input-sm w-1/3" placeholder="Title" value={it.title} onChange={(e) => upd(s.id, { items: s.items.map((x, k) => (k === j ? { ...x, title: e.target.value } : x)) })} />
                          <input className="input input-sm flex-1" placeholder="Short text" value={it.text} onChange={(e) => upd(s.id, { items: s.items.map((x, k) => (k === j ? { ...x, text: e.target.value } : x)) })} />
                          <button onClick={() => upd(s.id, { items: s.items.filter((_, k) => k !== j) })} className="px-2 text-stone-400 hover:text-rose-600" aria-label="Remove"><X className="size-4" /></button>
                        </div>
                      ))}
                      {s.items.length < 6 && <button onClick={() => upd(s.id, { items: [...s.items, { icon: "sparkles", title: "", text: "" }] })} className="inline-flex items-center gap-1.5 text-sm text-brand"><Plus className="size-4" /> Add badge</button>}
                    </div>
                  )}
                  {s.type === "details" && <p className="text-sm text-stone-500 sm:col-span-2">Photos come from <a href="/admin/banners" className="text-brand underline">Banners</a>.</p>}
                  {["hero", "promo"].includes(s.type) && <p className="text-sm text-stone-500 sm:col-span-2">Content comes from <a href="/admin/banners" className="text-brand underline">Banners</a>.</p>}
                  {s.type === "reviews" && <p className="text-sm text-stone-500 sm:col-span-2">Shows the latest approved reviews with 4★ or more. Hidden automatically when there are none.</p>}
                </div>
              )}
            </li>
          ))}
        </ol>
        <Panel title="Add a section" className="h-fit xl:sticky xl:top-24">
          <div className="grid gap-2">
            {Object.entries(SECTION_TYPES).map(([type, t]) => (
              <button key={type} onClick={() => add(type)} className="flex items-start gap-3 rounded-xl border border-stone-200 p-3 text-left transition hover:border-brand hover:bg-blush/40">
                <Plus className="mt-0.5 size-4 text-brand" />
                <span><span className="block text-sm font-medium">{t.label}</span><span className="block text-xs text-stone-500">{t.hint}</span></span>
              </button>
            ))}
          </div>
        </Panel>
      </div>
      <SaveBar dirty={JSON.stringify(sections) !== initial} saving={saving} onSave={save} onReset={() => setSections(JSON.parse(initial))} label="Publish" />
    </AdminPage>
  );
}

// ───────────── reviews ─────────────

interface ReviewRow { id: number; name: string; email: string | null; rating: number; title: string | null; body: string; status: string; isVerifiedPurchase: boolean; adminReply: string | null; createdAt: string; product: { id: number; name: string; slug: string; image: string | null } }

export function ReviewsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);
  const [replying, setReplying] = useState<ReviewRow | null>(null);
  const [reply, setReply] = useState("");
  const { data } = useQuery({ queryKey: ["admin", "reviews", status, page], queryFn: () => get<Paged<ReviewRow> & { counts: { status: string; count: number }[] }>("/api/admin/reviews", { status, page }) });
  const count = (s: string) => data?.counts.find((c) => c.status === s)?.count ?? 0;
  const update = async (r: ReviewRow, newStatus: string, adminReply = r.adminReply) => {
    try {
      await put(`/api/admin/reviews/${r.id}`, { status: newStatus, adminReply });
      toast.success(newStatus === "approved" ? "Review published" : newStatus === "rejected" ? "Review hidden" : "Saved");
      qc.invalidateQueries({ queryKey: ["admin", "reviews"] });
      qc.invalidateQueries({ queryKey: ["admin", "badges"] });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <AdminPage title="Reviews" description="Approve reviews before they appear on product pages, and reply as the brand.">
      <Tabs className="mb-4" value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: "pending", label: "Pending", count: count("pending") }, { value: "approved", label: "Published", count: count("approved") }, { value: "rejected", label: "Hidden", count: count("rejected") }, { value: "all", label: "All" }]} />
      <div className="space-y-3">
        {data?.items.map((r) => (
          <div key={r.id} className="rounded-2xl border border-stone-200 bg-white p-5">
            <div className="flex flex-wrap items-start gap-4">
              <a href={`/product/${r.product.slug}`} target="_blank" rel="noreferrer" className="flex items-center gap-3"><Thumb src={r.product.image} /><span className="max-w-48 text-sm font-medium hover:text-brand">{r.product.name}</span></a>
              <div className="ml-auto flex items-center gap-2"><StatusPill status={r.status} /><span className="text-xs text-stone-500">{date(r.createdAt)}</span></div>
            </div>
            <div className="mt-4">
              <div className="flex items-center gap-2"><Stars value={r.rating} /><span className="text-sm font-medium">{r.title}</span></div>
              <p className="mt-2 whitespace-pre-line text-sm text-stone-700">{r.body}</p>
              <p className="mt-2 flex items-center gap-2 text-xs text-stone-500">{r.name}{r.email && ` · ${r.email}`}{r.isVerifiedPurchase && <span className="inline-flex items-center gap-1 text-emerald-700"><BadgeCheck className="size-3.5" /> Verified buyer</span>}</p>
              {r.adminReply && <p className="mt-3 rounded-xl bg-blush p-3 text-sm"><strong className="text-brand">Your reply:</strong> {r.adminReply}</p>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {r.status !== "approved" && <button className="btn btn-sm rounded-xl! bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => update(r, "approved")}><Check className="size-4" /> Publish</button>}
              {r.status !== "rejected" && <button className="btn btn-outline btn-sm rounded-xl!" onClick={() => update(r, "rejected")}><EyeOff className="size-4" /> Hide</button>}
              <button className="btn btn-outline btn-sm rounded-xl!" onClick={() => { setReplying(r); setReply(r.adminReply ?? ""); }}><Star className="size-4" /> {r.adminReply ? "Edit reply" : "Reply"}</button>
              <button className="btn btn-sm rounded-xl! text-rose-600 hover:bg-rose-50" onClick={async () => { if (await confirm({ title: "Delete this review?", danger: true, confirmLabel: "Delete" })) { await del(`/api/admin/reviews/${r.id}`); qc.invalidateQueries({ queryKey: ["admin", "reviews"] }); } }}><Trash2 className="size-4" /></button>
            </div>
          </div>
        ))}
        {data && data.items.length === 0 && <p className="rounded-2xl border border-dashed border-stone-200 p-10 text-center text-sm text-stone-500">No reviews here.</p>}
      </div>
      {data && data.totalPages > 1 && <div className="mt-4 flex justify-end gap-2"><button className="btn btn-outline btn-sm rounded-xl!" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button className="btn btn-outline btn-sm rounded-xl!" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button></div>}
      <Modal open={!!replying} onClose={() => setReplying(null)} title="Reply to review" footer={<button className="btn btn-primary btn-sm rounded-xl!" onClick={async () => { if (replying) { await update(replying, replying.status === "pending" ? "approved" : replying.status, reply); setReplying(null); } }}>Save reply</button>}>
        <Textarea rows={4} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Thank you for your kind words…" />
        {replying?.status === "pending" && <p className="mt-2 text-xs text-stone-500">Saving a reply also publishes the review.</p>}
      </Modal>
    </AdminPage>
  );
}
