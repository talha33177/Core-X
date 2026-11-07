import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Fades its content up into place the first time it scrolls into view. With `stagger`, children marked
 * `stagger-item` (and an `--i` index) arrive one after another. Shows instantly for reduced-motion visitors.
 */
export function Reveal({ children, className, stagger, style }: { children: ReactNode; className?: string; stagger?: boolean; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.06 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} style={style} className={cn(stagger ? "reveal-stagger" : "reveal", shown && "is-shown", className)}>
      {children}
    </div>
  );
}

/** Props for a staggered child: its class and position in the sequence. */
export const staggerItem = (i: number) => ({ className: "stagger-item", style: { "--i": Math.min(i, 10) } as CSSProperties });
