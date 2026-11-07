import { Link, useLocation } from "react-router";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { Blossom, Logo, SocialLinks } from "@/components/icons";
import { WalletMark } from "@/components/shop/WalletPay";
import { useStore } from "@/context/StoreContext";
import { isExternal, telLink } from "@/lib/utils";

const PAY_BADGE: Record<string, string> = { cod: "Cash on Delivery", bkash: "bKash", nagad: "Nagad", rocket: "Rocket" };

export function Footer() {
  const { general, navigation, payments } = useStore();
  const year = new Date().getFullYear();
  const { pathname } = useLocation();
  return (
    <footer className={pathname === "/" ? "" : "mt-20"}>
      <div className="relative overflow-hidden bg-ink text-white/80">
        <Blossom center={false} className="pointer-events-none absolute -right-16 -top-10 size-72 text-white/[0.03]" />
        <div className="container-x relative grid gap-12 py-14 lg:grid-cols-12 lg:py-16">
          <div className="lg:col-span-4">
            <Logo light />
            {general.footerAbout && <p className="mt-6 max-w-sm text-sm leading-relaxed text-white/60">{general.footerAbout}</p>}
            <SocialLinks className="mt-6 text-white" />
          </div>

          <div className="grid grid-cols-2 gap-10 sm:grid-cols-3 lg:col-span-5">
            {navigation.footer.map((col) => (
              <div key={col.title}>
                <h4 className="mb-4 font-sans text-sm font-medium tracking-normal text-sakura">{col.title}</h4>
                <ul className="space-y-2.5 text-sm">
                  {col.links.map((l) =>
                    <li key={l.label + l.url}>
                      {isExternal(l.url) ? (
                        <a href={l.url} target="_blank" rel="noreferrer" className="link-underline text-white/70 hover:text-white">{l.label}</a>
                      ) : (
                        <Link to={l.url} className="link-underline text-white/70 hover:text-white">{l.label}</Link>
                      )}
                    </li>,
                  )}
                </ul>
              </div>
            ))}
          </div>

          <div className="lg:col-span-3">
            <h4 className="mb-4 font-sans text-sm font-medium tracking-normal text-sakura">Get in touch</h4>
            <ul className="space-y-3 text-sm text-white/70">
              {general.address && <li className="flex gap-3"><MapPin className="mt-0.5 size-4 shrink-0 text-sakura" />{general.address}</li>}
              {general.phone && <li className="flex gap-3"><Phone className="mt-0.5 size-4 shrink-0 text-sakura" /><a href={telLink(general.phone)} className="hover:text-white">{general.phone}</a></li>}
              {general.email && <li className="flex gap-3"><Mail className="mt-0.5 size-4 shrink-0 text-sakura" /><a href={`mailto:${general.email}`} className="break-all hover:text-white">{general.email}</a></li>}
              {general.businessHours && <li className="flex gap-3"><Clock className="mt-0.5 size-4 shrink-0 text-sakura" />{general.businessHours}</li>}
            </ul>
            {payments.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-[13px] text-white/50">We accept</p>
                <div className="flex flex-wrap gap-2">
                  {payments.map((p) => (
                    <span key={p.key} className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 py-1 pl-1 pr-2.5 text-xs text-white/80 transition hover:border-white/25 hover:bg-white/10">
                      <WalletMark method={p} size="sm" />{PAY_BADGE[p.key] ?? p.title}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="container-x flex flex-col items-center justify-between gap-3 py-6 text-xs text-white/50 sm:flex-row lg:px-24">
            <p>{general.copyright.replace("{year}", String(year))}</p>
            {general.creditName && (
              <p>
                {general.creditText}{" "}
                {general.creditUrl ? <a href={general.creditUrl} target="_blank" rel="noreferrer" className="text-sakura hover:text-white">{general.creditName}</a> : <span className="text-sakura">{general.creditName}</span>}
              </p>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
