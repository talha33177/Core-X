import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Truck } from "lucide-react";
import { ApiError, errorMessage, get, post } from "@/lib/api";
import { money } from "@/lib/format";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Modal } from "@/components/ui/Overlay";
import { Spinner } from "@/components/ui/Misc";
import { Checkbox, Field, Input, RadioCard, Select } from "@/components/ui/Form";
import { cn } from "@/lib/utils";

export interface CourierInfo {
  providers: { key: "steadfast" | "pathao"; title: string; ready: boolean }[];
  defaultProvider: string;
  markShippedOnBooking: boolean;
  autoSync: boolean;
  pathaoWeight: number;
}

/** Plain words for the courier statuses shown in the orders list (the order page gets its label from the server). */
const COURIER_WORDS: Record<string, string> = {
  in_review: "waiting for pickup", pending: "on the way", hold: "on hold", delivered: "delivered", partial_delivered: "partly delivered",
  cancelled: "returned", delivered_approval_pending: "delivered", cancelled_approval_pending: "being returned",
  pickup_requested: "pickup requested", assigned_for_pickup: "pickup requested", picked: "picked up", at_the_sorting_hub: "on the way",
  in_transit: "on the way", received_at_last_mile_hub: "on the way", assigned_for_delivery: "out for delivery", delivery_failed: "delivery failed",
  return: "returned", paid_return: "returned", partial_delivery: "partly delivered", on_hold: "on hold", pickup_cancelled: "pickup cancelled",
};

export function courierWords(raw: string | null | undefined) {
  if (!raw) return "";
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return COURIER_WORDS[key] ?? raw.replace(/_/g, " ").toLowerCase();
}

export function useCourierInfo() {
  return useQuery({ queryKey: ["admin", "courier-info"], queryFn: () => get<CourierInfo>("/api/admin/courier"), staleTime: 60_000 });
}

/** Orders being booked: one (with details for Pathao's address lists) or many (bulk). */
export interface BookTarget { id: number; orderNumber: string; customerName: string; shippingCity?: string | null; shippingArea?: string | null; shippingZoneName?: string | null; cashToCollect?: number }

type Option = { id: number; name: string };
const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-zঀ-৿]/g, "");

/** Picks the Pathao option whose name matches any of the order's address words. */
function guess(options: Option[] | undefined, ...hints: (string | null | undefined)[]) {
  if (!options?.length) return undefined;
  for (const hint of hints.map(norm).filter(Boolean)) {
    const exact = options.find((o) => norm(o.name) === hint);
    if (exact) return exact.id;
  }
  for (const hint of hints.map(norm).filter((h) => h.length >= 4)) {
    const partial = options.find((o) => hint.includes(norm(o.name)) && norm(o.name).length >= 4);
    if (partial) return partial.id;
  }
  return undefined;
}

export function BookCourierModal({ open, orders, onClose, onDone }: { open: boolean; orders: BookTarget[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const { user } = useAuth();
  const { data: info } = useCourierInfo();
  const ready = info?.providers.filter((p) => p.ready) ?? [];
  const single = orders.length === 1 ? orders[0] : null;
  const [provider, setProvider] = useState<string>("");
  const [city, setCity] = useState<number | "">("");
  const [zone, setZone] = useState<number | "">("");
  const [area, setArea] = useState<number | "">("");
  const [weight, setWeight] = useState("0.5");
  const [note, setNote] = useState("");
  const [markShipped, setMarkShipped] = useState(true);
  const [busy, setBusy] = useState(false);
  /** Set when the courier already has this invoice number; booking again needs a deliberate second click. */
  const [taken, setTaken] = useState<string | null>(null);
  const [report, setReport] = useState<{ booked: { orderNumber: string; trackingCode: string }[]; failed: { orderNumber: string; error: string }[] } | null>(null);

  useEffect(() => {
    if (!open || !info) return;
    const first = ready.find((p) => p.key === info.defaultProvider) ?? ready[0];
    setProvider(first?.key ?? "");
    setMarkShipped(info.markShippedOnBooking);
    setWeight(String(info.pathaoWeight || 0.5));
    setCity(""); setZone(""); setArea(""); setNote(""); setReport(null); setTaken(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, info]);

  const pathao = provider === "pathao" && !!single;
  const cities = useQuery({ queryKey: ["admin", "pathao", "cities"], queryFn: () => get<Option[]>("/api/admin/courier/pathao/cities"), enabled: open && pathao, staleTime: 3_600_000 });
  const zones = useQuery({ queryKey: ["admin", "pathao", "zones", city], queryFn: () => get<Option[]>("/api/admin/courier/pathao/zones", { cityId: city }), enabled: open && pathao && !!city, staleTime: 3_600_000 });
  const areas = useQuery({ queryKey: ["admin", "pathao", "areas", zone], queryFn: () => get<Option[]>("/api/admin/courier/pathao/areas", { zoneId: zone }), enabled: open && pathao && !!zone, staleTime: 3_600_000 });

  // Pre-fill city and zone from the address the customer typed.
  const hints = useMemo(() => [single?.shippingCity, single?.shippingArea, single?.shippingZoneName?.includes("Dhaka") ? "Dhaka" : null], [single]);
  useEffect(() => { if (pathao && !city) { const id = guess(cities.data, ...hints); if (id) setCity(id); } }, [pathao, cities.data, city, hints]);
  useEffect(() => { if (pathao && city && !zone) { const id = guess(zones.data, single?.shippingArea, single?.shippingCity); if (id) setZone(id); } }, [pathao, zones.data, city, zone, single]);

  const submit = async (newInvoice = false) => {
    if (!provider) return;
    setBusy(true);
    try {
      if (single) {
        const res = await post<{ trackingCode: string }>(`/api/admin/orders/${single.id}/courier`, {
          provider, markShipped, note: note || null, newInvoice,
          cityId: pathao && city ? city : null, zoneId: pathao && zone ? zone : null, areaId: pathao && area ? area : null,
          weight: pathao ? Number(weight) || null : null,
        });
        toast.success(`Booked — tracking ${res.trackingCode}`);
        onDone();
      } else {
        const res = await post<NonNullable<typeof report>>("/api/admin/orders/courier/bulk", { ids: orders.map((o) => o.id), provider, markShipped });
        if (res.failed.length === 0) {
          toast.success(`${res.booked.length} parcel${res.booked.length === 1 ? "" : "s"} booked`);
          onDone();
        } else setReport(res);
      }
    } catch (err) {
      if (err instanceof ApiError && (err.details as { invoiceTaken?: boolean } | undefined)?.invoiceTaken) setTaken(err.message);
      else toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const title = single ? `Book courier for #${single.orderNumber}` : `Book courier for ${orders.length} orders`;
  if (report)
    return (
      <Modal open={open} onClose={() => { setReport(null); onDone(); }} title="Booking results"
        footer={<button className="btn btn-primary btn-sm rounded-xl!" onClick={() => { setReport(null); onDone(); }}>Done</button>}>
        <div className="space-y-4 text-sm">
          {report.booked.length > 0 && <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-emerald-800"><CheckCircle2 className="size-4" /> {report.booked.length} booked: {report.booked.map((b) => `#${b.orderNumber}`).join(", ")}</p>}
          <div className="rounded-xl bg-rose-50 p-3 text-rose-800">
            <p className="mb-2 flex items-center gap-2 font-medium"><AlertTriangle className="size-4" /> {report.failed.length} not booked</p>
            <ul className="space-y-1 text-xs">{report.failed.map((f) => <li key={f.orderNumber}><strong>#{f.orderNumber}</strong> — {f.error}</li>)}</ul>
          </div>
        </div>
      </Modal>
    );

  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={ready.length > 0 && <><button className="btn btn-outline btn-sm rounded-xl!" onClick={onClose}>Cancel</button>
        {taken
          ? <button className="btn btn-sm rounded-xl! bg-amber-600 text-white hover:bg-amber-700" onClick={() => submit(true)} disabled={busy}>{busy ? <Spinner className="size-4" /> : "Book a second parcel"}</button>
          : <button className="btn btn-primary btn-sm rounded-xl!" onClick={() => submit()} disabled={busy || !provider}>{busy ? <Spinner className="size-4" /> : <><Truck className="size-4" /> Book {single ? "parcel" : `${orders.length} parcels`}</>}</button>}</>}>
      {!info ? <div className="grid place-items-center py-8"><Spinner className="size-5" /></div> : ready.length === 0 ? (
        <div className="space-y-3 text-sm text-stone-600">
          <p>No courier is connected yet. Connect Steadfast or Pathao once and you can book parcels from here in one click.</p>
          {user?.role === "admin" ? <Link to="/admin/settings/courier" className="btn btn-primary btn-sm rounded-xl!">Connect a courier</Link> : <p className="text-xs">Ask your store admin to connect one in Settings → Courier.</p>}
        </div>
      ) : (
        <div className="space-y-4">
          <div className={cn("grid gap-3", ready.length > 1 && "sm:grid-cols-2")}>
            {ready.map((p) => (
              <RadioCard key={p.key} checked={provider === p.key} onChange={() => setProvider(p.key)}>
                <span className="block text-sm font-medium">{p.title}</span>
                <span className="block text-xs text-stone-500">{p.key === "pathao" ? "Choose city and zone below" : "Address is sent as typed"}</span>
              </RadioCard>
            ))}
          </div>
          {taken && <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{taken}</p>}
          {single && single.cashToCollect !== undefined && (
            <p className="rounded-xl bg-stone-50 p-3 text-sm">Rider collects <strong>{single.cashToCollect > 0 ? money(single.cashToCollect) : "nothing — already paid"}</strong> from {single.customerName}.</p>
          )}
          {pathao && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="City" hint={cities.isLoading ? "Loading Pathao cities…" : cities.error ? errorMessage(cities.error) : undefined}>
                <Select className="input-sm" value={city} onChange={(e) => { setCity(Number(e.target.value) || ""); setZone(""); setArea(""); }}>
                  <option value="">Choose…</option>{cities.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field label="Zone" hint={!city ? "Pick a city first" : zones.isLoading ? "Loading…" : undefined}>
                <Select className="input-sm" value={zone} disabled={!city} onChange={(e) => { setZone(Number(e.target.value) || ""); setArea(""); }}>
                  <option value="">Choose…</option>{zones.data?.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                </Select>
              </Field>
              <Field label="Area (optional)">
                <Select className="input-sm" value={area} disabled={!zone} onChange={(e) => setArea(Number(e.target.value) || "")}>
                  <option value="">—</option>{areas.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </Select>
              </Field>
              <Field label="Weight (kg)"><Input className="input-sm" type="number" min={0.5} max={10} step={0.5} value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>
            </div>
          )}
          {!single && provider === "pathao" && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Bulk Pathao bookings are sent without a city and zone, so Pathao reads them from the address. If one fails, book it on its own order page.</p>}
          {single && <Field label="Note for the rider (optional)"><Input className="input-sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Call before delivery" /></Field>}
          <Checkbox checked={markShipped} onChange={setMarkShipped} label="Mark as shipped and notify the customer" description="They get the tracking number by email/SMS." />
        </div>
      )}
    </Modal>
  );
}
