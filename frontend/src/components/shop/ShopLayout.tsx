import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { ArrowUp, Heart, Home, LayoutGrid, ShoppingBag, User } from "lucide-react";
import { AnnouncementBar, Header } from "./Header";
import { Footer } from "./Footer";
import { CartDrawer } from "./CartDrawer";
import { Petals } from "./Petals";
import { WhatsApp } from "@/components/icons";
import { useStore } from "@/context/StoreContext";
import { useCart } from "@/context/CartContext";
import { useWishlist } from "@/context/WishlistContext";
import { useAuth } from "@/context/AuthContext";
import { track } from "@/lib/analytics";
import { cn, whatsappLink } from "@/lib/utils";

function WhatsAppButton() {
  const { general, theme } = useStore();
  if (!theme.showWhatsAppButton || !general.whatsApp) return null;
  return (
    <a
      href={whatsappLink(general.whatsApp, `Hi ${general.storeName}! I have a question.`)}
      target="_blank"
      rel="noreferrer"
      aria-label="Chat on WhatsApp"
      className={cn("group fixed right-4 z-[60] flex items-center gap-2 sm:right-6", theme.showMobileTabBar ? "bottom-[84px] lg:bottom-6" : "bottom-5 sm:bottom-6")}
    >
      <span className="hidden rounded-full bg-white px-3 py-1.5 text-xs font-medium text-ink opacity-0 shadow-lg transition group-hover:opacity-100 sm:block">Chat with us</span>
      <span className="relative grid size-13 place-items-center rounded-full bg-[#25D366] text-white shadow-[0_10px_30px_-8px_rgba(37,211,102,.7)] transition group-hover:scale-110 sm:size-14">
        <span className="absolute inset-0 animate-ping rounded-full bg-[#25D366] opacity-20 [animation-duration:2.5s]" />
        <WhatsApp className="relative size-7" />
      </span>
    </a>
  );
}

/** Appears after scrolling down; the petal-pink ring fills as you read down the page. */
function BackToTop() {
  const { theme } = useStore();
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? window.scrollY / max : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const shown = progress > 0.12;
  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Back to top"
      className={cn(
        "group fixed left-4 z-[60] grid size-11 place-items-center rounded-full bg-white/90 text-ink shadow-[0_10px_30px_-10px_rgba(29,21,23,.35)] ring-1 ring-line backdrop-blur transition-all duration-500 hover:-translate-y-1 hover:bg-brand hover:text-white sm:left-6",
        theme.showMobileTabBar ? "bottom-[84px] lg:bottom-6" : "bottom-5 sm:bottom-6",
        shown ? "opacity-100" : "pointer-events-none translate-y-4 opacity-0",
      )}
    >
      <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="22" cy="22" r="20.5" fill="none" stroke="var(--cx-accent)" strokeWidth="1.5" strokeDasharray={`${progress * 128.8} 128.8`} strokeLinecap="round" />
      </svg>
      <ArrowUp className="relative size-4 transition-transform duration-300 group-hover:-translate-y-0.5" />
    </button>
  );
}

function MobileTabBar() {
  const { theme } = useStore();
  const cart = useCart();
  const wishlist = useWishlist();
  const { user } = useAuth();
  if (!theme.showMobileTabBar) return null;
  const item = "flex flex-1 flex-col items-center gap-1 pt-2 pb-1.5 text-[10px] font-medium uppercase tracking-wider";
  return (
    <nav className="fixed inset-x-0 bottom-0 z-[55] border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Quick navigation">
      <div className="flex">
        <NavLink to="/" end className={({ isActive }) => cn(item, isActive ? "text-brand" : "text-ink/60")}><Home className="size-5" />Home</NavLink>
        <NavLink to="/shop" className={({ isActive }) => cn(item, isActive ? "text-brand" : "text-ink/60")}><LayoutGrid className="size-5" />Shop</NavLink>
        <NavLink to="/wishlist" className={({ isActive }) => cn(item, "relative", isActive ? "text-brand" : "text-ink/60")}>
          <Heart className="size-5" />Saved
          {wishlist.ids.length > 0 && <span className="absolute right-[calc(50%-18px)] top-1 size-2 rounded-full bg-brand" />}
        </NavLink>
        <button onClick={cart.open} className={cn(item, "relative text-ink/60")}>
          <ShoppingBag className="size-5" />Bag
          {cart.count > 0 && <span className="absolute right-[calc(50%-20px)] top-0.5 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[9px] leading-4 text-white">{cart.count}</span>}
        </button>
        <Link to={user ? "/account" : "/login"} className={cn(item, "text-ink/60")}><User className="size-5" />{user ? "Account" : "Sign in"}</Link>
      </div>
    </nav>
  );
}

export function ShopLayout() {
  const { theme } = useStore();
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname]);
  useEffect(() => {
    track.pageView(location.pathname + location.search);
  }, [location.pathname, location.search]);

  const fixedPetals = theme.petalsScope === "page" || (theme.petalsScope === "home" && location.pathname === "/");
  return (
    <div className={cn("cx-shop flex min-h-screen flex-col", theme.showMobileTabBar && "pb-16 lg:pb-0")}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white">Skip to content</a>
      <AnnouncementBar />
      <Header />
      <main id="main" key={location.pathname} className="flex-1 animate-[page-in_.5s_cubic-bezier(.22,1,.36,1)]">
        <Outlet />
      </main>
      <Footer />
      <CartDrawer />
      <WhatsAppButton />
      <BackToTop />
      <MobileTabBar />
      {fixedPetals && <Petals key={location.pathname === "/" ? "home" : "page"} density={theme.petals} fixed />}
    </div>
  );
}
