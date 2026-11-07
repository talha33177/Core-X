import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { download, errorMessage, get } from "@/lib/api";
import { compact, money, STATUS_LABEL } from "@/lib/format";
import { useToast } from "@/context/ToastContext";
import { PageLoader } from "@/components/ui/Misc";
import { AdminPage, Panel, Segmented, StatCard } from "@/components/admin/kit";
import { AreaChart, BarList } from "@/components/admin/charts";
import { cn } from "@/lib/utils";

interface Row { period: string; orders: number; units: number; gross: number; discounts: number; shipping: number; revenue: number; cost: number; profit: number }
interface Report {
  from: string; to: string; group: string; rows: Row[]; totals: Row;
  byProduct: { productId: number | null; name: string; units: number; revenue: number; profit: number }[];
  byCategory: { name: string; units: number; revenue: number }[];
  byPayment: { name: string; orders: number; revenue: number }[];
  byZone: { name: string; orders: number; revenue: number }[];
  byStatus: { status: string; orders: number; value: number }[];
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function ReportsPage() {
  const toast = useToast();
  const today = new Date();
  const [from, setFrom] = useState(iso(new Date(today.getTime() - 29 * 86400000)));
  const [to, setTo] = useState(iso(today));
  const [group, setGroup] = useState("day");
  const [view, setView] = useState<"chart" | "table">("chart");
  const preset = (days: number) => { setFrom(iso(new Date(Date.now() - (days - 1) * 86400000))); setTo(iso(new Date())); };
  const { data, isFetching } = useQuery({ queryKey: ["admin", "report", from, to, group], queryFn: () => get<Report>("/api/admin/reports/sales", { from, to, group }), placeholderData: keepPreviousData });
  if (!data) return <PageLoader />;
  const t = data.totals;
  const margin = t.gross ? (t.profit / (t.gross - t.discounts || 1)) * 100 : 0;

  return (
    <AdminPage title="Reports" description="Sales, profit and what's selling. Cancelled and returned orders are excluded from totals."
      actions={<button className="btn btn-outline btn-sm rounded-xl!" onClick={() => download("/api/admin/reports/sales/export", { from, to, group }).catch((e) => toast.error(errorMessage(e)))}><Download className="size-4" /> Export CSV</button>}>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {[7, 30, 90, 365].map((d) => <button key={d} onClick={() => preset(d)} className="rounded-xl bg-white px-3 py-2 text-xs font-medium ring-1 ring-stone-200 hover:bg-stone-50">{d === 365 ? "12 months" : `${d} days`}</button>)}
        <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-sm" aria-label="From" />
        <span className="text-stone-400">→</span>
        <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-sm" aria-label="To" />
        <div className="ml-auto"><Segmented value={group} onChange={setGroup} options={[{ value: "day", label: "Daily" }, { value: "week", label: "Weekly" }, { value: "month", label: "Monthly" }]} /></div>
      </div>

      <div className={cn("space-y-6 transition-opacity", isFetching && "opacity-60")}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <div className="sm:col-span-2 xl:col-span-1"><StatCard hero label="Net revenue" value={money(t.revenue)} hint={`${t.orders} orders`} /></div>
          <StatCard label="Gross sales" value={money(t.gross)} hint={`${t.units} items`} />
          <StatCard label="Discounts" value={money(t.discounts)} />
          <StatCard label="Delivery collected" value={money(t.shipping)} />
          <StatCard label="Gross profit" value={money(t.profit)} hint={`${margin.toFixed(0)}% margin`} />
        </div>

        <Panel title="Net revenue" description={`${data.from} → ${data.to}`} actions={<Segmented value={view} onChange={setView} options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />}>
          {view === "chart" ? (
            <AreaChart data={data.rows.map((r) => ({ label: r.period, value: r.revenue, detail: `${r.orders} orders · profit ${money(r.profit)}` }))} format={money} label="Net revenue by period" height={280} />
          ) : (
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-sm tabular-nums">
                <thead className="sticky top-0 bg-white text-left text-xs text-stone-500"><tr>{["Period", "Orders", "Items", "Gross", "Discounts", "Delivery", "Net", "Cost", "Profit"].map((h) => <th key={h} className="px-2 py-2 first:pl-0">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-stone-100">
                  {data.rows.map((r) => <tr key={r.period}><td className="py-1.5">{r.period}</td><td className="px-2">{r.orders}</td><td className="px-2">{r.units}</td><td className="px-2">{compact(r.gross)}</td><td className="px-2">{compact(r.discounts)}</td><td className="px-2">{compact(r.shipping)}</td><td className="px-2 font-medium">{money(r.revenue)}</td><td className="px-2">{compact(r.cost)}</td><td className="px-2">{money(r.profit)}</td></tr>)}
                </tbody>
              </table>
              {data.rows.length === 0 && <p className="py-8 text-center text-sm text-stone-500">No sales in this period.</p>}
            </div>
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Panel title="Top products" description="By revenue" bodyClass="p-0">
            <table className="w-full text-sm">
              <thead className="border-b border-stone-100 text-left text-xs text-stone-500"><tr><th className="px-5 py-2">Product</th><th className="px-2 py-2 text-right">Units</th><th className="px-2 py-2 text-right">Revenue</th><th className="px-5 py-2 text-right">Profit</th></tr></thead>
              <tbody className="divide-y divide-stone-100 tabular-nums">
                {data.byProduct.slice(0, 15).map((p) => <tr key={p.name}><td className="max-w-64 truncate px-5 py-2">{p.name}</td><td className="px-2 text-right">{p.units}</td><td className="px-2 text-right">{money(p.revenue)}</td><td className="px-5 text-right">{money(p.profit)}</td></tr>)}
              </tbody>
            </table>
            {data.byProduct.length === 0 && <p className="p-8 text-center text-sm text-stone-500">No sales yet.</p>}
          </Panel>
          <div className="grid gap-6 sm:grid-cols-2">
            <Panel title="By category">{data.byCategory.length ? <BarList items={data.byCategory.map((c) => ({ key: c.name, label: c.name, value: c.revenue }))} format={money} /> : <p className="text-sm text-stone-500">—</p>}</Panel>
            <Panel title="By payment method">{data.byPayment.length ? <BarList items={data.byPayment.map((c) => ({ key: c.name, label: `${c.name} (${c.orders})`, value: c.revenue }))} format={money} /> : <p className="text-sm text-stone-500">—</p>}</Panel>
            <Panel title="By delivery area">{data.byZone.length ? <BarList items={data.byZone.map((c) => ({ key: c.name, label: c.name, value: c.orders }))} format={(v) => `${v} orders`} /> : <p className="text-sm text-stone-500">—</p>}</Panel>
            <Panel title="All orders by status">{data.byStatus.length ? <BarList items={data.byStatus.map((c) => ({ key: c.status, label: STATUS_LABEL[c.status] ?? c.status, value: c.orders }))} /> : <p className="text-sm text-stone-500">—</p>}</Panel>
          </div>
        </div>
      </div>
    </AdminPage>
  );
}
