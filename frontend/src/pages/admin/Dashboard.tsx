import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Banknote, Check, ChevronDown, Inbox, MessageSquareQuote, Package, PackageX, ShoppingBag, Sparkles, TrendingUp, Users, Wallet } from "lucide-react";
import { get } from "@/lib/api";
import { compact, money, relative, STATUS_LABEL } from "@/lib/format";
import { useAuth } from "@/context/AuthContext";
import { StatusPill, PageLoader } from "@/components/ui/Misc";
import { AdminPage, Panel, Segmented, StatCard, Thumb, pctChange } from "@/components/admin/kit";
import { AreaChart, BarList } from "@/components/admin/charts";
import { cn, storage } from "@/lib/utils";

interface SetupData { items: { key: string; title: string; text: string; done: boolean; link: string }[]; done: number; total: number }
const setupPref = storage("corex.admin.setup-collapsed", false);

/** Getting-started checklist: each unfinished item links straight to the page that finishes it. */
function SetupChecklist() {
  const { data } = useQuery({ queryKey: ["admin", "setup"], queryFn: () => get<SetupData>("/api/admin/dashboard/setup") });
  const [collapsed, setCollapsed] = useState(() => setupPref.read());
  if (!data || data.done === data.total) return null;
  const pct = Math.round((data.done / data.total) * 100);
  const toggle = () => setCollapsed((c) => { setupPref.write(!c); return !c; });
  return (
    <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
      <button onClick={toggle} className="flex w-full items-center gap-4 bg-gradient-to-r from-blush via-white to-white px-5 py-4 text-left">
        <span className="relative grid size-12 shrink-0 place-items-center">
          <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
            <circle cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="3" className="text-stone-100" />
            <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--cx-primary)" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 97.4} 97.4`} className="transition-[stroke-dasharray] duration-700" />
          </svg>
          <span className="text-xs font-semibold tabular-nums">{data.done}/{data.total}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 font-sans text-[15px] font-semibold text-ink"><Sparkles className="size-4 text-brand" /> Finish setting up your store</span>
          <span className="block text-xs text-stone-500">{data.total - data.done} quick step{data.total - data.done === 1 ? "" : "s"} left before you go live.</span>
        </span>
        <ChevronDown className={cn("size-5 text-stone-400 transition", !collapsed && "rotate-180")} />
      </button>
      {!collapsed && (
        <ul className="grid grid-cols-1 divide-y divide-stone-100 border-t border-stone-100 md:grid-cols-2 md:divide-y-0">
          {data.items.map((i) => (
            <li key={i.key} className="md:border-b md:border-stone-100 md:odd:border-r">
              <Link to={i.link} className={cn("group flex items-start gap-3 px-5 py-3.5 transition hover:bg-stone-50", i.done && "opacity-60")}>
                <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2", i.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-stone-300 group-hover:border-brand")}>
                  {i.done && <Check className="size-3" strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm font-medium", i.done && "line-through decoration-stone-300")}>{i.title}</span>
                  <span className="block text-xs text-stone-500">{i.text}</span>
                </span>
                {!i.done && <ArrowRight className="mt-0.5 size-4 shrink-0 text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-brand" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface Kpi { revenue: number; orders: number; aov: number; profit: number; units: number }
interface DashboardData {
  days: number;
  current: Kpi;
  previous: Kpi;
  customers: { current: number; previous: number };
  series: { date: string; revenue: number; orders: number }[];
  byStatus: { status: string; count: number }[];
  topProducts: { productId: number | null; name: string; units: number; revenue: number; image: string | null }[];
  lowStock: { id: number; productId: number; product: string; stock: number; variant: string; image: string | null }[];
  recent: { id: number; orderNumber: string; customerName: string; total: number; status: string; paymentStatus: string; createdAt: string }[];
  todo: { pendingOrders: number; paymentsToVerify: number; pendingReviews: number; unreadMessages: number; lowStock: number };
}

export function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [days, setDays] = useState("30");
  const [metric, setMetric] = useState<"revenue" | "orders">("revenue");
  const [tableView, setTableView] = useState(false);
  const { data, isFetching } = useQuery({
    queryKey: ["admin", "dashboard", days],
    queryFn: () => get<DashboardData>("/api/admin/dashboard", { days }),
    placeholderData: keepPreviousData,
  });
  if (!data) return <PageLoader />;

  const canSeeProfit = user?.role !== "staff";
  const series = data.series.map((d) => ({
    label: new Date(d.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
    value: metric === "revenue" ? d.revenue : d.orders,
    detail: metric === "revenue" ? `${d.orders} ${d.orders === 1 ? "order" : "orders"}` : money(d.revenue),
  }));
  const todo = [
    { n: data.todo.pendingOrders, label: "orders to confirm", to: "/admin/orders?status=pending", Icon: ShoppingBag },
    { n: data.todo.paymentsToVerify, label: "payments to verify", to: "/admin/payments", Icon: Wallet },
    { n: data.todo.lowStock, label: "variants low on stock", to: "/admin/inventory?filter=low", Icon: PackageX },
    { n: data.todo.pendingReviews, label: "reviews to moderate", to: "/admin/reviews", Icon: MessageSquareQuote },
    { n: data.todo.unreadMessages, label: "unread messages", to: "/admin/messages", Icon: Inbox },
  ].filter((t) => t.n > 0);

  return (
    <AdminPage
      title="Dashboard"
      description={`Performance for the last ${data.days} days, compared with the ${data.days} days before.`}
      actions={<Segmented value={days} onChange={setDays} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} />}
    >
      <div className={cn("space-y-6 transition-opacity", isFetching && "opacity-60")}>
        {user?.role === "admin" && <SetupChecklist />}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="sm:col-span-2 xl:col-span-1">
            <StatCard hero label="Revenue" value={money(data.current.revenue)} delta={pctChange(data.current.revenue, data.previous.revenue)} hint={`vs ${money(data.previous.revenue)}`} icon={<Banknote className="size-4" />} />
          </div>
          <StatCard label="Orders" value={data.current.orders.toLocaleString()} delta={pctChange(data.current.orders, data.previous.orders)} hint={`${data.current.units} items sold`} icon={<Package className="size-4" />} />
          <StatCard label="Average order value" value={money(data.current.aov)} delta={pctChange(data.current.aov, data.previous.aov)} icon={<TrendingUp className="size-4" />} />
          {canSeeProfit ? (
            <StatCard label="Gross profit" value={money(data.current.profit)} delta={pctChange(data.current.profit, data.previous.profit)} hint="after discounts & cost" icon={<Wallet className="size-4" />} />
          ) : (
            <StatCard label="New customers" value={data.customers.current} delta={pctChange(data.customers.current, data.customers.previous)} icon={<Users className="size-4" />} />
          )}
        </div>

        {todo.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {todo.map(({ n, label, to, Icon }) => (
              <Link key={label} to={to} className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-2 text-sm text-amber-900 transition hover:border-amber-300 hover:bg-amber-100">
                <Icon className="size-4" /> <strong>{n}</strong> {label} <ArrowRight className="size-3.5" />
              </Link>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <Panel
            className="xl:col-span-2"
            title={metric === "revenue" ? "Revenue over time" : "Orders over time"}
            description="Cancelled and returned orders are excluded"
            actions={
              <div className="flex items-center gap-2">
                <Segmented value={metric} onChange={setMetric} options={[{ value: "revenue", label: "Revenue" }, { value: "orders", label: "Orders" }]} />
                <button onClick={() => setTableView((t) => !t)} className="rounded-lg px-2 py-1.5 text-xs text-stone-500 hover:bg-stone-100 hover:text-ink">{tableView ? "Chart" : "Table"}</button>
              </div>
            }
          >
            {tableView ? (
              <div className="max-h-[260px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-white text-left text-xs text-stone-500"><tr><th className="py-2">Date</th><th className="py-2 text-right">Orders</th><th className="py-2 text-right">Revenue</th></tr></thead>
                  <tbody className="divide-y divide-stone-100 tabular-nums">
                    {[...data.series].reverse().map((d) => <tr key={d.date}><td className="py-1.5">{d.date}</td><td className="py-1.5 text-right">{d.orders}</td><td className="py-1.5 text-right">{money(d.revenue)}</td></tr>)}
                  </tbody>
                </table>
              </div>
            ) : (
              <AreaChart data={series} format={(v) => (metric === "revenue" ? money(v) : `${compact(v)} orders`)} label={metric === "revenue" ? "Daily revenue" : "Daily orders"} />
            )}
          </Panel>

          <Panel title="Orders by status" description={`Last ${data.days} days`}>
            {data.byStatus.length ? (
              <BarList items={data.byStatus.map((s) => ({ key: s.status, label: STATUS_LABEL[s.status] ?? s.status, value: s.count }))} />
            ) : <p className="py-10 text-center text-sm text-stone-500">No orders in this period yet.</p>}
          </Panel>
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <Panel title="Recent orders" className="xl:col-span-2" actions={<Link to="/admin/orders" className="text-sm text-brand hover:underline">View all</Link>} bodyClass="p-0">
            {data.recent.length ? (
              <ul className="divide-y divide-stone-100">
                {data.recent.map((o) => (
                  <li key={o.id}>
                    <button onClick={() => navigate(`/admin/orders/${o.id}`)} className="flex w-full items-center gap-4 px-5 py-3 text-left text-sm hover:bg-stone-50">
                      <span className="w-24 font-medium">#{o.orderNumber}</span>
                      <span className="min-w-0 flex-1 truncate text-stone-600">{o.customerName}</span>
                      <span className="hidden text-xs text-stone-500 sm:block">{relative(o.createdAt)}</span>
                      <StatusPill status={o.status} />
                      <span className="w-24 text-right font-medium tabular-nums">{money(o.total)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="p-10 text-center text-sm text-stone-500">Orders will appear here as soon as customers start buying. 🌸</p>}
          </Panel>

          <div className="space-y-6">
            <Panel title="Top products" description={`By units, last ${data.days} days`}>
              {data.topProducts.length ? (
                <ul className="space-y-3">
                  {data.topProducts.map((p, i) => (
                    <li key={p.name} className="flex items-center gap-3 text-sm">
                      <span className="w-4 text-xs text-stone-400">{i + 1}</span>
                      <Thumb src={p.image} className="size-10" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{p.name}</p>
                        <p className="text-xs text-stone-500">{p.units} sold</p>
                      </div>
                      <span className="tabular-nums">{money(p.revenue)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="py-6 text-center text-sm text-stone-500">No sales yet.</p>}
            </Panel>
            <Panel title="Low stock" actions={<Link to="/admin/inventory?filter=low" className="text-sm text-brand hover:underline">Inventory</Link>}>
              {data.lowStock.length ? (
                <ul className="space-y-3">
                  {data.lowStock.map((v) => (
                    <li key={v.id}>
                      <Link to={`/admin/products/${v.productId}`} className="flex items-center gap-3 text-sm hover:text-brand">
                        <Thumb src={v.image} className="size-10" />
                        <div className="min-w-0 flex-1"><p className="truncate font-medium">{v.product}</p><p className="text-xs text-stone-500">{v.variant || "Default"}</p></div>
                        <span className={cn("chip", v.stock <= 0 ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800")}>
                          {v.stock <= 0 ? <><AlertTriangle className="size-3" /> Out</> : `${v.stock} left`}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="py-6 text-center text-sm text-stone-500">Everything is well stocked.</p>}
            </Panel>
          </div>
        </div>
      </div>
    </AdminPage>
  );
}
