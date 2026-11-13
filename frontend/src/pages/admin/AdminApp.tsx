import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from "react-router";
import {
  BarChart3, Bell, BellOff, Boxes, CreditCard, ExternalLink, FileText, Image as ImageIcon, Inbox, LayoutDashboard, LayoutTemplate, ListTree, LogOut, Mail, Menu,
  MessageSquareQuote, MessageSquareText, Navigation, Package, Palette, Ruler, ScrollText, Search, Settings, ShieldCheck, ShoppingBag, Tag, Truck, Users, UsersRound, Wallet, X,
  Shirt, Ticket, Megaphone,
} from "lucide-react";
import { errorMessage } from "@/lib/api";
import { money } from "@/lib/format";
import { chime } from "@/lib/chime";
import { useAuth } from "@/context/AuthContext";
import { useStore } from "@/context/StoreContext";
import { useToast } from "@/context/ToastContext";
import { Blossom } from "@/components/icons";
import { PageLoader, Spinner } from "@/components/ui/Misc";
import { Field, Input } from "@/components/ui/Form";
import { Avatar, useBadges } from "@/components/admin/kit";
import { CommandPalette, PALETTE_ACTIONS, type PaletteLink } from "@/components/admin/CommandPalette";
import { cn, storage } from "@/lib/utils";
import { Dashboard } from "./Dashboard";
import { OrderCreate, OrderDetail, OrdersList, Invoice, Invoices } from "./Orders";
import { PaymentsPage } from "./Payments";
import { ProductEditor, ProductsList } from "./Products";
import { AttributesPage, CategoriesPage, InventoryPage, SizeChartsPage } from "./Catalog";
import { CustomerDetail, CustomersPage } from "./Customers";
import { BannersPage, CouponsPage, HomepageBuilder, ReviewsPage } from "./Marketing";
import { MediaLibrary, NavigationEditor, PageEditor, PagesList } from "./ContentAdmin";
import { MessagesPage, SubscribersPage } from "./Inbox";
import { ReportsPage } from "./Reports";
import { ActivityLogPage, EmailLogPage, SettingsPage, ShippingPage, TeamPage } from "./Settings";
import { SmsLogPage } from "./Integrations";

type Role = "admin" | "manager" | "staff";
const ALL: Role[] = ["admin", "manager", "staff"];
const MGR: Role[] = ["admin", "manager"];
const ADM: Role[] = ["admin"];

type BadgeKey = "pendingOrders" | "paymentsToVerify" | "pendingReviews" | "unreadMessages";

const NAV: { title: string; items: { to: string; label: string; Icon: typeof LayoutDashboard; roles: Role[]; end?: boolean; badge?: BadgeKey }[] }[] = [
  { title: "", items: [{ to: "/admin", label: "Dashboard", Icon: LayoutDashboard, roles: ALL, end: true }] },
  { title: "Sales", items: [
    { to: "/admin/orders", label: "Orders", Icon: ShoppingBag, roles: ALL, badge: "pendingOrders" },
    { to: "/admin/payments", label: "Payments", Icon: Wallet, roles: ALL, badge: "paymentsToVerify" },
    { to: "/admin/customers", label: "Customers", Icon: Users, roles: MGR },
    { to: "/admin/reports", label: "Reports", Icon: BarChart3, roles: MGR },
  ] },
  { title: "Catalog", items: [
    { to: "/admin/products", label: "Products", Icon: Shirt, roles: ALL },
    { to: "/admin/inventory", label: "Inventory", Icon: Boxes, roles: ALL },
    { to: "/admin/categories", label: "Categories", Icon: ListTree, roles: ALL },
    { to: "/admin/attributes", label: "Colours & sizes", Icon: Palette, roles: ALL },
    { to: "/admin/size-charts", label: "Size charts", Icon: Ruler, roles: ALL },
  ] },
  { title: "Marketing", items: [
    { to: "/admin/coupons", label: "Coupons", Icon: Ticket, roles: MGR },
    { to: "/admin/banners", label: "Banners", Icon: Megaphone, roles: MGR },
    { to: "/admin/homepage", label: "Homepage", Icon: LayoutTemplate, roles: MGR },
    { to: "/admin/reviews", label: "Reviews", Icon: MessageSquareQuote, roles: ALL, badge: "pendingReviews" },
  ] },
  { title: "Content", items: [
    { to: "/admin/pages", label: "Pages", Icon: FileText, roles: MGR },
    { to: "/admin/navigation", label: "Menus", Icon: Navigation, roles: MGR },
    { to: "/admin/media", label: "Media", Icon: ImageIcon, roles: ALL },
  ] },
  { title: "Inbox", items: [
    { to: "/admin/messages", label: "Messages", Icon: Inbox, roles: ALL, badge: "unreadMessages" },
    { to: "/admin/subscribers", label: "Subscribers", Icon: Mail, roles: MGR },
  ] },
  { title: "Store", items: [
    { to: "/admin/shipping", label: "Delivery areas", Icon: Truck, roles: MGR },
    { to: "/admin/settings", label: "Settings", Icon: Settings, roles: ADM },
    { to: "/admin/team", label: "Team", Icon: UsersRound, roles: ADM },
    { to: "/admin/logs/email", label: "Email log", Icon: ScrollText, roles: ADM },
    { to: "/admin/logs/sms", label: "SMS log", Icon: MessageSquareText, roles: ADM },
    { to: "/admin/logs/activity", label: "Activity", Icon: ShieldCheck, roles: ADM },
  ] },
];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const { general } = useStore();
  const role = (user?.role ?? "staff") as Role;
  const { data: badges } = useBadges();
  return (
    <div className="flex h-full flex-col">
      <Link to="/admin" onClick={onNavigate} className="flex items-center gap-3 px-5 py-5">
        {general.logoUrl ? (
          <>
            {/* The logo already carries the store name, so only label the area. */}
            <img src={general.logoUrl} alt={general.storeName} className="h-8 w-auto" />
            <span className="border-l border-stone-200 pl-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-stone-400">Admin</span>
          </>
        ) : (
          <>
            <span className="grid size-9 place-items-center rounded-xl bg-brand text-white"><Blossom className="size-5" /></span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-ink">{general.storeName}</span>
              <span className="block text-[11px] text-stone-500">Store admin</span>
            </span>
          </>
        )}
      </Link>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-6">
        {NAV.map((group) => {
          const items = group.items.filter((i) => i.roles.includes(role));
          if (!items.length) return null;
          return (
            <div key={group.title || "main"}>
              {group.title && <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-stone-400">{group.title}</p>}
              <ul className="space-y-0.5">
                {items.map(({ to, label, Icon, end, badge }) => (
                  <li key={to}>
                    <NavLink to={to} end={end} onClick={onNavigate}
                      className={({ isActive }) => cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition", isActive ? "bg-blush font-medium text-brand" : "text-stone-600 hover:bg-stone-100 hover:text-ink")}>
                      <Icon className="size-[18px]" strokeWidth={1.8} />
                      <span className="flex-1">{label}</span>
                      {badge && badges && badges[badge] > 0 && <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white", badge === "paymentsToVerify" ? "bg-orange-500" : "bg-brand")}>{badges[badge]}</span>}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
    </div>
  );
}

const soundPref = storage("corex.admin.sound", true);

/** Chimes and shows a toast when a new website order (or wallet payment) arrives; counts unseen ones in the tab title. */
function useOrderAlerts(enabled: boolean) {
  const { data: badges } = useBadges(enabled);
  const toast = useToast();
  const navigate = useNavigate();
  const [sound, setSound] = useState(() => soundPref.read());
  const last = useRef<{ order: number; payments: number } | null>(null);
  const unseen = useRef(0);

  useEffect(() => {
    if (!badges || !enabled) return;
    const prev = last.current;
    last.current = { order: badges.latestOrder?.id ?? 0, payments: badges.paymentsToVerify };
    if (!prev) return; // first load: nothing is "new"
    const o = badges.latestOrder;
    if (o && o.id > prev.order && o.source !== "manual") {
      if (sound) chime();
      toast.celebrate(`New order #${o.orderNumber} · ${money(o.total)} from ${o.customerName}`, { action: { label: "Open", onClick: () => navigate(`/admin/orders/${o.id}`) } });
      if (document.hidden) {
        unseen.current++;
        document.title = `(${unseen.current}) ${document.title.replace(/^\(\d+\) /, "")}`;
      }
    } else if (badges.paymentsToVerify > prev.payments) {
      if (sound) chime();
      toast.info("A customer sent a bKash/Nagad payment to verify.", { action: { label: "Review", onClick: () => navigate("/admin/payments") } });
    }
  }, [badges, enabled, sound, toast, navigate]);

  useEffect(() => {
    const onVisible = () => {
      if (document.hidden || !unseen.current) return;
      unseen.current = 0;
      document.title = document.title.replace(/^\(\d+\) /, "");
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const toggleSound = () => {
    setSound((s) => {
      soundPref.write(!s);
      if (!s) chime();
      return !s;
    });
  };
  return { sound, toggleSound };
}

function AdminLayout() {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const [palette, setPalette] = useState(false);
  const { sound, toggleSound } = useOrderAlerts(!!user?.isTeam);
  useEffect(() => setMenu(false), [location.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
      else if (e.key === "/" && !typing) { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const role = (user?.role ?? "staff") as Role;
  const links = useMemo<PaletteLink[]>(() => [
    ...PALETTE_ACTIONS,
    ...NAV.flatMap((g) => g.items.filter((i) => i.roles.includes(role)).map((i) => ({ label: i.label, to: i.to, group: g.title || "Home", Icon: i.Icon }))),
    ...(role === "admin" ? [
      { label: "Payment methods (bKash, Nagad, cards…)", to: "/admin/settings/payments", group: "Settings", Icon: CreditCard, keywords: "bkash nagad rocket wallet send money sslcommerz card gateway online" },
      { label: "Courier (Steadfast, Pathao)", to: "/admin/settings/courier", group: "Settings", Icon: Package, keywords: "steadfast pathao courier delivery parcel tracking api" },
      { label: "SMS notifications", to: "/admin/settings/sms", group: "Settings", Icon: MessageSquareText, keywords: "sms text message bulksmsbd otp code" },
      { label: "Logo, colours & sakura petals", to: "/admin/settings/appearance", group: "Settings", Icon: Palette, keywords: "theme brand font petals announcement" },
      { label: "Email (SMTP) setup", to: "/admin/settings/email", group: "Settings", Icon: Mail, keywords: "gmail smtp mail" },
      { label: "Store details & contact", to: "/admin/settings/general", group: "Settings", Icon: Settings, keywords: "logo phone whatsapp address" },
    ] : []),
  ], [role]);

  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  if (!user.isTeam)
    return (
      <div className="grid min-h-screen place-items-center bg-stone-50 p-6 text-center">
        <div>
          <ShieldCheck className="mx-auto size-10 text-brand" />
          <h1 className="mt-4 text-2xl font-semibold">No admin access</h1>
          <p className="mt-2 text-sm text-stone-500">You're signed in as {user.email}, which is a customer account.</p>
          <div className="mt-6 flex justify-center gap-2">
            <Link to="/" className="btn btn-outline btn-sm">Go to store</Link>
            <button className="btn btn-primary btn-sm" onClick={async () => { await logout(); navigate("/admin/login"); }}>Switch account</button>
          </div>
        </div>
      </div>
    );

  return (
    <div className="cx-admin min-h-screen bg-[#faf8f7] font-sans lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-stone-200 bg-white lg:block"><Sidebar /></aside>
      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setMenu(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-[slide-in-left_.3s] bg-white shadow-2xl">
            <button className="absolute right-3 top-4 icon-btn" onClick={() => setMenu(false)} aria-label="Close menu"><X className="size-5" /></button>
            <Sidebar onNavigate={() => setMenu(false)} />
          </aside>
        </div>
      )}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-stone-200 bg-white/90 px-4 backdrop-blur sm:px-6 lg:px-8">
        <button className="icon-btn -ml-2 lg:hidden" onClick={() => setMenu(true)} aria-label="Open menu"><Menu className="size-5" /></button>
        <button onClick={() => setPalette(true)} className="group flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-stone-200 bg-stone-50/80 px-3 text-left text-sm text-stone-400 transition hover:border-stone-300 hover:bg-white sm:max-w-md">
          <Search className="size-4 shrink-0 text-stone-400 transition group-hover:text-brand" />
          <span className="truncate">Search orders, phone, TrxID, products…</span>
          <kbd className="ml-auto hidden shrink-0 rounded-md border border-stone-200 bg-white px-1.5 py-0.5 font-sans text-[10px] text-stone-500 sm:block">Ctrl K</kbd>
        </button>
        <div className="flex items-center gap-2">
          <button onClick={toggleSound} className="icon-btn text-stone-500" title={sound ? "New-order sound is on" : "New-order sound is off"} aria-label={sound ? "Turn off new-order sound" : "Turn on new-order sound"}>
            {sound ? <Bell className="size-[18px]" /> : <BellOff className="size-[18px]" />}
          </button>
          <a href="/" target="_blank" rel="noreferrer" className="btn btn-outline btn-sm hidden rounded-xl! md:inline-flex"><ExternalLink className="size-4" /> View store</a>
          <div className="flex items-center gap-2 rounded-xl border border-stone-200 py-1 pl-1 pr-2">
            <Avatar name={user.name} className="size-8" />
            <div className="hidden leading-tight sm:block">
              <p className="text-xs font-medium">{user.name}</p>
              <p className="text-[10px] capitalize text-stone-500">{user.role}</p>
            </div>
            <button onClick={async () => { await logout(); navigate("/admin/login"); }} className="ml-1 rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-ink" aria-label="Sign out" title="Sign out"><LogOut className="size-4" /></button>
          </div>
        </div>
      </header>
      <main className="p-4 sm:p-6 lg:p-8">
        <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
      </main>
      <CommandPalette open={palette} onClose={() => setPalette(false)} links={links} />
    </div>
  );
}

function AdminLogin() {
  const { user, login } = useAuth();
  const { general } = useStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { document.title = `Admin sign in · ${general.storeName}`; }, [general.storeName]);
  if (user?.isTeam) return <Navigate to={(location.state as { from?: string } | null)?.from ?? "/admin"} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const me = await login(form.email, form.password, true);
      if (!me.isTeam) setError("This account doesn't have admin access.");
      else navigate((location.state as { from?: string } | null)?.from ?? "/admin", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-seigaiha p-4">
      <Blossom center={false} className="absolute -left-20 -top-20 size-96 text-sakura/50" />
      <Blossom center={false} className="absolute -bottom-24 -right-16 size-[28rem] text-brand/10" />
      <form onSubmit={submit} className="relative w-full max-w-sm rounded-3xl border border-white bg-white/95 p-8 shadow-2xl backdrop-blur">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand text-white shadow-lg"><Blossom className="size-8" /></span>
        <h1 className="mt-5 text-center font-sans text-xl font-semibold">{general.storeName} admin</h1>
        <p className="mt-1 text-center text-sm text-stone-500">Sign in to manage your store</p>
        {error && <p className="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <div className="mt-6 space-y-4">
          <Field label="Username or email"><Input required autoComplete="username" autoCapitalize="none" spellCheck={false} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Password"><Input type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        </div>
        <button className="btn btn-primary mt-6 w-full rounded-xl!" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Sign in"}</button>
        <Link to="/" className="mt-5 block text-center text-xs text-stone-500 hover:text-brand">← Back to store</Link>
      </form>
    </div>
  );
}

function AdminNotFound() {
  return (
    <div className="py-24 text-center">
      <Tag className="mx-auto size-8 text-stone-300" />
      <p className="mt-3 text-stone-500">This admin page doesn't exist.</p>
      <Link to="/admin" className="btn btn-outline btn-sm mt-4">Back to dashboard</Link>
    </div>
  );
}

export default function AdminApp() {
  return (
    <Routes>
      <Route path="login" element={<AdminLogin />} />
      <Route path="orders/:id/invoice" element={<Invoice />} />
      <Route path="orders/invoices" element={<Invoices />} />
      <Route element={<AdminLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="orders" element={<OrdersList />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="orders/new" element={<OrderCreate />} />
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="products" element={<ProductsList />} />
        <Route path="products/new" element={<ProductEditor />} />
        <Route path="products/:id" element={<ProductEditor />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="attributes" element={<AttributesPage />} />
        <Route path="size-charts" element={<SizeChartsPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="customers/:id" element={<CustomerDetail />} />
        <Route path="coupons" element={<CouponsPage />} />
        <Route path="banners" element={<BannersPage />} />
        <Route path="homepage" element={<HomepageBuilder />} />
        <Route path="reviews" element={<ReviewsPage />} />
        <Route path="pages" element={<PagesList />} />
        <Route path="pages/new" element={<PageEditor />} />
        <Route path="pages/:id" element={<PageEditor />} />
        <Route path="navigation" element={<NavigationEditor />} />
        <Route path="media" element={<MediaLibrary />} />
        <Route path="messages" element={<MessagesPage />} />
        <Route path="subscribers" element={<SubscribersPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="shipping" element={<ShippingPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="settings/:tab" element={<SettingsPage />} />
        <Route path="team" element={<TeamPage />} />
        <Route path="logs/email" element={<EmailLogPage />} />
        <Route path="logs/sms" element={<SmsLogPage />} />
        <Route path="logs/activity" element={<ActivityLogPage />} />
        <Route path="*" element={<AdminNotFound />} />
      </Route>
    </Routes>
  );
}
