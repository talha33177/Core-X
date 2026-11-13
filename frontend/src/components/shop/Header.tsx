import { useEffect, useRef, useState } from "react";
import { Link, NavLink as RouterNavLink, useLocation, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, Heart, Menu, Search, ShoppingBag, User, X } from "lucide-react";
import { Blossom, Logo, SocialLinks } from "@/components/icons";
import { Drawer } from "@/components/ui/Overlay";
import { Img, Spinner } from "@/components/ui/Misc";
import { useStore } from "@/context/StoreContext";
import { useCart } from "@/context/CartContext";
import { useWishlist } from "@/context/WishlistContext";
import { useAuth } from "@/context/AuthContext";
import { get } from "@/lib/api";
import { money } from "@/lib/format";
import { track } from "@/lib/analytics";
import type { NavLink, ProductCard } from "@/lib/types";
import { cn, isExternal } from "@/lib/utils";

function SmartLink({ to, className, children, onClick }: { to: string; className?: string; children: React.ReactNode; onClick?: () => void }) {
  return isExternal(to) ? (
    <a href={to} className={className} target="_blank" rel="noreferrer" onClick={onClick}>{children}</a>
  ) : (
    <Link to={to} className={className} onClick={onClick}>{children}</Link>
  );
}

export function AnnouncementBar() {
  const { theme } = useStore();
  const messages = theme.announcementMessages.filter(Boolean);
  if (!theme.announcementEnabled || messages.length === 0) return null;
  // Still text only: wide screens show every message, phones the first one.
  return (
    <div className="relative z-50 text-center text-xs font-medium sm:text-[13px]"
      style={{ background: theme.announcementBackground, color: theme.announcementTextColor }}>
      <div className="container-x flex h-8 items-center justify-center gap-5 tracking-[0.02em] sm:h-9">
        {messages.map((m, i) => (
          <span key={m} className={cn("flex min-w-0 items-center gap-5", i > 0 && "hidden lg:flex")}>
            {i > 0 && <Blossom className="size-2.5 shrink-0 opacity-70" />}
            <span className="truncate">{m}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function MegaMenu({ link, onNavigate }: { link: NavLink; onNavigate: () => void }) {
  const { categories } = useStore();
  const tops = categories.filter((c) => c.showInMenu && !c.parentId);
  const featured = tops.filter((c) => c.imageUrl).slice(0, 3);
  return (
    <div className="grid grid-cols-12 gap-10 p-8 xl:p-10">
      <div className="col-span-4 xl:col-span-3">
        <p className="eyebrow mb-5">Collections</p>
        <ul className="space-y-3">
          {tops.map((c) => (
            <li key={c.id}>
              <Link to={`/category/${c.slug}`} onClick={onNavigate} className="group/item flex items-center justify-between font-display text-2xl text-ink transition hover:text-brand">
                <span>{c.name}</span>
                <span className="text-xs font-sans text-muted">{c.productCount}</span>
              </Link>
              {categories.filter((s) => s.parentId === c.id && s.showInMenu).length > 0 && (
                <ul className="mt-2 space-y-1.5 pl-1">
                  {categories.filter((s) => s.parentId === c.id && s.showInMenu).map((s) => (
                    <li key={s.id}><Link to={`/category/${s.slug}`} onClick={onNavigate} className="text-sm text-muted hover:text-brand">{s.name}</Link></li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <Link to={link.url || "/shop"} onClick={onNavigate} className="mt-8 inline-flex items-center gap-2 text-sm font-medium text-brand">
          Shop everything <ArrowRight className="size-4" />
        </Link>
      </div>
      <div className="col-span-8 grid grid-cols-3 gap-5 xl:col-span-9">
        {featured.map((c) => (
          <Link key={c.id} to={`/category/${c.slug}`} onClick={onNavigate} className="group/tile relative block overflow-hidden rounded-card bg-blush">
            <Img src={c.imageUrl} alt={c.name} className="aspect-[4/3] w-full object-contain p-6 mix-blend-multiply transition duration-700 group-hover/tile:scale-105" />
            <span className="absolute inset-x-0 bottom-0 p-4 text-ink">
              <span className="font-display text-2xl">{c.name}</span>
            </span>
          </Link>
        ))}
        <div className="flex flex-col justify-center rounded-card bg-blush p-6">
          <Blossom className="size-6 text-brand" />
          <p className="mt-3 font-display text-2xl leading-tight">New season, new favourites.</p>
          <Link to="/shop?sort=newest" onClick={onNavigate} className="mt-4 text-sm font-medium text-brand">See new arrivals →</Link>
        </div>
      </div>
    </div>
  );
}

function SearchPanel({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { categories } = useStore();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 220);
    return () => clearTimeout(t);
  }, [q]);

  const { data, isFetching } = useQuery({
    queryKey: ["suggest", debounced],
    queryFn: ({ signal }) => get<{ products: ProductCard[]; categories: { name: string; slug: string }[] }>("/api/search/suggest", { q: debounced }, signal),
    enabled: debounced.length >= 2,
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    track.search(q.trim());
    navigate(`/shop?q=${encodeURIComponent(q.trim())}`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[85]">
      <div className="absolute inset-0 animate-[fade-in_.2s] bg-ink/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative animate-[fade-up_.35s_cubic-bezier(.22,1,.36,1)] bg-white shadow-2xl">
        <div className="container-x py-6 sm:py-10">
          <form onSubmit={submit} className="flex items-center gap-3 border-b-2 border-ink pb-3">
            <Search className="size-6 text-muted" />
            <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Panjabi, colours, fabrics…"
              className="flex-1 bg-transparent font-display text-2xl outline-none placeholder:text-stone-300 sm:text-4xl" aria-label="Search products" />
            {isFetching && <Spinner className="text-brand" />}
            <button type="button" onClick={onClose} className="icon-btn" aria-label="Close search"><X className="size-6" /></button>
          </form>

          <div className="mt-6 max-h-[60vh] overflow-y-auto">
            {debounced.length < 2 ? (
              <div>
                <p className="eyebrow mb-3">Popular</p>
                <div className="flex flex-wrap gap-2">
                  {categories.filter((c) => c.showInMenu).map((c) => (
                    <Link key={c.id} to={`/category/${c.slug}`} onClick={onClose} className="rounded-full border border-line px-4 py-2 text-sm hover:border-brand hover:text-brand">{c.name}</Link>
                  ))}
                  <Link to="/shop?onSale=true" onClick={onClose} className="rounded-full border border-line px-4 py-2 text-sm hover:border-brand hover:text-brand">On sale</Link>
                  <Link to="/shop?sort=newest" onClick={onClose} className="rounded-full border border-line px-4 py-2 text-sm hover:border-brand hover:text-brand">New arrivals</Link>
                </div>
              </div>
            ) : data && data.products.length === 0 && data.categories.length === 0 ? (
              <p className="py-8 text-center text-muted">No results for “{debounced}”. Try another word.</p>
            ) : (
              <div className="grid gap-8 md:grid-cols-[1fr_3fr]">
                {data && data.categories.length > 0 && (
                  <div>
                    <p className="eyebrow mb-3">Collections</p>
                    <ul className="space-y-2">
                      {data.categories.map((c) => (
                        <li key={c.slug}><Link to={`/category/${c.slug}`} onClick={onClose} className="font-display text-xl hover:text-brand">{c.name}</Link></li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className={cn(!data?.categories.length && "md:col-span-2")}>
                  <p className="eyebrow mb-3">Products</p>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                    {data?.products.map((p) => (
                      <Link key={p.id} to={`/product/${p.slug}`} onClick={onClose} className="group">
                        <Img src={p.image} alt={p.name} className="aspect-product w-full rounded-card object-cover" />
                        <p className="mt-2 line-clamp-1 text-sm group-hover:text-brand">{p.name}</p>
                        <p className="text-sm font-semibold text-brand">{money(p.finalPrice)}</p>
                      </Link>
                    ))}
                  </div>
                  <button onClick={submit} className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-brand">
                    See all results for “{q}” <ArrowRight className="size-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { navigation, categories, general } = useStore();
  const { user } = useAuth();
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <Drawer open={open} onClose={onClose} side="left" title={<Logo compact />} width="max-w-sm" floating>
      <nav className="px-5 py-4">
        <ul className="divide-y divide-line">
          {navigation.header.map((link) => {
            const kids = link.type === "categories" ? categories.filter((c) => c.showInMenu).map((c) => ({ label: c.name, url: `/category/${c.slug}` })) : link.children.map((c) => ({ label: c.label, url: c.url }));
            const hasKids = kids.length > 0;
            return (
              <li key={link.label}>
                <div className="flex items-center justify-between">
                  <SmartLink to={link.url || "/shop"} onClick={onClose} className={cn("flex-1 py-4 font-display text-2xl", link.highlight && "text-brand")}>{link.label}</SmartLink>
                  {hasKids && (
                    <button className="icon-btn" onClick={() => setExpanded(expanded === link.label ? null : link.label)} aria-label={`Expand ${link.label}`}>
                      <ChevronDown className={cn("size-5 transition", expanded === link.label && "rotate-180")} />
                    </button>
                  )}
                </div>
                {hasKids && expanded === link.label && (
                  <ul className="mb-4 space-y-3 pl-1">
                    {kids.map((k) => (
                      <li key={k.url}><SmartLink to={k.url} onClick={onClose} className="text-[15px] text-muted hover:text-brand">{k.label}</SmartLink></li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-6 grid grid-cols-2 gap-3 text-sm">
          <Link to={user ? "/account" : "/login"} onClick={onClose} className="btn btn-outline btn-sm"><User className="size-4" />{user ? "My account" : "Sign in"}</Link>
          <Link to="/track-order" onClick={onClose} className="btn btn-outline btn-sm">Track order</Link>
        </div>
        <div className="mt-8 rounded-card bg-blush p-5 text-sm">
          <p className="font-medium">Need help?</p>
          {general.phone && <p className="mt-1 text-muted">{general.phone}</p>}
          {general.email && <p className="text-muted">{general.email}</p>}
          <SocialLinks className="mt-4 text-ink" />
        </div>
      </nav>
    </Drawer>
  );
}

export function Header() {
  const { navigation } = useStore();
  const cart = useCart();
  const wishlist = useWishlist();
  const { user } = useAuth();
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [mega, setMega] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    setMega(null);
    setSearchOpen(false);
  }, [location.pathname, location.search]);

  const openMega = (label: string) => {
    window.clearTimeout(closeTimer.current);
    setMega(label);
  };
  const scheduleClose = () => {
    closeTimer.current = window.setTimeout(() => setMega(null), 160);
  };
  const activeMega = navigation.header.find((l) => l.label === mega && (l.type === "categories" || l.children.length > 0));
  const ease = "duration-500 ease-[cubic-bezier(.22,1,.36,1)]";

  return (
    <>
      {/* At the top the header sits flush on the page; once you scroll it lifts into a frosted pill. Its box stays 72px tall either way. */}
      <header className={cn("sticky top-0 z-40 transition-colors", ease, scrolled ? "bg-transparent" : location.pathname === "/" ? "bg-paper" : "bg-canvas")}>
        <div className={cn("mx-auto h-[var(--cx-header-h)] w-full transition-all", ease, scrolled ? "max-w-[1320px] px-2 py-1.5 sm:px-4" : "max-w-[1680px]")}>
        <div className={cn("grid h-full grid-cols-[1fr_auto_1fr] items-center gap-4 transition-all", ease, scrolled ? "glass rounded-full px-3 sm:px-5" : "px-4 sm:px-6 lg:px-8")}>
          <div className="flex items-center gap-1">
            <button className="icon-btn -ml-2 lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu className="size-5" /></button>
            <button className="icon-btn lg:hidden" onClick={() => setSearchOpen(true)} aria-label="Search"><Search className="size-5" /></button>
            <nav className="hidden items-center gap-1 lg:flex" onMouseLeave={scheduleClose}>
              {navigation.header.map((link) => {
                const dropdown = link.type === "categories" || link.children.length > 0;
                return (
                  <div key={link.label} onMouseEnter={() => (dropdown ? openMega(link.label) : setMega(null))}>
                    {isExternal(link.url) ? (
                      <a href={link.url} target="_blank" rel="noreferrer" className="nav-link px-3 py-2 text-[15px] font-medium transition hover:text-brand">{link.label}</a>
                    ) : (
                      <RouterNavLink
                        to={link.url || "/shop"}
                        className={({ isActive }) => cn(
                          "nav-link inline-flex items-center gap-1 px-3 py-2 text-[15px] font-medium transition hover:text-brand",
                          link.highlight && "text-brand",
                          isActive && link.url !== "/shop" && "text-brand",
                        )}
                      >
                        {link.label}
                        {dropdown && <ChevronDown className={cn("size-3.5 transition", mega === link.label && "rotate-180")} />}
                      </RouterNavLink>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>

          <Logo />

          <div className="flex items-center justify-end gap-0.5 sm:gap-1">
            <button className="icon-btn hidden lg:inline-flex" onClick={() => setSearchOpen(true)} aria-label="Search"><Search className="size-5" /></button>
            <Link to={user ? "/account" : "/login"} className="icon-btn hidden sm:inline-flex" aria-label={user ? "My account" : "Sign in"}><User className="size-5" /></Link>
            <Link to="/wishlist" className="icon-btn relative" aria-label="Wishlist">
              <Heart className="size-5" />
              {wishlist.ids.length > 0 && <span className="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-semibold leading-4 text-white">{wishlist.ids.length}</span>}
            </Link>
            <button onClick={cart.open} className="icon-btn relative -mr-2" aria-label="Open cart">
              <ShoppingBag className="size-5" />
              {cart.count > 0 && <span key={cart.count} className="absolute right-0.5 top-0.5 grid min-w-4 animate-[pop_.4s] place-items-center rounded-full bg-brand px-1 text-[10px] font-semibold leading-4 text-white">{cart.count}</span>}
            </button>
          </div>
        </div>
        </div>

        {/* The menu panel floats just under the header as its own rounded sheet */}
        {activeMega && (
          <div className="absolute inset-x-0 top-full hidden px-4 pt-1 lg:block" onMouseEnter={() => openMega(activeMega.label)} onMouseLeave={scheduleClose}>
            <div className={cn("mx-auto animate-[fade-up_.35s_cubic-bezier(.22,1,.36,1)] overflow-hidden rounded-[28px] bg-white shadow-lift ring-1 ring-ink/5", scrolled ? "max-w-[1288px]" : "max-w-[1616px]")}>
              {activeMega.type === "categories" ? (
                <MegaMenu link={activeMega} onNavigate={() => setMega(null)} />
              ) : (
                <div className="flex flex-wrap gap-x-10 gap-y-3 p-8">
                  {activeMega.children.map((c) => (
                    <SmartLink key={c.label} to={c.url} onClick={() => setMega(null)} className="font-display text-xl hover:text-brand">{c.label}</SmartLink>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </header>
      {searchOpen && <SearchPanel onClose={() => setSearchOpen(false)} />}
      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}
