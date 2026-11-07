import { useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, ImagePlus, Images, Star, Trash2, UploadCloud, X } from "lucide-react";
import { api, errorMessage, get } from "@/lib/api";
import type { Paged } from "@/lib/types";
import { useToast } from "@/context/ToastContext";
import { Modal } from "@/components/ui/Overlay";
import { Spinner } from "@/components/ui/Misc";
import { cn } from "@/lib/utils";

export interface MediaFile {
  id: number;
  url: string;
  thumbUrl: string | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  alt: string | null;
  folder: string;
  createdAt: string;
}

export async function uploadFiles(files: File[], folder: string) {
  const form = new FormData();
  files.forEach((f) => form.append("files", f));
  form.append("folder", folder);
  return api<MediaFile[]>("/api/admin/media", { method: "POST", form });
}

export function useUpload(folder: string) {
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const run = async (files: File[]) => {
    if (!files.length) return [];
    setBusy(true);
    try {
      const saved = await uploadFiles(files, folder);
      qc.invalidateQueries({ queryKey: ["admin", "media"] });
      return saved;
    } catch (err) {
      toast.error(errorMessage(err));
      return [];
    } finally {
      setBusy(false);
    }
  };
  return { busy, upload: run };
}

export function DropZone({ onFiles, busy, multiple = true, children, className }: { onFiles: (files: File[]) => void; busy?: boolean; multiple?: boolean; children?: ReactNode; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/") || f.name.endsWith(".ico") || f.name.endsWith(".svg"))); }}
      onClick={() => input.current?.click()}
      className={cn("flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition", over ? "border-brand bg-blush" : "border-stone-200 hover:border-brand/50 hover:bg-stone-50", className)}
    >
      <input ref={input} type="file" accept="image/*,.ico,.svg" multiple={multiple} hidden onChange={(e) => { onFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      {busy ? <Spinner className="text-brand" /> : children ?? (
        <>
          <UploadCloud className="size-7 text-stone-400" />
          <p className="mt-2 text-sm font-medium text-ink">Drop images here or click to upload</p>
          <p className="text-xs text-stone-500">JPG, PNG, WebP, GIF, SVG · auto-optimised to WebP</p>
        </>
      )}
    </div>
  );
}

export function MediaPicker({ open, onClose, onSelect, multiple = false, folder = "general" }: { open: boolean; onClose: () => void; onSelect: (files: MediaFile[]) => void; multiple?: boolean; folder?: string }) {
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<MediaFile[]>([]);
  const { busy, upload } = useUpload(folder);
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "media", filter, page],
    queryFn: () => get<Paged<MediaFile>>("/api/admin/media", { folder: filter, page }),
    enabled: open,
  });
  const toggle = (m: MediaFile) => setPicked((p) => (p.some((x) => x.id === m.id) ? p.filter((x) => x.id !== m.id) : multiple ? [...p, m] : [m]));
  const done = (files = picked) => {
    if (!files.length) return;
    onSelect(files);
    setPicked([]);
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Media library" size="xl"
      footer={<>
        <span className="mr-auto self-center text-sm text-stone-500">{picked.length} selected</span>
        <button className="btn btn-outline btn-sm rounded-xl!" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary btn-sm rounded-xl!" disabled={!picked.length} onClick={() => done()}>Use {multiple ? "selected" : "image"}</button>
      </>}>
      <div className="mb-4 flex flex-wrap gap-2">
        {["all", "products", "banners", "categories", "branding", "content", "general"].map((f) => (
          <button key={f} onClick={() => { setFilter(f); setPage(1); }} className={cn("rounded-full px-3 py-1.5 text-xs font-medium capitalize", filter === f ? "bg-ink text-white" : "bg-stone-100 text-stone-600 hover:bg-stone-200")}>{f}</button>
        ))}
      </div>
      <DropZone busy={busy} onFiles={async (files) => { const saved = await upload(files); if (saved.length && !multiple) done([saved[0]]); else if (saved.length) setPicked((p) => [...p, ...saved]); }} className="mb-4 py-5" />
      {isLoading ? <div className="py-10 text-center"><Spinner className="text-brand" /></div> : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
          {data?.items.map((m) => {
            const isPicked = picked.some((x) => x.id === m.id);
            return (
              <button key={m.id} onClick={() => toggle(m)} onDoubleClick={() => done([m])} className={cn("group relative overflow-hidden rounded-xl bg-stone-100 ring-offset-2 transition", isPicked ? "ring-2 ring-brand" : "hover:ring-2 hover:ring-stone-300")}>
                <img src={m.thumbUrl ?? m.url} alt={m.alt ?? m.fileName} loading="lazy" className="aspect-square w-full object-cover" />
                {isPicked && <span className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-brand text-white"><Check className="size-3.5" /></span>}
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/50 px-2 py-1 text-left text-[10px] text-white opacity-0 transition group-hover:opacity-100">{m.fileName}</span>
              </button>
            );
          })}
        </div>
      )}
      {data && data.totalPages > 1 && (
        <div className="mt-4 flex justify-center gap-2">
          <button className="btn btn-outline btn-sm rounded-xl!" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button className="btn btn-outline btn-sm rounded-xl!" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </Modal>
  );
}

/** Single image (logo, banner, category art…). Stores the URL. */
export function ImageField({ label, value, onChange, folder = "general", aspect = "aspect-video", hint, contain }: { label?: string; value: string | null | undefined; onChange: (url: string) => void; folder?: string; aspect?: string; hint?: string; contain?: boolean }) {
  const [picker, setPicker] = useState(false);
  const { busy, upload } = useUpload(folder);
  return (
    <div>
      {label && <p className="label">{label}</p>}
      {value ? (
        <div className={cn("group relative overflow-hidden rounded-2xl border border-stone-200 bg-[repeating-conic-gradient(#f5f5f4_0_25%,#fff_0_50%)] bg-[length:16px_16px]", aspect)}>
          <img src={value} alt="" className={cn("absolute inset-0 size-full", contain ? "object-contain p-3" : "object-cover")} />
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-ink/50 opacity-0 transition group-hover:opacity-100">
            <button type="button" onClick={() => setPicker(true)} className="btn btn-light btn-sm rounded-xl!"><Images className="size-4" /> Replace</button>
            <button type="button" onClick={() => onChange("")} className="btn btn-sm rounded-xl! bg-rose-600 text-white"><Trash2 className="size-4" /></button>
          </div>
        </div>
      ) : (
        <DropZone busy={busy} multiple={false} className={aspect} onFiles={async (files) => { const [m] = await upload(files.slice(0, 1)); if (m) onChange(m.url); }}>
          <ImagePlus className="size-7 text-stone-400" />
          <p className="mt-2 text-sm font-medium">Upload image</p>
          <button type="button" onClick={(e) => { e.stopPropagation(); setPicker(true); }} className="mt-1 text-xs text-brand hover:underline">or choose from library</button>
        </DropZone>
      )}
      {hint && <p className="mt-1.5 text-xs text-stone-500">{hint}</p>}
      <MediaPicker open={picker} onClose={() => setPicker(false)} folder={folder} onSelect={([m]) => onChange(m.url)} />
    </div>
  );
}

export interface GalleryImage {
  id?: number;
  url: string;
  thumbUrl: string | null;
  alt: string | null;
  colorId: number | null;
}

/** Product gallery: upload, reorder (drag or arrows), colour-tag and remove images. First image = cover. */
export function GalleryEditor({ images, onChange, colors }: { images: GalleryImage[]; onChange: (v: GalleryImage[]) => void; colors: { id: number; name: string; hex: string }[] }) {
  const [picker, setPicker] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const { busy, upload } = useUpload("products");
  const add = (files: MediaFile[]) => onChange([...images, ...files.map((m) => ({ url: m.url, thumbUrl: m.thumbUrl, alt: m.alt, colorId: null }))]);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    const next = [...images];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {images.map((img, i) => (
          <div key={img.id ?? img.url + i} draggable onDragStart={() => setDragIndex(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (dragIndex !== null) move(dragIndex, i); setDragIndex(null); }}
            className={cn("group relative overflow-hidden rounded-xl border border-stone-200 bg-stone-50", i === 0 && "ring-2 ring-brand ring-offset-2", dragIndex === i && "opacity-40")}>
            <img src={img.thumbUrl ?? img.url} alt="" className="aspect-[4/5] w-full cursor-grab object-cover" />
            {i === 0 && <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold text-white"><Star className="size-3" fill="currentColor" /> Cover</span>}
            <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition group-hover:opacity-100">
              <button type="button" onClick={() => move(i, i - 1)} className="grid size-7 place-items-center rounded-full bg-white/90 shadow" aria-label="Move left"><ArrowLeft className="size-3.5" /></button>
              <button type="button" onClick={() => move(i, i + 1)} className="grid size-7 place-items-center rounded-full bg-white/90 shadow" aria-label="Move right"><ArrowRight className="size-3.5" /></button>
              <button type="button" onClick={() => onChange(images.filter((_, j) => j !== i))} className="grid size-7 place-items-center rounded-full bg-rose-600 text-white shadow" aria-label="Remove"><X className="size-3.5" /></button>
            </div>
            {colors.length > 0 && (
              <select value={img.colorId ?? ""} onChange={(e) => onChange(images.map((x, j) => (j === i ? { ...x, colorId: e.target.value ? Number(e.target.value) : null } : x)))}
                className="absolute inset-x-2 bottom-2 rounded-lg border-0 bg-white/95 px-2 py-1 text-xs shadow" aria-label="Image colour">
                <option value="">All colours</option>
                {colors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
          </div>
        ))}
        <DropZone busy={busy} onFiles={async (files) => add(await upload(files))} className="aspect-[4/5] p-3">
          <ImagePlus className="size-6 text-stone-400" />
          <p className="mt-2 text-xs font-medium">Add images</p>
          <button type="button" onClick={(e) => { e.stopPropagation(); setPicker(true); }} className="mt-1 text-[11px] text-brand hover:underline">from library</button>
        </DropZone>
      </div>
      <p className="mt-2 text-xs text-stone-500">Drag to reorder — the first image is the cover. Tag images with a colour to switch the gallery when shoppers pick that colour.</p>
      <MediaPicker open={picker} onClose={() => setPicker(false)} multiple folder="products" onSelect={add} />
    </div>
  );
}
