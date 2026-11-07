import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, Mail, MessageCircle, Phone } from "lucide-react";
import { errorMessage, get, put } from "@/lib/api";
import { date, money, relative } from "@/lib/format";
import type { Paged } from "@/lib/types";
import { useToast } from "@/context/ToastContext";
import { useConfirm } from "@/components/ui/Overlay";
import { PageLoader, StatusPill } from "@/components/ui/Misc";
import { AdminPage, Avatar, DataTable, FilterSelect, Pager, Panel, SearchBox, StatCard, Tabs } from "@/components/admin/kit";
import { telLink, whatsappLink } from "@/lib/utils";

interface CustomerRow { id: number; name: string; email: string; phone: string | null; isActive: boolean; createdAt: string; lastLoginAt: string | null; orders: number; spent: number; lastOrderAt: string | null }
interface GuestRow { phone: string; name: string; email: string | null; city: string; orders: number; cancelled: number; spent: number; lastOrderAt: string }

export function CustomersPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "registered";
  const page = Number(params.get("page") ?? 1);
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };
  const q = params.get("q");
  const registered = useQuery({ queryKey: ["admin", "customers", q, params.get("sort"), page], queryFn: () => get<Paged<CustomerRow>>("/api/admin/customers", { q, sort: params.get("sort"), page }), enabled: tab === "registered", placeholderData: keepPreviousData });
  const guests = useQuery({ queryKey: ["admin", "guests", q, page], queryFn: () => get<Paged<GuestRow>>("/api/admin/customers/guests", { q, page }), enabled: tab === "guests", placeholderData: keepPreviousData });

  return (
    <AdminPage title="Customers" description="People who have shopped with you — registered accounts and guest buyers (grouped by phone).">
      <Tabs className="mb-4" value={tab} onChange={(v) => set({ tab: v === "registered" ? null : v })} tabs={[{ value: "registered", label: "Registered" }, { value: "guests", label: "Guest buyers" }]} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchBox className="w-full sm:w-80" value={q ?? ""} onChange={(v) => set({ q: v })} placeholder="Name, email or phone…" />
        {tab === "registered" && <FilterSelect label="Sort" value={params.get("sort") ?? "newest"} onChange={(v) => set({ sort: v === "newest" ? null : v })} options={[{ value: "newest", label: "Newest" }, { value: "spent", label: "Top spenders" }, { value: "orders", label: "Most orders" }, { value: "name", label: "Name" }]} />}
      </div>
      {tab === "registered" ? (
        <>
          <DataTable rows={registered.data?.items} loading={registered.isFetching} rowKey={(c) => c.id} onRowClick={(c) => navigate(`/admin/customers/${c.id}`)} empty="No registered customers yet."
            columns={[
              { key: "name", header: "Customer", cell: (c) => <div className="flex items-center gap-3"><Avatar name={c.name} /><div><p className="font-medium">{c.name}{!c.isActive && <span className="ml-2 chip bg-rose-50 text-rose-700">Blocked</span>}</p><p className="text-xs text-stone-500">{c.email}</p></div></div> },
              { key: "phone", header: "Phone", cell: (c) => <span className="font-mono text-xs">{c.phone ?? "—"}</span> },
              { key: "orders", header: "Orders", cell: (c) => <span className="tabular-nums">{c.orders}</span> },
              { key: "spent", header: "Spent", cell: (c) => <span className="font-medium tabular-nums">{money(c.spent)}</span> },
              { key: "last", header: "Last order", cell: (c) => <span className="text-xs text-stone-500">{c.lastOrderAt ? relative(c.lastOrderAt) : "—"}</span> },
              { key: "joined", header: "Joined", cell: (c) => <span className="text-xs text-stone-500">{date(c.createdAt)}</span>, className: "hidden lg:table-cell" },
            ]} />
          {registered.data && <Pager page={registered.data.page} totalPages={registered.data.totalPages} total={registered.data.total} onChange={(p) => set({ page: String(p) })} />}
        </>
      ) : (
        <>
          <DataTable rows={guests.data?.items} loading={guests.isFetching} rowKey={(g) => g.phone} onRowClick={(g) => navigate(`/admin/orders?q=${encodeURIComponent(g.phone)}`)} empty="No guest orders yet."
            columns={[
              { key: "name", header: "Buyer", cell: (g) => <div className="flex items-center gap-3"><Avatar name={g.name} /><div><p className="font-medium">{g.name}</p><p className="text-xs text-stone-500">{g.email ?? g.city}</p></div></div> },
              { key: "phone", header: "Phone", cell: (g) => <span className="font-mono text-xs">{g.phone}</span> },
              { key: "orders", header: "Orders", cell: (g) => <span className="tabular-nums">{g.orders}{g.cancelled > 0 && <span className="ml-2 text-xs text-rose-600">{g.cancelled} cancelled</span>}</span> },
              { key: "spent", header: "Spent", cell: (g) => <span className="font-medium tabular-nums">{money(g.spent)}</span> },
              { key: "last", header: "Last order", cell: (g) => <span className="text-xs text-stone-500">{relative(g.lastOrderAt)}</span> },
            ]} />
          {guests.data && <Pager page={guests.data.page} totalPages={guests.data.totalPages} total={guests.data.total} onChange={(p) => set({ page: String(p) })} />}
        </>
      )}
    </AdminPage>
  );
}

interface CustomerFull {
  id: number; name: string; email: string; phone: string | null; isActive: boolean; createdAt: string; lastLoginAt: string | null; spent: number; wishlist: number;
  addresses: { id: number; label: string | null; name: string; phone: string; line: string; area: string | null; city: string; isDefault: boolean }[];
  orders: { id: number; orderNumber: string; status: string; paymentStatus: string; total: number; createdAt: string }[];
}

export function CustomerDetail() {
  const { id } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const { data: c } = useQuery({ queryKey: ["admin", "customer", id], queryFn: () => get<CustomerFull>(`/api/admin/customers/${id}`) });
  if (!c) return <PageLoader />;
  const toggleBlock = async () => {
    if (c.isActive && !(await confirm({ title: `Block ${c.name}?`, message: "They'll be signed out and won't be able to sign in. Past orders are kept.", danger: true, confirmLabel: "Block" }))) return;
    setBusy(true);
    try {
      await put(`/api/admin/customers/${c.id}`, { name: c.name, phone: c.phone, isActive: !c.isActive });
      toast.success(c.isActive ? "Customer blocked" : "Customer unblocked");
      qc.invalidateQueries({ queryKey: ["admin", "customer", id] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const nonCancelled = c.orders.filter((o) => o.status !== "cancelled").length;
  return (
    <AdminPage back="/admin/customers" title={c.name} description={`Customer since ${date(c.createdAt)}${c.lastLoginAt ? ` · last seen ${relative(c.lastLoginAt)}` : ""}`}
      actions={<button className={c.isActive ? "btn btn-outline btn-sm rounded-xl! text-rose-600" : "btn btn-primary btn-sm rounded-xl!"} onClick={toggleBlock} disabled={busy}>{c.isActive ? <><Ban className="size-4" /> Block</> : <><CheckCircle2 className="size-4" /> Unblock</>}</button>}>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Total spent" value={money(c.spent)} />
        <StatCard label="Orders" value={nonCancelled} hint={`${c.orders.length - nonCancelled} cancelled`} />
        <StatCard label="Average order" value={money(nonCancelled ? c.spent / nonCancelled : 0)} />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <Panel title="Orders" bodyClass="p-0">
          <DataTable className="rounded-none border-0" rows={c.orders} rowKey={(o) => o.id} onRowClick={(o) => navigate(`/admin/orders/${o.id}`)} empty="No orders yet."
            columns={[
              { key: "n", header: "Order", cell: (o) => <span className="font-medium">#{o.orderNumber}</span> },
              { key: "d", header: "Date", cell: (o) => date(o.createdAt) },
              { key: "s", header: "Status", cell: (o) => <StatusPill status={o.status} /> },
              { key: "p", header: "Payment", cell: (o) => <StatusPill status={o.paymentStatus} payment /> },
              { key: "t", header: "Total", cell: (o) => <span className="font-medium tabular-nums">{money(o.total)}</span>, className: "text-right" },
            ]} />
        </Panel>
        <div className="space-y-6">
          <Panel title="Contact">
            <div className="space-y-2 text-sm">
              <p className="flex items-center gap-2"><Mail className="size-4 text-stone-400" /><a href={`mailto:${c.email}`} className="break-all hover:text-brand">{c.email}</a></p>
              {c.phone && <p className="flex items-center gap-2"><Phone className="size-4 text-stone-400" /><a href={telLink(c.phone)} className="hover:text-brand">{c.phone}</a></p>}
              {c.phone && <a href={whatsappLink("88" + c.phone.replace(/^88/, ""))} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm mt-2 w-full rounded-xl!"><MessageCircle className="size-4" /> WhatsApp</a>}
              <p className="pt-2 text-xs text-stone-500">{c.wishlist} item(s) in wishlist</p>
            </div>
          </Panel>
          <Panel title="Saved addresses">
            {c.addresses.length ? (
              <ul className="space-y-3 text-sm">
                {c.addresses.map((a) => (
                  <li key={a.id} className="rounded-xl bg-stone-50 p-3">
                    <p className="font-medium">{a.label ?? "Address"} {a.isDefault && <span className="chip ml-1 bg-brand text-white">Default</span>}</p>
                    <p className="text-stone-600">{a.name} · {a.phone}</p>
                    <p className="text-stone-500">{[a.line, a.area, a.city].filter(Boolean).join(", ")}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-stone-500">No saved addresses.</p>}
          </Panel>
          <Link to={`/admin/orders?q=${encodeURIComponent(c.phone ?? c.email)}`} className="block text-center text-sm text-brand hover:underline">Find all orders with this contact →</Link>
        </div>
      </div>
    </AdminPage>
  );
}
