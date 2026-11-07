import type { Theme } from "./types";
import { ratioValue } from "./utils";

/** Google Fonts families offered in Admin → Appearance (CSS2 API specs). */
export const HEADING_FONTS: Record<string, string> = {
  "Instrument Serif": "Instrument+Serif:ital@0;1",
  "Playfair Display": "Playfair+Display:ital,wght@0,400..900;1,400..900",
  "Cormorant Garamond": "Cormorant+Garamond:ital,wght@0,300..700;1,300..700",
  "Bodoni Moda": "Bodoni+Moda:ital,opsz,wght@0,6..96,400..900;1,6..96,400..900",
  "DM Serif Display": "DM+Serif+Display:ital@0;1",
  Marcellus: "Marcellus",
  Cinzel: "Cinzel:wght@400..900",
  "Shippori Mincho": "Shippori+Mincho:wght@400;500;600;700;800",
  Prata: "Prata",
};

export const BODY_FONTS: Record<string, string> = {
  "Instrument Sans": "Instrument+Sans:ital,wght@0,400..700;1,400..700",
  Jost: "Jost:ital,wght@0,300..700;1,300..700",
  Inter: "Inter:ital,opsz,wght@0,14..32,300..700;1,14..32,300..700",
  Manrope: "Manrope:wght@300..800",
  "DM Sans": "DM+Sans:ital,opsz,wght@0,9..40,300..700;1,9..40,300..700",
  Outfit: "Outfit:wght@300..700",
  Poppins: "Poppins:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400",
  Montserrat: "Montserrat:ital,wght@0,300..700;1,300..700",
  Lato: "Lato:ital,wght@0,300;0,400;0,700;1,400",
};

const BANGLA = "Hind+Siliguri:wght@300;400;500;600;700";

function hex(c: string | undefined, fallback: string) {
  return c && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback;
}

/** Applies the admin-configured theme to CSS variables and swaps the Google Fonts stylesheet if needed. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement.style;
  root.setProperty("--cx-primary", hex(theme.primaryColor, "#d1173d"));
  root.setProperty("--cx-primary-dark", hex(theme.primaryDarkColor, "#8c0f2a"));
  root.setProperty("--cx-accent", hex(theme.accentColor, "#f6b6c6"));
  root.setProperty("--cx-blush", hex(theme.blushColor, "#fff5f7"));
  root.setProperty("--cx-ink", hex(theme.inkColor, "#1d1517"));
  root.setProperty("--cx-font-heading", `"${theme.headingFont}", "Hind Siliguri", Georgia, serif`);
  root.setProperty("--cx-font-body", `"${theme.bodyFont}", "Hind Siliguri", system-ui, -apple-system, "Segoe UI", sans-serif`);
  const radius = theme.radius === "sharp" ? ["2px", "2px"] : theme.radius === "round" ? ["22px", "999px"] : ["14px", "999px"];
  root.setProperty("--cx-radius", radius[0]);
  root.setProperty("--cx-btn-radius", radius[1]);
  root.setProperty("--cx-ratio", ratioValue(theme.productImageRatio));

  const families = [HEADING_FONTS[theme.headingFont], BODY_FONTS[theme.bodyFont], BANGLA].filter(Boolean);
  const href = `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f}`).join("&")}&display=swap`;
  let link = document.getElementById("cx-fonts") as HTMLLinkElement | null;
  if (!link) {
    link = Object.assign(document.createElement("link"), { id: "cx-fonts", rel: "stylesheet" });
    document.head.appendChild(link);
  }
  if (link.href !== href) link.href = href;

  const meta = document.querySelector('meta[name="theme-color"]') ?? Object.assign(document.createElement("meta"), { name: "theme-color" });
  meta.setAttribute("content", hex(theme.primaryColor, "#d1173d"));
  if (!meta.parentNode) document.head.appendChild(meta);
}

export function applyFavicon(url: string) {
  if (!url) return;
  for (const rel of ["icon", "apple-touch-icon"]) {
    let link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!link) {
      link = Object.assign(document.createElement("link"), { rel });
      document.head.appendChild(link);
    }
    link.href = url;
  }
}
