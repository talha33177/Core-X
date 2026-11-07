import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { Blossom } from "@/components/icons";
import { cn } from "@/lib/utils";

type Tone = "success" | "error" | "info" | "celebrate";
interface ToastOptions {
  /** Optional button inside the toast, e.g. "Open order". */
  action?: { label: string; onClick: () => void };
  duration?: number;
}
interface Toast extends ToastOptions {
  id: number;
  tone: Tone;
  message: string;
}

interface ToastApi {
  success: (message: string, opts?: ToastOptions) => void;
  error: (message: string, opts?: ToastOptions) => void;
  info: (message: string, opts?: ToastOptions) => void;
  /** Highlighted toast for happy moments, like a new order arriving in the admin. */
  celebrate: (message: string, opts?: ToastOptions) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (tone: Tone, message: string, opts?: ToastOptions) => {
      const id = ++seq;
      setToasts((t) => [...t.slice(-3), { id, tone, message, ...opts }]);
      setTimeout(() => dismiss(id), opts?.duration ?? (tone === "error" ? 6000 : opts?.action ? 9000 : 3500));
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (m, o) => push("success", m, o),
      error: (m, o) => push("error", m, o),
      info: (m, o) => push("info", m, o),
      celebrate: (m, o) => push("celebrate", m, o),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4 sm:bottom-6" aria-live="polite">
        {toasts.map((t) => {
          const Icon = t.tone === "success" ? CheckCircle2 : t.tone === "error" ? AlertCircle : t.tone === "celebrate" ? Blossom : Info;
          return (
            <div
              key={t.id}
              className={cn(
                "pointer-events-auto relative flex w-full max-w-md items-start gap-3 overflow-hidden rounded-2xl px-4 py-3 text-sm shadow-2xl ring-1 backdrop-blur",
                "animate-[fade-up_.35s_cubic-bezier(.22,1,.36,1)]",
                t.tone === "error" ? "bg-white/95 text-rose-700 ring-rose-200"
                  : t.tone === "celebrate" ? "bg-gradient-to-r from-brand to-brand-dark text-white ring-white/20"
                  : "bg-ink/95 text-white ring-white/10",
              )}
              role="status"
            >
              {t.tone === "celebrate" && <span aria-hidden className="pointer-events-none absolute -right-6 -top-8 size-24 rounded-full bg-white/10" />}
              <Icon className={cn("mt-0.5 size-4 shrink-0", t.tone === "success" && "text-sakura", t.tone === "celebrate" && "animate-[spin_4s_linear_infinite] text-sakura")} />
              <p className="flex-1 leading-relaxed">{t.message}</p>
              {t.action && (
                <button
                  onClick={() => { t.action!.onClick(); dismiss(t.id); }}
                  className={cn("shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition", t.tone === "error" ? "bg-rose-50 hover:bg-rose-100" : "bg-white/15 hover:bg-white/25")}
                >
                  {t.action.label}
                </button>
              )}
              <button onClick={() => dismiss(t.id)} className="opacity-60 hover:opacity-100" aria-label="Dismiss">
                <X className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
