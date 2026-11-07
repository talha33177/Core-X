import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Copy, ExternalLink, Plus, Trash2, X } from "lucide-react";
import { del, errorMessage, get, post, put } from "@/lib/api";
import { date, relative } from "@/lib/format";
import type { NavLink, FooterColumn, Paged } from "@/lib/types";
import { useToast } from "@/context/ToastContext";
import { useConfirm } from "@/components/ui/Overlay";
import { PageLoader, Spinner } from "@/components/ui/Misc";
import { Field, Input, Switch, Textarea } from "@/components/ui/Form";
import { AdminPage, DataTable, Panel, SaveBar, SearchBox } from "@/components/admin/kit";
import { DropZone, useUpload, type MediaFile } from "@/components/admin/media";
import { RichText } from "@/components/admin/RichText";
import { cn, slugify } from "@/lib/utils";

// ───────────── pages ─────────────

export function PagesList() {
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ["admin", "pages"], queryFn: () => get<{ id: number; title: string; slug: string; isPublished: boolean; updatedAt: string }[]>("/api/admin/pages") });
  return (
    <AdminPage title="Pages" description="About, shipping, returns, privacy and any other information pages."
      actions={<Link to="/admin/pages/new" className="btn btn-primary btn-sm rounded-xl!"><Plus className="size-4" /> New page</Link>}>
      <DataTable rows={data} rowKey={(p) => p.id} onRowClick={(p) => navigate(`/admin/pages/${p.id}`)}
        columns={[
          { key: "title", header: "Title", cell: (p) => <p className="font-medium">{p.title}</p> },
          { key: "url", header: "URL", cell: (p) => <span className="font-mono text-xs text-stone-500">/pages/{p.slug}</span> },
          { key: "status", header: "Status", cell: (p) => <span className={cn("chip", p.isPublished ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-500")}>{p.isPublished ? "Published" : "Hidden"}</span> },
          { key: "updated", header: "Updated", cell: (p) => <span className="text-xs text-stone-500">{relative(p.updatedAt)}</span> },
          { key: "view", header: "", className: "text-right", cell: (p) => <a href={`/pages/${p.slug}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-ink"><ExternalLink className="size-4" /></a> },
        ]} />
    </AdminPage>
  );
}

export function PageEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const empty = { title: "", slug: "", content: "", isPublished: true, seoTitle: "", seoDescription: "" };
  const [form, setForm] = useState(empty);
  const [initial, setInitial] = useState(JSON.stringify(empty));
  const [saving, setSaving] = useState(false);
  const { data } = useQuery({ queryKey: ["admin", "page", id], queryFn: () => get<typeof empty & { id: number }>(`/api/admin/pages/${id}`), enabled: !isNew });
  useEffect(() => {
    if (!data) return;
    const next = { title: data.title, slug: data.slug, content: data.content, isPublished: data.isPublished, seoTitle: data.seoTitle ?? "", seoDescription: data.seoDescription ?? "" };
    setForm(next);
    setInitial(JSON.stringify(next));
  }, [data]);
  if (!isNew && !data) return <PageLoader />;
  const save = async () => {
    setSaving(true);
    try {
      const res = isNew ? await post<{ id: number }>("/api/admin/pages", form) : await put<{ id: number }>(`/api/admin/pages/${id}`, form);
      toast.success("Page saved");
      setInitial(JSON.stringify(form));
      qc.invalidateQueries({ queryKey: ["admin", "pages"] });
      qc.invalidateQueries({ queryKey: ["page"] });
      if (isNew) navigate(`/admin/pages/${res.id}`, { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <AdminPage back="/admin/pages" title={isNew ? "New page" : form.title} description={form.slug && `/pages/${form.slug}`}
      actions={<>
        {!isNew && <button className="btn btn-sm rounded-xl! text-rose-600 hover:bg-rose-50" onClick={async () => { if (await confirm({ title: "Delete this page?", message: "Remember to remove links to it from your menus.", danger: true, confirmLabel: "Delete" })) { await del(`/api/admin/pages/${id}`); navigate("/admin/pages"); } }}><Trash2 className="size-4" /></button>}
        {!isNew && <a href={`/pages/${form.slug}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm rounded-xl!"><ExternalLink className="size-4" /> View</a>}
        <button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={saving}>{saving ? <Spinner className="size-4" /> : "Save page"}</button>
      </>}>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
        <Panel>
          <div className="space-y-4">
            <Field label="Title"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value, ...(isNew ? { slug: slugify(e.target.value) } : {}) })} /></Field>
            <Field label="Content"><RichText value={form.content} onChange={(content) => setForm({ ...form, content })} minHeight={380} /></Field>
          </div>
        </Panel>
        <div className="space-y-6">
          <Panel title="Settings">
            <div className="space-y-4">
              <Field label="URL handle" hint={`/pages/${form.slug}`}><Input value={form.slug} onChange={(e) => setForm({ ...form, slug: slugify(e.target.value) })} /></Field>
              <Switch checked={form.isPublished} onChange={(isPublished) => setForm({ ...form, isPublished })} label="Published" />
            </div>
          </Panel>
          <Panel title="SEO">
            <div className="space-y-4">
              <Field label="SEO title"><Input value={form.seoTitle} onChange={(e) => setForm({ ...form, seoTitle: e.target.value })} placeholder={form.title} /></Field>
              <Field label="Meta description"><Textarea rows={3} value={form.seoDescription} onChange={(e) => setForm({ ...form, seoDescription: e.target.value })} /></Field>
            </div>
          </Panel>
        </div>
      </div>
      <SaveBar dirty={JSON.stringify(form) !== initial} saving={saving} onSave={save} onReset={() => setForm(JSON.parse(initial))} />
    </AdminPage>
  );
}

// ───────────── navigation ─────────────

function LinkRow({ link, onChange, onRemove, onMove, allowCategories }: { link: NavLink; onChange: (l: NavLink) => void; onRemove: () => void; onMove: (d: number) => void; allowCategories?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white p-2">
      <input className="input input-sm w-40" value={link.label} onChange={(e) => onChange({ ...link, label: e.target.value })} placeholder="Label" />
      <input className="input input-sm min-w-40 flex-1" value={link.url} onChange={(e) => onChange({ ...link, url: e.target.value })} placeholder="/shop or https://…" />
      {allowCategories && (
        <select className="input input-sm w-auto" value={link.type} onChange={(e) => onChange({ ...link, type: e.target.value as NavLink["type"] })}>
          <option value="link">Link</option><option value="categories">Category mega-menu</option>
        </select>
      )}
      {allowCategories && <label className="flex items-center gap-1.5 px-1 text-xs"><input type="checkbox" className="accent-[var(--cx-primary)]" checked={link.highlight} onChange={(e) => onChange({ ...link, highlight: e.target.checked })} />Highlight</label>}
      <button onClick={() => onMove(-1)} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100" aria-label="Move up"><ArrowUp className="size-4" /></button>
      <button onClick={() => onMove(1)} className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100" aria-label="Move down"><ArrowDown className="size-4" /></button>
      <button onClick={onRemove} className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove"><X className="size-4" /></button>
    </div>
  );
}

const newLink = (): NavLink => ({ label: "", url: "", type: "link", highlight: false, children: [] });
function moveIn<T>(list: T[], i: number, d: number) {
  const n = [...list];
  if (!n[i + d]) return list;
  [n[i], n[i + d]] = [n[i + d], n[i]];
  return n;
}

export function NavigationEditor() {
  const toast = useToast();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin", "settings", "navigation"], queryFn: () => get<{ value: { header: NavLink[]; footer: FooterColumn[] } }>("/api/admin/settings/navigation") });
  const [nav, setNav] = useState<{ header: NavLink[]; footer: FooterColumn[] } | null>(null);
  const [initial, setInitial] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (data) { setNav(data.value); setInitial(JSON.stringify(data.value)); } }, [data]);
  if (!nav) return <PageLoader />;
  const save = async () => {
    setSaving(true);
    try {
      await put("/api/admin/settings/navigation", nav);
      setInitial(JSON.stringify(nav));
      qc.invalidateQueries({ queryKey: ["store"] });
      toast.success("Menus saved");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <AdminPage title="Menus" description="Links in the header and the footer columns."
      actions={<button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={saving}>{saving ? <Spinner className="size-4" /> : "Save menus"}</button>}>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Panel title="Header menu" description="“Category mega-menu” shows all menu categories with images.">
          <div className="space-y-2">
            {nav.header.map((l, i) => (
              <div key={i} className="space-y-2">
                <LinkRow allowCategories link={l} onChange={(v) => setNav({ ...nav, header: nav.header.map((x, j) => (j === i ? v : x)) })} onRemove={() => setNav({ ...nav, header: nav.header.filter((_, j) => j !== i) })} onMove={(d) => setNav({ ...nav, header: moveIn(nav.header, i, d) })} />
                {l.type === "link" && (
                  <div className="ml-8 space-y-2">
                    {l.children.map((c, k) => (
                      <LinkRow key={k} link={c} onChange={(v) => setNav({ ...nav, header: nav.header.map((x, j) => (j === i ? { ...x, children: x.children.map((y, m) => (m === k ? v : y)) } : x)) })}
                        onRemove={() => setNav({ ...nav, header: nav.header.map((x, j) => (j === i ? { ...x, children: x.children.filter((_, m) => m !== k) } : x)) })}
                        onMove={(d) => setNav({ ...nav, header: nav.header.map((x, j) => (j === i ? { ...x, children: moveIn(x.children, k, d) } : x)) })} />
                    ))}
                    <button onClick={() => setNav({ ...nav, header: nav.header.map((x, j) => (j === i ? { ...x, children: [...x.children, newLink()] } : x)) })} className="text-xs text-stone-500 hover:text-brand">+ Add dropdown link</button>
                  </div>
                )}
              </div>
            ))}
            <button onClick={() => setNav({ ...nav, header: [...nav.header, newLink()] })} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand"><Plus className="size-4" /> Add menu item</button>
          </div>
        </Panel>
        <Panel title="Footer columns">
          <div className="space-y-5">
            {nav.footer.map((col, i) => (
              <div key={i} className="rounded-2xl bg-stone-50 p-3">
                <div className="mb-2 flex gap-2">
                  <input className="input input-sm flex-1 font-semibold" value={col.title} onChange={(e) => setNav({ ...nav, footer: nav.footer.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} placeholder="Column title" />
                  <button onClick={() => setNav({ ...nav, footer: moveIn(nav.footer, i, -1) })} className="rounded-lg p-1.5 text-stone-400 hover:bg-white" aria-label="Move up"><ArrowUp className="size-4" /></button>
                  <button onClick={() => setNav({ ...nav, footer: moveIn(nav.footer, i, 1) })} className="rounded-lg p-1.5 text-stone-400 hover:bg-white" aria-label="Move down"><ArrowDown className="size-4" /></button>
                  <button onClick={() => setNav({ ...nav, footer: nav.footer.filter((_, j) => j !== i) })} className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove column"><Trash2 className="size-4" /></button>
                </div>
                <div className="space-y-2">
                  {col.links.map((l, k) => (
                    <LinkRow key={k} link={l} onChange={(v) => setNav({ ...nav, footer: nav.footer.map((x, j) => (j === i ? { ...x, links: x.links.map((y, m) => (m === k ? v : y)) } : x)) })}
                      onRemove={() => setNav({ ...nav, footer: nav.footer.map((x, j) => (j === i ? { ...x, links: x.links.filter((_, m) => m !== k) } : x)) })}
                      onMove={(d) => setNav({ ...nav, footer: nav.footer.map((x, j) => (j === i ? { ...x, links: moveIn(x.links, k, d) } : x)) })} />
                  ))}
                  <button onClick={() => setNav({ ...nav, footer: nav.footer.map((x, j) => (j === i ? { ...x, links: [...x.links, newLink()] } : x)) })} className="text-xs text-stone-500 hover:text-brand">+ Add link</button>
                </div>
              </div>
            ))}
            {nav.footer.length < 4 && <button onClick={() => setNav({ ...nav, footer: [...nav.footer, { title: "New column", links: [] }] })} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand"><Plus className="size-4" /> Add column</button>}
          </div>
        </Panel>
      </div>
      <SaveBar dirty={JSON.stringify(nav) !== initial} saving={saving} onSave={save} onReset={() => setNav(JSON.parse(initial))} />
    </AdminPage>
  );
}

// ───────────── media library ─────────────

export function MediaLibrary() {
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [folder, setFolder] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<MediaFile | null>(null);
  const [alt, setAlt] = useState("");
  const { busy, upload } = useUpload(folder === "all" ? "general" : folder);
  const { data } = useQuery({ queryKey: ["admin", "media", folder, q, page], queryFn: () => get<Paged<MediaFile>>("/api/admin/media", { folder, q, page }) });
  useEffect(() => setAlt(selected?.alt ?? ""), [selected]);
  const kb = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);
  return (
    <AdminPage title="Media library" description="Every image uploaded to your store, automatically optimised to WebP.">
      <DropZone busy={busy} onFiles={async (files) => { const saved = await upload(files); if (saved.length) toast.success(`${saved.length} image(s) uploaded`); }} className="mb-5 py-8" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {["all", "products", "banners", "categories", "branding", "content", "general"].map((f) => (
          <button key={f} onClick={() => { setFolder(f); setPage(1); }} className={cn("rounded-full px-3 py-1.5 text-xs font-medium capitalize", folder === f ? "bg-ink text-white" : "bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50")}>{f}</button>
        ))}
        <SearchBox className="ml-auto w-64" value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search file name…" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
        <div>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-6">
            {data?.items.map((m) => (
              <button key={m.id} onClick={() => setSelected(m)} className={cn("overflow-hidden rounded-xl border bg-white ring-offset-2 transition", selected?.id === m.id ? "border-brand ring-2 ring-brand" : "border-stone-200 hover:border-stone-300")}>
                <img src={m.thumbUrl ?? m.url} alt={m.alt ?? ""} loading="lazy" className="aspect-square w-full bg-[repeating-conic-gradient(#f5f5f4_0_25%,#fff_0_50%)] bg-[length:12px_12px] object-cover" />
              </button>
            ))}
          </div>
          {data && data.items.length === 0 && <p className="py-16 text-center text-sm text-stone-500">No images here yet.</p>}
          {data && data.totalPages > 1 && <div className="mt-4 flex justify-center gap-2"><button className="btn btn-outline btn-sm rounded-xl!" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button className="btn btn-outline btn-sm rounded-xl!" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button></div>}
        </div>
        <Panel title="Details" className="h-fit lg:sticky lg:top-24">
          {selected ? (
            <div className="space-y-4 text-sm">
              <img src={selected.url} alt="" className="w-full rounded-xl bg-stone-100 object-contain" />
              <div className="space-y-1 text-xs text-stone-500">
                <p className="break-all font-medium text-ink">{selected.fileName}</p>
                <p>{selected.width && `${selected.width} × ${selected.height}px · `}{kb(selected.sizeBytes)} · {selected.contentType}</p>
                <p>Uploaded {date(selected.createdAt)} · {selected.folder}</p>
              </div>
              <div className="flex gap-2">
                <input readOnly value={selected.url} className="input input-sm flex-1 font-mono text-xs" />
                <button className="btn btn-outline btn-sm rounded-xl! px-3" onClick={() => { navigator.clipboard?.writeText(location.origin + selected.url); toast.success("URL copied"); }} aria-label="Copy URL"><Copy className="size-4" /></button>
              </div>
              <Field label="Alt text" hint="Describes the image for accessibility and SEO"><Input value={alt} onChange={(e) => setAlt(e.target.value)} onBlur={async () => { if (alt !== (selected.alt ?? "")) { await put(`/api/admin/media/${selected.id}`, { alt }); qc.invalidateQueries({ queryKey: ["admin", "media"] }); toast.success("Alt text saved"); } }} /></Field>
              <button className="btn btn-sm w-full rounded-xl! text-rose-600 hover:bg-rose-50" onClick={async () => {
                if (!(await confirm({ title: "Delete this image?", message: "Images still used by products, banners or settings can't be deleted.", danger: true, confirmLabel: "Delete" }))) return;
                try { await del(`/api/admin/media/${selected.id}`); setSelected(null); qc.invalidateQueries({ queryKey: ["admin", "media"] }); toast.success("Image deleted"); } catch (err) { toast.error(errorMessage(err)); }
              }}><Trash2 className="size-4" /> Delete image</button>
            </div>
          ) : <p className="text-sm text-stone-500">Select an image to see its details.</p>}
        </Panel>
      </div>
    </AdminPage>
  );
}

