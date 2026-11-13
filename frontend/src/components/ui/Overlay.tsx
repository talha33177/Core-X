import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";
import { cn } from "@/lib/utils";

let locks = 0;
function useBodyLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    locks++;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
    return () => {
      locks--;
      if (locks === 0) {
        document.body.style.overflow = "";
        document.body.style.paddingRight = "";
      }
    };
  }, [active]);
}

function useEscape(active: boolean, onClose: () => void) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && ref.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);
}

const sizes = { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-3xl", xl: "sm:max-w-5xl" };

export function Modal({
  open, onClose, title, children, footer, size = "md", className,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof sizes;
  className?: string;
}) {
  useBodyLock(open);
  useEscape(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 animate-[fade-in_.2s] bg-ink/50 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={cn("relative flex max-h-[92vh] w-full animate-[slide-up_.3s_cubic-bezier(.22,1,.36,1)] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:animate-[fade-up_.3s_cubic-bezier(.22,1,.36,1)] sm:rounded-card", sizes[size], className)}
      >
        {title !== undefined && (
          <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
            <h3 className="font-display text-xl">{title}</h3>
            <button onClick={onClose} className="icon-btn -mr-2" aria-label="Close">
              <X className="size-5" />
            </button>
          </header>
        )}
        <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-stone-50/60 px-5 py-4 sm:px-6">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({
  open, onClose, title, children, footer, side = "right", width = "max-w-md", floating = false,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  side?: "left" | "right";
  width?: string;
  /** Storefront style: a rounded sheet floating just inside the screen edge (flush on phones). */
  floating?: boolean;
}) {
  useBodyLock(open);
  useEscape(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80]">
      <div className={cn("absolute inset-0 animate-[fade-in_.25s] bg-ink/45", floating ? "backdrop-blur-sm" : "backdrop-blur-[2px]")} onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        className={cn(
          "absolute top-0 flex h-full w-[92%] flex-col bg-white shadow-2xl",
          width,
          floating && "overflow-hidden sm:top-2.5 sm:h-[calc(100%-1.25rem)] sm:rounded-[28px]",
          side === "right" ? "right-0 animate-[slide-in-right_.35s_cubic-bezier(.22,1,.36,1)]" : "left-0 animate-[slide-in-left_.35s_cubic-bezier(.22,1,.36,1)]",
          floating && (side === "right" ? "sm:right-2.5" : "sm:left-2.5"),
        )}
      >
        {title !== undefined && (
          <header className={cn("flex items-center justify-between border-b border-line px-5", floating ? "py-5 sm:px-6" : "py-4")}>
            <div className={cn("font-display", floating ? "text-2xl" : "text-xl")}>{title}</div>
            <button onClick={onClose} className="icon-btn -mr-2" aria-label="Close">
              <X className="size-5" />
            </button>
          </header>
        )}
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer && <footer className={cn("border-t border-line px-5 py-4", floating && "bg-canvas pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:px-6")}>{footer}</footer>}
      </aside>
    </div>,
    document.body,
  );
}

// ───────────── confirm dialog (no blocking browser popups) ─────────────

interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

const ConfirmContext = createContext<((o: ConfirmOptions) => Promise<boolean>) | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const close = (value: boolean) => {
    state?.resolve(value);
    setState(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={!!state}
        onClose={() => close(false)}
        size="sm"
        footer={
          <>
            <button className="btn btn-outline btn-sm" onClick={() => close(false)}>Cancel</button>
            <button className={cn("btn btn-sm", state?.danger ? "bg-rose-600 text-white hover:bg-rose-700" : "btn-primary")} onClick={() => close(true)} autoFocus>
              {state?.confirmLabel ?? "Confirm"}
            </button>
          </>
        }
      >
        <div className="flex gap-4">
          <div className={cn("grid size-11 shrink-0 place-items-center rounded-full", state?.danger ? "bg-rose-50 text-rose-600" : "bg-blush text-brand")}>
            <AlertTriangle className="size-5" />
          </div>
          <div>
            <h3 className="font-display text-lg">{state?.title}</h3>
            {state?.message && <div className="mt-1 text-sm leading-relaxed text-muted">{state.message}</div>}
          </div>
        </div>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm must be used inside ConfirmProvider");
  return ctx;
}
