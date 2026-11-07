import type { SVGProps } from "react";
import { Link } from "react-router";
import { useStore } from "@/context/StoreContext";
import { cn } from "@/lib/utils";

type P = SVGProps<SVGSVGElement>;

/**
 * Five-petal sakura blossom — the brand's signature mark. Large, faint decorative blossoms pass
 * `center={false}`: the white centre would otherwise show as a grey dot through the transparency.
 */
export function Blossom({ className, center = true, ...props }: P & { center?: boolean }) {
  return (
    <svg viewBox="-12 -12 24 24" fill="currentColor" aria-hidden className={className} {...props}>
      {[0, 72, 144, 216, 288].map((a) => (
        <path key={a} transform={`rotate(${a})`} d="M0 0C-5.6-2.2-6-8.4-1.9-10.2L0-8.6l1.9-1.6C6-8.4 5.6-2.2 0 0Z" />
      ))}
      {center && <circle r="1.7" fill="white" opacity=".75" />}
    </svg>
  );
}

const PETAL_D = "M0 0C-5.6-2.2-6-8.4-1.9-10.2L0-8.6l1.9-1.6C6-8.4 5.6-2.2 0 0Z";

function BranchBlossom({ x, y, s, r = 0, open = true }: { x: number; y: number; s: number; r?: number; open?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      {open ? (
        <>
          {[0, 72, 144, 216, 288].map((a, i) => (
            <path key={a} transform={`rotate(${a})`} d={PETAL_D} fill={i % 2 ? "url(#cx-petal-b)" : "url(#cx-petal-a)"} />
          ))}
          <circle r="2.3" fill="#fff6e8" />
          {[20, 92, 164, 236, 308].map((a) => (
            <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 4} cy={Math.sin((a * Math.PI) / 180) * 4} r=".75" style={{ fill: "var(--cx-primary)" }} opacity=".55" />
          ))}
        </>
      ) : (
        <>
          <ellipse rx="3.4" ry="5" fill="url(#cx-petal-a)" />
          <path d="M-3 3 L0 7 L3 3" fill="#6d4b45" opacity=".6" />
        </>
      )}
    </g>
  );
}

/** A flowering sakura branch, drawn for the homepage hero corner. */
export function SakuraBranch({ className, ...props }: P) {
  return (
    <svg viewBox="0 0 420 320" fill="none" aria-hidden className={className} {...props}>
      <defs>
        <radialGradient id="cx-petal-a" cx="50%" cy="80%" r="90%">
          <stop offset="0" style={{ stopColor: "#fff" }} />
          <stop offset=".55" style={{ stopColor: "var(--cx-accent)" }} />
          <stop offset="1" style={{ stopColor: "color-mix(in oklab, var(--cx-accent) 70%, var(--cx-primary))" }} />
        </radialGradient>
        <radialGradient id="cx-petal-b" cx="50%" cy="80%" r="90%">
          <stop offset="0" style={{ stopColor: "#fff" }} />
          <stop offset=".7" style={{ stopColor: "#ffdce5" }} />
          <stop offset="1" style={{ stopColor: "var(--cx-accent)" }} />
        </radialGradient>
      </defs>
      <g stroke="#5a3b3f" strokeLinecap="round" opacity=".78">
        <path d="M424 6C362 22 318 44 276 86S196 168 132 196 46 236 8 262" strokeWidth="6" />
        <path d="M316 58c-6 30 2 58 30 86" strokeWidth="3.4" />
        <path d="M246 112c-20 4-40 0-60-14" strokeWidth="3" />
        <path d="M206 150c-4 28 6 50 28 70" strokeWidth="2.6" />
        <path d="M120 200c-22-6-40-20-50-40" strokeWidth="2.4" />
        <path d="M362 30c10 18 30 28 52 30" strokeWidth="2.6" />
      </g>
      <BranchBlossom x={346} y={142} s={2.6} r={14} />
      <BranchBlossom x={300} y={62} s={2.1} r={-8} />
      <BranchBlossom x={256} y={96} s={2.9} r={30} />
      <BranchBlossom x={186} y={96} s={2.2} r={-24} />
      <BranchBlossom x={232} y={218} s={2.4} r={8} />
      <BranchBlossom x={196} y={160} s={1.8} r={44} />
      <BranchBlossom x={136} y={192} s={2.5} r={-12} />
      <BranchBlossom x={70} y={160} s={2} r={20} />
      <BranchBlossom x={414} y={60} s={1.9} r={-30} />
      <BranchBlossom x={30} y={250} s={1.7} r={10} />
      <BranchBlossom x={330} y={100} s={1.1} open={false} r={-20} />
      <BranchBlossom x={210} y={124} s={1} open={false} r={35} />
      <BranchBlossom x={96} y={214} s={1} open={false} r={-40} />
      <BranchBlossom x={380} y={34} s={1} open={false} r={60} />
    </svg>
  );
}

export function Petal({ className, ...props }: P) {
  return (
    <svg viewBox="-10 -12 20 24" fill="currentColor" aria-hidden className={className} {...props}>
      <path d="M0 11C-8 4-7-8-1.4-10.5L0-8.8l1.4-1.7C7-8 8 4 0 11Z" />
    </svg>
  );
}

export const Facebook = (p: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
    <path d="M14 8h3V4.5h-3c-2.8 0-4.5 1.8-4.5 4.6V11H7v3.5h2.5V22H13v-7.5h3l.5-3.5H13V9.3c0-.8.3-1.3 1-1.3Z" />
  </svg>
);
export const Instagram = (p: P) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden {...p}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);
export const WhatsApp = (p: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
    <path d="M12 2.2a9.8 9.8 0 0 0-8.5 14.7L2.2 21.8l5-1.3A9.8 9.8 0 1 0 12 2.2Zm0 17.8a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20Zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8 1c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 4.9 4.9 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6.5-.1 1.4-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.3Z" />
  </svg>
);
export const TikTok = (p: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
    <path d="M16.5 3c.4 2.4 1.9 3.9 4.3 4.1v3.3a7.6 7.6 0 0 1-4.2-1.3v6.1A5.8 5.8 0 1 1 10.8 9.4v3.4a2.5 2.5 0 1 0 2.3 2.5V3h3.4Z" />
  </svg>
);
export const YouTube = (p: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
    <path d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8ZM10 15V9l5.2 3L10 15Z" />
  </svg>
);
export const Messenger = (p: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
    <path d="M12 2C6.4 2 2 6.1 2 11.6c0 2.9 1.2 5.4 3.2 7.1V22l3-1.7c1.2.3 2.4.5 3.8.5 5.6 0 10-4.1 10-9.6S17.6 2 12 2Zm1 12.9-2.5-2.7-5 2.7 5.5-5.8 2.6 2.7 4.9-2.7-5.5 5.8Z" />
  </svg>
);

/** Store logo: the uploaded image, or an elegant wordmark until one is uploaded. */
export function Logo({ light = false, className, compact = false }: { light?: boolean; className?: string; compact?: boolean }) {
  const { general } = useStore();
  const src = light ? general.logoLightUrl || "" : general.logoUrl;
  return (
    <Link to="/" className={cn("group inline-flex items-center", className)} aria-label={`${general.storeName} — home`}>
      {src ? (
        <img src={src} alt={general.storeName} className={cn("w-auto object-contain", compact ? "h-8" : "h-9 sm:h-11")} />
      ) : (
        <span className="flex items-center gap-2.5">
          <span className={cn("grid place-items-center rounded-full transition-transform duration-500 group-hover:rotate-[72deg]", compact ? "size-8" : "size-9 sm:size-10", light ? "bg-white text-brand" : "bg-brand text-white")}>
            <Blossom className={compact ? "size-5" : "size-6"} />
          </span>
          <span className="flex flex-col leading-none">
            <span className={cn("font-display font-semibold tracking-[0.14em]", compact ? "text-lg" : "text-xl sm:text-2xl", light ? "text-white" : "text-ink")}>
              {general.storeName.toUpperCase()}
            </span>
            {general.tagline && !compact && (
              <span className={cn("mt-1 text-[9px] font-medium uppercase tracking-[0.42em]", light ? "text-sakura" : "text-brand")}>{general.tagline}</span>
            )}
          </span>
        </span>
      )}
    </Link>
  );
}

export function SocialLinks({ className, iconClass = "size-4" }: { className?: string; iconClass?: string }) {
  const { social, general } = useStore();
  const links = [
    { href: social.facebook, label: "Facebook", Icon: Facebook },
    { href: social.instagram, label: "Instagram", Icon: Instagram },
    { href: social.tikTok, label: "TikTok", Icon: TikTok },
    { href: social.youTube, label: "YouTube", Icon: YouTube },
    { href: social.messenger, label: "Messenger", Icon: Messenger },
    { href: general.whatsApp ? `https://wa.me/${general.whatsApp}` : "", label: "WhatsApp", Icon: WhatsApp },
  ].filter((l) => l.href);
  return (
    <div className={cn("flex items-center gap-2", className)}>
      {links.map(({ href, label, Icon }) => (
        <a key={label} href={href} target="_blank" rel="noreferrer" aria-label={label}
          className="grid size-9 place-items-center rounded-full border border-current/15 transition hover:-translate-y-0.5 hover:border-brand hover:bg-brand hover:text-white">
          <Icon className={iconClass} />
        </a>
      ))}
    </div>
  );
}
