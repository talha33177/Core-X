import { useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Heart, LayoutDashboard, LogOut, MapPin, Package, Pencil, Plus, Settings, Shield, Trash2 } from "lucide-react";
import { del, errorMessage, get, post, put } from "@/lib/api";
import { date, money } from "@/lib/format";
import type { OrderView, Paged } from "@/lib/types";
import { useAuth } from "@/context/AuthContext";
import { useStore } from "@/context/StoreContext";
import { useToast } from "@/context/ToastContext";
import { useWishlist } from "@/context/WishlistContext";
import { Modal, useConfirm } from "@/components/ui/Overlay";
import { EmptyState, Img, PageLoader, Pagination, Spinner, StatusPill, useTitle } from "@/components/ui/Misc";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/Form";
import { OrderDetails } from "@/pages/shop/Orders";
import { cn, initials } from "@/lib/utils";

interface OrderRow { orderNumber: string; accessKey: string; status: string; paymentStatus: string; total: number; createdAt: string; itemCount: number; images: (string | null)[] }
interface Address { id: number; label: string | null; name: string; phone: string; line: string; area: string | null; city: string; zoneId: number | null; isDefault: boolean }

export function AccountLayout() {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;

  const links = [
    { to: "/account", label: "Overview", Icon: LayoutDashboard, end: true },
    { to: "/account/orders", label: "Orders", Icon: Package },
    { to: "/wishlist", label: "Wishlist", Icon: Heart },
    { to: "/account/addresses", label: "Addresses", Icon: MapPin },
    { to: "/account/profile", label: "Profile & security", Icon: Settings },
  ];
  return (
    <div className="container-x py-10 sm:py-14">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[260px_1fr] lg:gap-12">
        <aside>
          <div className="flex items-center gap-4 lg:flex-col lg:items-start">
            <span className="grid size-14 place-items-center rounded-full bg-brand font-display text-xl text-white">{initials(user.name)}</span>
            <div>
              <p className="font-display text-xl">{user.name}</p>
              <p className="text-sm text-muted">{user.email}</p>
            </div>
          </div>
          <nav className="no-scrollbar -mx-4 mt-6 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:px-0">
            {links.map(({ to, label, Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => cn("flex shrink-0 items-center gap-3 rounded-full px-4 py-2.5 text-sm transition lg:rounded-xl", isActive ? "bg-ink text-white" : "hover:bg-blush")}>
                <Icon className="size-4" /> {label}
              </NavLink>
            ))}
            {user.isTeam && <Link to="/admin" className="flex shrink-0 items-center gap-3 rounded-full px-4 py-2.5 text-sm text-brand hover:bg-blush lg:rounded-xl"><Shield className="size-4" /> Admin panel</Link>}
            <button onClick={async () => { await logout(); navigate("/"); }} className="flex shrink-0 items-center gap-3 rounded-full px-4 py-2.5 text-left text-sm text-muted hover:bg-blush lg:rounded-xl">
              <LogOut className="size-4" /> Sign out
            </button>
          </nav>
        </aside>
        <div className="min-w-0"><Outlet /></div>
      </div>
    </div>
  );
}

function OrderList({ orders }: { orders: OrderRow[] }) {
  return (
    <ul className="space-y-3">
      {orders.map((o) => (
        <li key={o.orderNumber}>
          <Link to={`/account/orders/${o.orderNumber}`} className="card flex items-center gap-4 p-4 transition hover:border-brand/40">
            <div className="flex -space-x-3">
              {o.images.slice(0, 3).map((src, i) => <Img key={i} src={src} alt="" className="size-14 rounded-lg border-2 border-white object-cover" />)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium">#{o.orderNumber}</p>
              <p className="text-sm text-muted">{date(o.createdAt)} · {o.itemCount} {o.itemCount === 1 ? "item" : "items"}</p>
            </div>
            <div className="hidden text-right sm:block">
              <p className="font-semibold">{money(o.total)}</p>
              <StatusPill status={o.status} className="mt-1" />
            </div>
            <ChevronRight className="size-5 text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function AccountOverview() {
  useTitle("My account");
  const { user } = useAuth();
  const wishlist = useWishlist();
  const { data: profile } = useQuery({ queryKey: ["account", "profile"], queryFn: () => get<{ orders: number; spent: number; createdAt: string }>("/api/account/profile") });
  const { data: orders } = useQuery({ queryKey: ["account", "orders", 1], queryFn: () => get<Paged<OrderRow>>("/api/account/orders", { page: 1 }) });
  return (
    <div className="space-y-10">
      <div>
        <h1 className="font-display text-4xl">Hello, {user?.name.split(" ")[0]} 🌸</h1>
        <p className="mt-2 text-muted">Here's what's happening with your account.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Orders", value: profile?.orders ?? "–" },
          { label: "Total spent", value: profile ? money(profile.spent) : "–" },
          { label: "Saved items", value: wishlist.ids.length },
        ].map((s) => (
          <div key={s.label} className="card bg-gradient-to-br from-white to-blush/60 p-6">
            <p className="text-xs uppercase tracking-[0.2em] text-muted">{s.label}</p>
            <p className="mt-2 font-display text-3xl">{s.value}</p>
          </div>
        ))}
      </div>
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl">Recent orders</h2>
          <Link to="/account/orders" className="text-sm text-brand hover:underline">View all</Link>
        </div>
        {orders && orders.items.length > 0 ? <OrderList orders={orders.items.slice(0, 3)} /> : <EmptyState className="card py-10" title="No orders yet" text="When you place an order, it will show up here." action={<Link to="/shop" className="btn btn-primary">Start shopping</Link>} />}
      </section>
    </div>
  );
}

export function AccountOrders() {
  useTitle("My orders");
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ["account", "orders", page], queryFn: () => get<Paged<OrderRow>>("/api/account/orders", { page }) });
  return (
    <div>
      <h1 className="mb-6 font-display text-3xl">Orders</h1>
      {isLoading ? <PageLoader /> : data && data.items.length > 0 ? (
        <>
          <OrderList orders={data.items} />
          <Pagination className="mt-8" page={data.page} totalPages={data.totalPages} onChange={setPage} />
        </>
      ) : (
        <EmptyState className="card" title="No orders yet" action={<Link to="/shop" className="btn btn-primary">Start shopping</Link>} />
      )}
    </div>
  );
}

export function AccountOrder() {
  const { number = "" } = useParams();
  useTitle(`Order ${number}`);
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["account", "order", number], queryFn: () => get<OrderView>(`/api/account/orders/${number}`) });
  if (isLoading) return <PageLoader />;
  if (error || !data) return <EmptyState title="Order not found" text={errorMessage(error)} />;

  const cancel = async () => {
    if (!(await confirm({ title: "Cancel this order?", message: "Items will be released and the order can't be restored online.", confirmLabel: "Cancel order", danger: true }))) return;
    setBusy(true);
    try {
      await post(`/api/account/orders/${number}/cancel`);
      toast.success("Your order was cancelled.");
      qc.invalidateQueries({ queryKey: ["account"] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <Link to="/account/orders" className="mb-4 inline-block text-sm text-muted hover:text-brand">← All orders</Link>
      <OrderDetails order={data} actions={data.canCancel && <button className="btn btn-outline w-full text-rose-600" onClick={cancel} disabled={busy}>{busy ? <Spinner className="size-4" /> : "Cancel order"}</button>} />
    </div>
  );
}

function AddressForm({ initial, onSaved, onCancel }: { initial?: Address; onSaved: () => void; onCancel: () => void }) {
  const { shippingZones } = useStore();
  const toast = useToast();
  const [form, setForm] = useState({
    label: initial?.label ?? "Home", name: initial?.name ?? "", phone: initial?.phone ?? "", line: initial?.line ?? "",
    area: initial?.area ?? "", city: initial?.city ?? "", zoneId: initial?.zoneId ?? null as number | null, isDefault: initial?.isDefault ?? false,
  });
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (initial) await put(`/api/account/addresses/${initial.id}`, form);
      else await post("/api/account/addresses", form);
      toast.success("Address saved");
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label="Label"><Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Home, Office…" /></Field>
      <Field label="Delivery area">
        <Select value={form.zoneId ?? ""} onChange={(e) => setForm({ ...form, zoneId: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Choose…</option>
          {shippingZones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </Select>
      </Field>
      <Field label="Full name" required><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
      <Field label="Mobile number" required><Input required type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
      <Field label="Address" required className="sm:col-span-2"><Textarea required rows={2} value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value })} /></Field>
      <Field label="Area / Thana"><Input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} /></Field>
      <Field label="City / District"><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
      <Checkbox className="sm:col-span-2" checked={form.isDefault} onChange={(isDefault) => setForm({ ...form, isDefault })} label="Use as my default address" />
      <div className="flex justify-end gap-2 sm:col-span-2">
        <button type="button" className="btn btn-outline" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? <Spinner className="size-4" /> : "Save address"}</button>
      </div>
    </form>
  );
}

export function AccountAddresses() {
  useTitle("Addresses");
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Address | "new" | null>(null);
  const { data } = useQuery({ queryKey: ["account", "addresses"], queryFn: () => get<Address[]>("/api/account/addresses") });
  const refresh = () => {
    setEditing(null);
    qc.invalidateQueries({ queryKey: ["account", "addresses"] });
  };
  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-display text-3xl">Addresses</h1>
        <button className="btn btn-primary btn-sm" onClick={() => setEditing("new")}><Plus className="size-4" /> Add address</button>
      </div>
      {data && data.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.map((a) => (
            <div key={a.id} className={cn("card relative p-5", a.isDefault && "border-brand/40 bg-blush/40")}>
              {a.isDefault && <span className="chip absolute right-4 top-4 bg-brand text-white">Default</span>}
              <p className="text-xs uppercase tracking-[0.2em] text-muted">{a.label || "Address"}</p>
              <p className="mt-2 font-medium">{a.name}</p>
              <p className="text-sm text-muted">{a.phone}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">{[a.line, a.area, a.city].filter(Boolean).join(", ")}</p>
              <div className="mt-4 flex gap-3 text-sm">
                <button onClick={() => setEditing(a)} className="inline-flex items-center gap-1.5 text-brand hover:underline"><Pencil className="size-3.5" /> Edit</button>
                <button onClick={async () => { if (await confirm({ title: "Delete this address?", danger: true, confirmLabel: "Delete" })) { await del(`/api/account/addresses/${a.id}`); refresh(); } }} className="inline-flex items-center gap-1.5 text-muted hover:text-rose-600"><Trash2 className="size-3.5" /> Delete</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState className="card" icon={<MapPin className="size-8" />} title="No saved addresses" text="Save an address to check out faster next time." />
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "New address" : "Edit address"}>
        {editing !== null && <AddressForm initial={editing === "new" ? undefined : editing} onSaved={refresh} onCancel={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}

export function AccountProfile() {
  useTitle("Profile");
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [profile, setProfile] = useState({ name: user?.name ?? "", phone: user?.phone ?? "" });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [busy, setBusy] = useState<string | null>(null);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("profile");
    try {
      await put("/api/account/profile", profile);
      refresh();
      toast.success("Profile updated");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.newPassword !== pw.confirm) return toast.error("New passwords don't match.");
    setBusy("password");
    try {
      await post("/api/account/password", { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: "", newPassword: "", confirm: "" });
      toast.success("Password changed");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-8">
      <h1 className="font-display text-3xl">Profile & security</h1>
      <form onSubmit={saveProfile} className="card grid gap-4 p-6 sm:grid-cols-2">
        <h2 className="font-display text-xl sm:col-span-2">Personal details</h2>
        <Field label="Full name" required><Input required value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></Field>
        <Field label="Mobile number"><Input type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></Field>
        <Field label="Email" hint="Contact us to change your email" className="sm:col-span-2"><Input value={user?.email ?? ""} disabled /></Field>
        <div className="sm:col-span-2"><button className="btn btn-primary" disabled={busy === "profile"}>{busy === "profile" ? <Spinner className="size-4" /> : "Save changes"}</button></div>
      </form>
      <form onSubmit={savePassword} className="card grid gap-4 p-6 sm:grid-cols-2">
        <h2 className="font-display text-xl sm:col-span-2">Change password</h2>
        <Field label="Current password" className="sm:col-span-2"><Input type="password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} autoComplete="current-password" /></Field>
        <Field label="New password" hint="At least 8 characters"><Input type="password" required minLength={8} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} autoComplete="new-password" /></Field>
        <Field label="Confirm new password"><Input type="password" required minLength={8} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" /></Field>
        <div className="sm:col-span-2"><button className="btn btn-dark" disabled={busy === "password"}>{busy === "password" ? <Spinner className="size-4" /> : "Update password"}</button></div>
      </form>
    </div>
  );
}
