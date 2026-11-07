import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, KeyRound, ShieldAlert } from "lucide-react";
import { errorMessage, get, put } from "@/lib/api";
import { useToast } from "@/context/ToastContext";
import { Input } from "@/components/ui/Form";
import { cn } from "@/lib/utils";

export interface SettingsMeta<T> {
  value: T;
  hasPassword?: boolean;
  /** Which secrets are saved on the server (their values are never sent back). */
  secrets?: Record<string, boolean>;
}

/** Loads one settings group, tracks edits and saves it back. */
export function useSettings<T>(group: string) {
  const toast = useToast();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin", "settings", group], queryFn: () => get<SettingsMeta<T>>(`/api/admin/settings/${group}`) });
  const [value, setValue] = useState<T | null>(null);
  const [initial, setInitial] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (data) { setValue(data.value); setInitial(JSON.stringify(data.value)); } }, [data]);
  const save = async () => {
    if (!value) return false;
    setSaving(true);
    try {
      await put(`/api/admin/settings/${group}`, value);
      setInitial(JSON.stringify(value));
      qc.invalidateQueries({ queryKey: ["store"] });
      qc.invalidateQueries({ queryKey: ["home"] });
      qc.invalidateQueries({ queryKey: ["admin", "settings", group] });
      qc.invalidateQueries({ queryKey: ["admin", "setup"] });
      toast.success("Settings saved");
      return true;
    } catch (err) {
      toast.error(errorMessage(err));
      return false;
    } finally {
      setSaving(false);
    }
  };
  const patch = (p: Partial<T>) => setValue((v) => (v ? { ...v, ...p } : v));
  return { value, patch, setValue, save, saving, dirty: !!value && JSON.stringify(value) !== initial, reset: () => setValue(JSON.parse(initial)), meta: data };
}

export function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-6 border-b border-stone-100 py-6 first:pt-0 last:border-0 last:pb-0 lg:grid-cols-[260px_1fr]">
      <div><h3 className="text-sm font-semibold">{title}</h3>{description && <div className="mt-1 text-xs leading-relaxed text-stone-500">{description}</div>}</div>
      {/* min-w-0 lets long single-line content (truncated rows) shrink instead of widening the column. */}
      <div className="min-w-0 space-y-4">{children}</div>
    </div>
  );
}

/** Password-style input for API keys: shows that a value is saved without ever showing it. */
export function SecretInput({ value, onChange, saved, placeholder }: { value: string; onChange: (v: string) => void; saved?: boolean; placeholder?: string }) {
  return (
    <div className="relative">
      <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
      <Input type="password" className={cn("pl-9", value && "font-mono")} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" spellCheck={false}
        placeholder={saved ? "Saved — type to replace" : placeholder} title={saved ? "Saved and encrypted. Leave blank to keep it." : undefined} />
    </div>
  );
}

export function ResultNote({ result }: { result: { ok: boolean; text: string } | null }) {
  if (!result) return null;
  return (
    <p className={cn("flex items-start gap-2 rounded-xl p-3 text-sm", result.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")}>
      {result.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <ShieldAlert className="mt-0.5 size-4 shrink-0" />}{result.text}
    </p>
  );
}

/** Numbered "where to find your keys" steps shown beside each integration. */
export function HowTo({ steps, link }: { steps: ReactNode[]; link?: { href: string; label: string } }) {
  return (
    <div className="rounded-xl bg-stone-50 p-3.5 text-xs leading-relaxed text-stone-600 ring-1 ring-stone-100">
      <p className="mb-1.5 font-semibold text-stone-700">Where to find these</p>
      <ol className="list-decimal space-y-1 pl-4">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      {link && <a href={link.href} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-medium text-brand hover:underline">{link.label} <ExternalLink className="size-3" /></a>}
    </div>
  );
}
