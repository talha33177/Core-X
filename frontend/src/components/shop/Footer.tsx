import { Link, useLocation } from "react-router";
import { ArrowRight, Clock, Mail, MapPin, Phone } from "lucide-react";
import { Blossom, Logo, SocialLinks } from "@/components/icons";
import { WalletMark } from "@/components/shop/WalletPay";
import { useStore } from "@/context/StoreContext";
import { isExternal, telLink } from "@/lib/utils";

const PAY_BADGE: Record<string, string> = { cod: "Cash on Delivery", bkash: "bKash", nagad: "Nagad", rocket: "Rocket" };

function ContactRow({ icon: Icon, children }: { icon: typeof Phone; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.06] text-sakura ring-1 ring-white/10"><Icon className="size-3.5" /></span>
      <span className="min-w-0 pt-1.5">{children}</span>
    </li>
  );
}

export function Footer() {
  const { general, navigation, payments } = useStore();
  const year = new Date().getFullYear();
  const { pathname } = useLocation();
  return (
    <footer className={pathname === "/" ? "" : "mt-20"}>
      <div className="relative isolate overflow-hidden rounded-t-[28px] bg-ink text-white/80 lg:rounded-t-[44px]">
        {/* Warm glow rising from the corners and a blossom drifting off the edge */}
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(50%_60%_at_100%_0%,color-mix(in_oklab,var(--cx-primary)_26%,transparent),transparent_70%),radial-gradient(45%_55%_at_0%_100%,color-mix(in_oklab,var(--cx-accent)_14%,transparent),transparent_70%)]" />
        <Blossom center={false} className="pointer-events-none absolute -right-20 -top-16 -z-10 size-96 animate-[spin-slow_80s_linear_infinite] text-white/[0.035]" />

        {/* Brand band */}
        <div className="container-x grid gap-8 pb-12 pt-14 lg:grid-cols-12 lg:items-end lg:pt-20">
          <div className="lg:col-span-8">
            <Logo light />
            {general.footerAbout && (
              <p className="mt-7 max-w-3xl font-display text-[1.9rem] leading-[1.12] tracking-[-0.01em] text-white sm:text-[2.6rem]">
                {general.footerAbout}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-5 lg:col-span-4 lg:items-end">
            <Link to="/shop" className="btn btn-lg w-fit bg-white text-ink hover:bg-sakura">
              Shop the collection <ArrowRight className="size-4" />
            </Link>
            <SocialLinks className="text-white" />
          </div>
        </div>

        <div className="container-x"><div className="h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" /></div>

        {/* Links and contact */}
        <div className="container-x grid gap-12 py-12 lg:grid-cols-12 lg:py-14">
          <div className="grid grid-cols-2 gap-10 sm:grid-cols-3 lg:col-span-7">
            {navigation.footer.map((col) => (
              <div key={col.title}>
                <h4 className="mb-5 flex items-center gap-2 font-sans text-[11px] font-medium uppercase tracking-[0.22em] text-sakura">
                  <span className="size-1 rounded-full bg-sakura" />{col.title}
                </h4>
                <ul className="space-y-3 text-[15px]">
                  {col.links.map((l) =>
                    <li key={l.label + l.url}>
                      {isExternal(l.url) ? (
                        <a href={l.url} target="_blank" rel="noreferrer" className="link-underline text-white/70 transition-colors hover:text-white">{l.label}</a>
                      ) : (
                        <Link to={l.url} className="link-underline text-white/70 transition-colors hover:text-white">{l.label}</Link>
                      )}
                    </li>,
                  )}
                </ul>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 lg:pl-10">
            <div className="rounded-card border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm sm:p-7">
              <h4 className="mb-5 flex items-center gap-2 font-sans text-[11px] font-medium uppercase tracking-[0.22em] text-sakura">
                <span className="size-1 rounded-full bg-sakura" />Get in touch
              </h4>
              <ul className="grid gap-3.5 text-sm text-white/75 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {general.phone && <ContactRow icon={Phone}><a href={telLink(general.phone)} className="hover:text-white">{general.phone}</a></ContactRow>}
                {general.email && <ContactRow icon={Mail}><a href={`mailto:${general.email}`} className="break-all hover:text-white">{general.email}</a></ContactRow>}
                {general.address && <ContactRow icon={MapPin}>{general.address}</ContactRow>}
                {general.businessHours && <ContactRow icon={Clock}>{general.businessHours}</ContactRow>}
              </ul>
              {payments.length > 0 && (
                <div className="mt-6 border-t border-white/10 pt-5">
                  <p className="mb-3 text-[11px] uppercase tracking-[0.22em] text-white/45">We accept</p>
                  <div className="flex flex-wrap gap-2">
                    {payments.map((p) => (
                      <span key={p.key} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-3 text-xs text-white/80 transition hover:border-white/25 hover:bg-white/10">
                        <WalletMark method={p} size="sm" />{PAY_BADGE[p.key] ?? p.title}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Legal line */}
        <div className="container-x">
          <div className="flex flex-col items-center justify-between gap-3 border-t border-white/10 py-6 text-xs text-white/50 sm:flex-row">
            <p>{general.copyright.replace("{year}", String(year))}</p>
            {general.creditName && (
              <p>
                {general.creditText}{" "}
                {general.creditUrl ? <a href={general.creditUrl} target="_blank" rel="noreferrer" className="text-sakura hover:text-white">{general.creditName}</a> : <span className="text-sakura">{general.creditName}</span>}
              </p>
            )}
          </div>
        </div>

        {/* The logo set huge, fading into the bottom edge (the store name when no logo is uploaded) */}
        {general.logoLightUrl || general.logoUrl ? (
          <div aria-hidden className="pointer-events-none flex select-none justify-center overflow-hidden px-4 pt-2">
            <img src={general.logoLightUrl || general.logoUrl} alt="" loading="lazy"
              className="-mb-[6%] w-[min(1100px,88%)] opacity-40 [mask-image:linear-gradient(to_bottom,black_20%,transparent_95%)]" />
          </div>
        ) : <p aria-hidden className="pointer-events-none -mb-[0.22em] select-none overflow-hidden whitespace-nowrap text-center font-display text-[clamp(6rem,21vw,22rem)] leading-[0.8] tracking-[-0.04em] text-transparent bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--cx-accent)_55%,transparent),transparent_85%)] bg-clip-text">
          {general.storeName}
        </p>}
      </div>
    </footer>
  );
}
