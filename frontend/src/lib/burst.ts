const PETAL = '<svg viewBox="-10 -12 20 24" width="100%" height="100%" aria-hidden="true"><path fill="currentColor" d="M0 11C-8 4-7-8-1.4-10.5L0-8.8l1.4-1.7C7-8 8 4 0 11Z"/></svg>';

/**
 * A small, joyful burst of sakura petals from an element (or a point) — used on "Add to bag",
 * the wishlist heart and "Place order". Skipped for visitors who prefer reduced motion.
 */
export function burst(target: HTMLElement | { x: number; y: number }, count = 12) {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const rect = target instanceof HTMLElement ? target.getBoundingClientRect() : null;
  const x = rect ? rect.left + rect.width / 2 : (target as { x: number }).x;
  const y = rect ? rect.top + rect.height / 2 : (target as { y: number }).y;
  const css = getComputedStyle(document.documentElement);
  const colors = [css.getPropertyValue("--cx-accent").trim() || "#f6b6c6", css.getPropertyValue("--cx-primary").trim() || "#d1173d", "#ffd5df", "#ffffff"];

  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:0;height:0;pointer-events:none;z-index:9999`;
  for (let i = 0; i < count; i++) {
    const petal = document.createElement("span");
    const size = 7 + Math.random() * 8;
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.7;
    const dist = 38 + Math.random() * 46;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist - 12;
    const spin = (Math.random() - 0.5) * 540;
    petal.innerHTML = PETAL;
    petal.style.cssText = `position:absolute;left:${-size / 2}px;top:${-size / 2}px;width:${size}px;height:${size * 1.2}px;color:${colors[i % colors.length]};filter:drop-shadow(0 1px 1px rgba(140,15,42,.25))`;
    petal.animate(
      [
        { transform: "translate(0,0) scale(.3) rotate(0deg)", opacity: 1 },
        { transform: `translate(${dx}px,${dy}px) scale(1) rotate(${spin * 0.6}deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx * 1.2}px,${dy + 34}px) scale(.85) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration: 850 + Math.random() * 350, easing: "cubic-bezier(.2,.8,.3,1)", fill: "forwards" },
    );
    layer.appendChild(petal);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1400);
}
