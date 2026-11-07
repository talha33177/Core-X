import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** 0 = notched sakura petal, 1 = rounded petal, 2 = whole five-petal blossom */
type Shape = 0 | 1 | 2;

interface Petal {
  x: number;
  y: number;
  /** Depth 0.35 (far, small, soft) … 1 (near, large, crisp). */
  z: number;
  size: number;
  fall: number;
  sway: number;
  swaySpeed: number;
  rot: number;
  rotSpeed: number;
  flip: number;
  flipSpeed: number;
  alpha: number;
  sprite: HTMLCanvasElement;
  /** Push from the cursor, decays every frame. */
  ix: number;
  iy: number;
}

const COUNTS = { light: 24, medium: 44, heavy: 72 } as const;

function hexToRgb(hex: string) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  const n = parseInt(full.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
}
const mix = (a: readonly number[], b: readonly number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;

function petalPath(g: CanvasRenderingContext2D, shape: Shape, r: number) {
  g.beginPath();
  if (shape === 1) {
    g.moveTo(0, r);
    g.bezierCurveTo(-r * 1.05, r * 0.25, -r * 0.62, -r, 0, -r);
    g.bezierCurveTo(r * 0.62, -r, r * 1.05, r * 0.25, 0, r);
  } else {
    g.moveTo(0, r);
    g.bezierCurveTo(-r * 0.95, r * 0.3, -r * 0.72, -r * 0.82, -r * 0.16, -r);
    g.lineTo(0, -r * 0.74);
    g.lineTo(r * 0.16, -r);
    g.bezierCurveTo(r * 0.72, -r * 0.82, r * 0.95, r * 0.3, 0, r);
  }
  g.closePath();
}

/** Pre-renders one petal (gradient, vein and soft edge) so each frame is just cheap image draws. */
function makeSprite(color: string, shape: Shape, blur: number) {
  const r = 26;
  const s = r * 3;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d")!;
  g.translate(s / 2, s / 2);
  if (blur > 0 && "filter" in g) g.filter = `blur(${blur}px)`;
  const base = hexToRgb(color);
  const paint = (radius: number) => {
    const grad = g.createLinearGradient(0, radius, 0, -radius);
    grad.addColorStop(0, mix(base, [196, 40, 82], 0.16));
    grad.addColorStop(0.5, mix(base, [255, 255, 255], 0.08));
    grad.addColorStop(1, mix(base, [255, 255, 255], 0.62));
    g.fillStyle = grad;
    g.fill();
  };
  if (shape === 2) {
    for (let i = 0; i < 5; i++) {
      g.save();
      g.rotate((i * Math.PI * 2) / 5);
      g.translate(0, -r * 0.5);
      petalPath(g, 0, r * 0.52);
      paint(r * 0.52);
      g.restore();
    }
    g.beginPath();
    g.arc(0, 0, r * 0.16, 0, Math.PI * 2);
    g.fillStyle = "rgba(255,240,200,.95)";
    g.fill();
  } else {
    petalPath(g, shape, r);
    paint(r);
    // a faint centre vein
    g.beginPath();
    g.moveTo(0, r * 0.82);
    g.quadraticCurveTo(r * 0.06, 0, 0, -r * 0.6);
    g.strokeStyle = "rgba(255,255,255,.45)";
    g.lineWidth = 1.4;
    g.stroke();
  }
  return c;
}

/**
 * Falling sakura petals on a canvas: three depth layers, drifting wind with occasional gusts, petals that
 * flutter in 3D and swirl away from the cursor. Pauses when off-screen or the tab is hidden, and stays
 * off entirely for visitors who prefer reduced motion.
 */
export function Petals({ density, fixed = false, className }: { density: "off" | "light" | "medium" | "heavy"; fixed?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (density === "off") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue("--cx-accent").trim() || "#f6b6c6";
    const tones = [accent, accent, "#ffd3de", "#ffe7ee", "#ffc1d1"];
    const sprites = {
      near: tones.flatMap((t) => [makeSprite(t, 0, 0), makeSprite(t, 1, 0)]),
      far: tones.flatMap((t) => [makeSprite(t, 0, 1.6), makeSprite(t, 1, 1.6)]),
      blossom: [makeSprite(accent, 2, 0), makeSprite("#ffd9e3", 2, 0)],
    };

    let w = 0, h = 0, dpr = 1, raf = 0, visible = true, last = performance.now();
    const rand = (n: number) => Math.random() * n;
    const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
    };
    resize();

    const spawn = (initial: boolean, fromLeft = false, depth?: number): Petal => {
      const z = depth ?? 0.35 + Math.pow(Math.random(), 1.4) * 0.65;
      const blossom = Math.random() < 0.07 && z > 0.6;
      return {
        x: fromLeft ? -30 : rand(w + 80) - 40,
        y: initial ? rand(h) : fromLeft ? rand(h * 0.7) : -30 - rand(80),
        z,
        size: (blossom ? 26 : 13) * (0.55 + z * 0.75),
        fall: 0.45 + rand(0.55),
        sway: rand(Math.PI * 2),
        swaySpeed: 0.01 + rand(0.02),
        rot: rand(Math.PI * 2),
        rotSpeed: (rand(1) - 0.5) * (blossom ? 0.012 : 0.04),
        flip: rand(Math.PI * 2),
        flipSpeed: blossom ? 0.006 : 0.018 + rand(0.03),
        alpha: blossom ? 0.95 : 0.55 + z * 0.4,
        sprite: blossom ? pick(sprites.blossom) : z < 0.55 ? pick(sprites.far) : pick(sprites.near),
        ix: 0,
        iy: 0,
      };
    };

    const cores = navigator.hardwareConcurrency || 4;
    const count = Math.round(COUNTS[density] * (w < 640 ? 0.5 : w < 1024 ? 0.75 : 1) * (cores <= 2 ? 0.6 : 1));
    const petals = Array.from({ length: count }, () => spawn(true)).sort((a, b) => a.z - b.z);

    // Wind: a slow breathing drift, plus a gust every 9–18 seconds.
    let gust = 0, gustTarget = 0, gustEnd = 0, nextGust = last + 5000 + rand(5000);
    const mouse = { x: -9999, y: -9999, vx: 0, vy: 0, active: false };

    const onPointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      if (mouse.active) { mouse.vx = x - mouse.x; mouse.vy = y - mouse.y; }
      mouse.x = x;
      mouse.y = y;
      mouse.active = e.pointerType === "mouse" && x > -50 && y > -50 && x < w + 50 && y < h + 50;
    };
    const onLeave = () => (mouse.active = false);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) { last = now; return; }
      const dt = Math.min(3, (now - last) / 16.67);
      last = now;

      if (now > nextGust) { gustTarget = 1; gustEnd = now + 1600 + rand(1600); nextGust = now + 9000 + rand(9000); }
      if (gustTarget && now > gustEnd) gustTarget = 0;
      gust += (gustTarget - gust) * 0.025 * dt;
      const wind = 0.28 + Math.sin(now * 0.00022) * 0.32 + gust * 2.4;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const radius = 130;
      for (const p of petals) {
        p.sway += p.swaySpeed * dt;
        p.flip += p.flipSpeed * dt * (1 + gust * 0.8);
        p.rot += p.rotSpeed * dt * (1 + gust * 1.5);

        if (mouse.active) {
          const dx = p.x - mouse.x, dy = p.y - mouse.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < radius * radius) {
            const d = Math.sqrt(d2) || 1;
            const force = (1 - d / radius) * 0.9 * p.z;
            p.ix += (dx / d) * force + mouse.vx * 0.02 * p.z;
            p.iy += (dy / d) * force + mouse.vy * 0.02 * p.z;
            p.rotSpeed += (Math.random() - 0.5) * 0.002;
          }
        }
        p.ix *= Math.pow(0.95, dt);
        p.iy *= Math.pow(0.95, dt);

        p.x += (Math.sin(p.sway) * 0.75 + wind * 1.1) * p.z * dt + p.ix * dt;
        p.y += (p.fall + 0.35) * p.z * dt * (1 + gust * 0.25) + p.iy * dt;

        // Keep each petal's depth so the far-to-near draw order stays sorted.
        if (p.y > h + 40 || p.x > w + 60 || p.x < -80) Object.assign(p, spawn(false, wind > 1.4 && Math.random() < 0.5, p.z));

        const sx = 0.82 + 0.18 * Math.sin(p.flip * 0.6);
        const sy = 0.28 + Math.abs(Math.cos(p.flip)) * 0.72;
        const cos = Math.cos(p.rot), sin = Math.sin(p.rot);
        const k = (p.size * 3) / p.sprite.width;
        ctx.setTransform(dpr * cos * sx * k, dpr * sin * sx * k, -dpr * sin * sy * k, dpr * cos * sy * k, dpr * p.x, dpr * p.y);
        ctx.globalAlpha = p.alpha;
        ctx.drawImage(p.sprite, -p.sprite.width / 2, -p.sprite.height / 2);
      }
      mouse.vx *= 0.8;
      mouse.vy *= 0.8;
    };
    raf = requestAnimationFrame(frame);

    const io = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
    io.observe(canvas);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, [density]);

  if (density === "off") return null;
  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn("pointer-events-none h-full w-full", fixed ? "fixed inset-0 z-[35]" : "absolute inset-0 z-[5]", className)}
    />
  );
}
