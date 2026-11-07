export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

export function discountPercent(price: number, sale: number | null | undefined) {
  if (!sale || sale >= price || price <= 0) return 0;
  return Math.round(((price - sale) / price) * 100);
}

export function storage<T>(key: string, fallback: T) {
  return {
    read(): T {
      try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : fallback;
      } catch {
        return fallback;
      }
    },
    write(value: T) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* storage full or blocked — non-critical */
      }
    },
  };
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function whatsappLink(number: string, text?: string) {
  const digits = number.replace(/\D/g, "");
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function telLink(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export const ratioValue = (r: string) => (r === "1:1" ? "1 / 1" : r === "3:4" ? "3 / 4" : "4 / 5");

/**
 * Photos imported from the old site have a thin baked-in border and a large logo in the lower right, so they are
 * cropped on screen (the files stay untouched). "worn" is a tall on-body shot, "close" a fabric close-up.
 * Anything uploaded since then shows whole.
 */
export function photoCrop(url: string | null | undefined, kind: "worn" | "close") {
  if (!url?.includes("/uploads/legacy/")) return "group-hover:scale-[1.04]";
  return kind === "worn" ? "origin-[30%_6%] scale-[1.46] group-hover:scale-[1.5]" : "origin-[30%_30%] scale-[1.18] group-hover:scale-[1.22]";
}

export function isExternal(url: string) {
  return /^(https?:)?\/\//i.test(url) || url.startsWith("mailto:") || url.startsWith("tel:");
}

export function plural(n: number, one: string, many = one + "s") {
  return `${n} ${n === 1 ? one : many}`;
}
