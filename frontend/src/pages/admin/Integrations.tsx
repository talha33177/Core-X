import { useState } from "react";
import { MessageSquareText, Send, Truck, Zap } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { errorMessage, get, post } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { Paged } from "@/lib/types";
import { useAuth } from "@/context/AuthContext";
import { useStore } from "@/context/StoreContext";
import { PageLoader, Spinner, StatusPill } from "@/components/ui/Misc";
import { Field, Input, RadioCard, Select, Switch, Textarea } from "@/components/ui/Form";
import { AdminPage, DataTable, FilterSelect, Pager, Panel, SaveBar } from "@/components/admin/kit";
import { HowTo, ResultNote, SecretInput, Section, useSettings } from "@/components/admin/settingsKit";
import { cn } from "@/lib/utils";

// ───────────── SMS ─────────────

interface SmsTemplate { enabled: boolean; text: string }
interface Sms {
  enabled: boolean; provider: "bulksmsbd" | "smsnetbd" | "custom"; apiKey: string; senderId: string;
  customUrl: string; customMethod: "GET" | "POST"; customSuccessText: string; adminPhones: string; templates: Record<string, SmsTemplate>;
}

const SMS_PROVIDERS: { key: Sms["provider"]; name: string; text: string; link?: { href: string; label: string }; steps: string[] }[] = [
  { key: "bulksmsbd", name: "BulkSMSBD", text: "Popular low-cost Bangladeshi gateway.", link: { href: "https://bulksmsbd.net", label: "bulksmsbd.net" },
    steps: ["Create an account at bulksmsbd.net and buy an SMS package.", "Open Phonebook → API (or Developer API) and copy your API key.", "Sender ID is optional: use your approved name, or leave blank for the default number."] },
  { key: "smsnetbd", name: "Alpha SMS", text: "sms.net.bd — reliable, with Bangla support.", link: { href: "https://sms.net.bd", label: "sms.net.bd" },
    steps: ["Create an account at sms.net.bd and add balance.", "Open API → API key and copy it.", "Sender ID is optional; leave blank unless you have an approved one."] },
  { key: "custom", name: "Other gateway", text: "Greenweb, MiMSMS, SSL Wireless or any HTTP API.",
    steps: ["Find the “send SMS” URL in your provider's API guide.", "Paste it below, replacing the parts with {to}, {message}, {apikey} and {sender}.", "Send a test — if it arrives, you're done."] },
];

const SMS_LABELS: Record<string, { label: string; hint?: string }> = {
  order_placed: { label: "Order received" },
  order_confirmed: { label: "Order confirmed" },
  order_processing: { label: "Being packed" },
  order_shipped: { label: "Shipped", hint: "Sent when the parcel is booked or marked shipped" },
  order_delivered: { label: "Delivered" },
  order_cancelled: { label: "Cancelled" },
  order_returned: { label: "Returned" },
  payment_received: { label: "Payment received", hint: "Wallet payment verified, or paid online" },
  payment_rejected: { label: "Payment not found", hint: "When you mark a wallet payment “Not received”" },
  admin_new_order: { label: "New order — to you", hint: "Goes to the admin numbers above" },
  otp: { label: "Checkout code", hint: "Fake-order protection — {code} is required" },
};

// Amounts are written "Tk 2,150" in SMS: the ৳ sign would make every message Unicode and cost double.
const SAMPLE: Record<string, string> = {
  name: "Rahim", order: "CX-1024", total: "Tk 2,150", due: "Tk 2,150", paid: "Tk 2,150", status: "Shipped", courier: "Steadfast", tracking: "SF8KQ2LM",
  customer_phone: "01712345678", code: "4821", link: "https://bdcorex.com/order/CX-1024?key=…", cash: "Please keep Tk 2,150 ready.",
};

/** Same rule the server uses: plain text fits 160 characters per SMS, Bangla/emoji 70. */
function smsParts(text: string) {
  if (!text) return { parts: 0, unicode: false, length: 0 };
  const unicode = [...text].some((c) => c.charCodeAt(0) > 127);
  const single = unicode ? 70 : 160, part = unicode ? 67 : 153;
  return { parts: text.length <= single ? 1 : Math.ceil(text.length / part), unicode, length: text.length };
}

export function SmsTab() {
  const s = useSettings<Sms>("sms");
  const { general } = useStore();
  const { user } = useAuth();
  const [open, setOpen] = useState<string | null>(null);
  const [to, setTo] = useState(user?.phone ?? "");
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (!s.value) return <PageLoader />;
  const v = s.value;
  const provider = SMS_PROVIDERS.find((p) => p.key === v.provider) ?? SMS_PROVIDERS[0];
  const keySaved = !!s.meta?.secrets?.apiKey;
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (m, k: string) => (k === "store" ? general.storeName : k === "phone" ? general.phone : SAMPLE[k] ?? m));

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const res = await post<{ message: string }>("/api/admin/settings/sms/test", { to });
      setResult({ ok: true, text: res.message });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Panel>
      <Section title="Text messages" description="Most customers in Bangladesh don't give an email. SMS keeps them updated from order to delivery — and lets you stop fake orders.">
        <Switch checked={v.enabled} onChange={(enabled) => s.patch({ enabled })} label="Send SMS"
          description={v.enabled ? "Messages are sent in the background and listed in the SMS log." : "Nothing is sent until you turn this on."} />
      </Section>

      <Section title="SMS provider" description="Buy SMS credit from any Bangladeshi gateway, then connect it here.">
        <div className="grid gap-3 sm:grid-cols-3">
          {SMS_PROVIDERS.map((p) => (
            <RadioCard key={p.key} checked={v.provider === p.key} onChange={() => s.patch({ provider: p.key })}>
              <span className="block text-sm font-medium">{p.name}</span>
              <span className="mt-0.5 block text-xs text-stone-500">{p.text}</span>
            </RadioCard>
          ))}
        </div>
        <HowTo steps={provider.steps} link={provider.link} />
        {v.provider === "custom" ? (
          <>
            <Field label="Gateway URL" hint="Use {to}, {message}, {apikey} and {sender} where your provider expects them.">
              <Input className="font-mono text-xs" value={v.customUrl} onChange={(e) => s.patch({ customUrl: e.target.value })} placeholder="https://api.provider.com/send?token={apikey}&to={to}&message={message}" spellCheck={false} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Method"><Select value={v.customMethod} onChange={(e) => s.patch({ customMethod: e.target.value as Sms["customMethod"] })}><option value="GET">GET</option><option value="POST">POST (form)</option></Select></Field>
              <Field label="API key / token" className="sm:col-span-2"><SecretInput value={v.apiKey} onChange={(apiKey) => s.patch({ apiKey })} saved={keySaved} placeholder="Only if the URL uses {apikey}" /></Field>
              <Field label="Sender ID (optional)"><Input value={v.senderId} onChange={(e) => s.patch({ senderId: e.target.value })} /></Field>
              <Field label="Success text (optional)" hint="A word the reply contains when it worked, e.g. “success”" className="sm:col-span-2"><Input value={v.customSuccessText} onChange={(e) => s.patch({ customSuccessText: e.target.value })} /></Field>
            </div>
          </>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="API key" required><SecretInput value={v.apiKey} onChange={(apiKey) => s.patch({ apiKey })} saved={keySaved} /></Field>
            <Field label="Sender ID (optional)" hint="Your approved masking name or number"><Input value={v.senderId} onChange={(e) => s.patch({ senderId: e.target.value })} /></Field>
          </div>
        )}
      </Section>

      <Section title="New-order texts to you" description="Get an SMS for every new order — handy when you're away from the computer.">
        <Field label="Your mobile numbers" hint="Separate several with commas. Leave blank to turn off."><Input value={v.adminPhones} onChange={(e) => s.patch({ adminPhones: e.target.value })} placeholder="01XXXXXXXXX, 01XXXXXXXXX" /></Field>
      </Section>

      <Section title="Messages" description={<>Write them in English or বাংলা. Placeholders: <code className="text-[11px]">{"{name} {order} {total} {due} {cash} {courier} {tracking} {link} {store} {phone}"}</code>. <code className="text-[11px]">{"{cash}"}</code> says how much to keep ready, or that it's already paid. An English SMS fits 160 characters; any Bangla letter (or the ৳ sign) drops that to 70.</>}>
        <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
          {Object.entries(SMS_LABELS).map(([key, meta]) => {
            const t = v.templates[key] ?? { enabled: false, text: "" };
            const upd = (p: Partial<SmsTemplate>) => s.patch({ templates: { ...v.templates, [key]: { ...t, ...p } } });
            const preview = fill(t.text);
            const count = smsParts(preview);
            return (
              <li key={key}>
                <div className="flex items-center gap-3 px-4 py-3">
                  <MessageSquareText className="size-4 shrink-0 text-stone-400" />
                  <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === key ? null : key)}>
                    <p className="text-sm font-medium">{meta.label} {count.parts > 1 && <span className="ml-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">{count.parts} SMS</span>}</p>
                    <p className="truncate text-xs text-stone-500">{t.text || "—"}</p>
                  </button>
                  {key !== "otp" && <Switch ariaLabel={`Send the "${meta.label}" SMS`} checked={t.enabled} onChange={(enabled) => upd({ enabled })} />}
                </div>
                {open === key && (
                  <div className="space-y-2 border-t border-stone-100 bg-stone-50/60 p-4">
                    {meta.hint && <p className="text-xs text-stone-500">{meta.hint}</p>}
                    <Textarea rows={3} value={t.text} onChange={(e) => upd({ text: e.target.value })} />
                    <div className="rounded-lg bg-white p-3 text-xs ring-1 ring-stone-200">
                      <p className="mb-1 font-semibold text-stone-500">Preview</p>
                      <p className="whitespace-pre-wrap text-ink">{preview || "—"}</p>
                      <p className={cn("mt-2", count.parts > 1 ? "text-amber-700" : "text-stone-400")}>
                        {count.length} characters · {count.unicode ? "Bangla/Unicode" : "plain text"} · {count.parts} SMS{count.parts > 1 ? " (costs more — shorten it to save)" : ""}
                      </p>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Send a test" description="Saves nothing — just checks your key and balance by texting this number.">
        <div className="flex gap-2">
          <Input type="tel" value={to} onChange={(e) => setTo(e.target.value)} placeholder="01XXXXXXXXX" />
          <button className="btn btn-dark btn-sm shrink-0 rounded-xl!" onClick={test} disabled={testing || !to || s.dirty} title={s.dirty ? "Save first" : undefined}>
            {testing ? <Spinner className="size-4" /> : <><Send className="size-4" /> Send test</>}
          </button>
        </div>
        {s.dirty && <p className="text-xs text-stone-500">Save your changes first, then send a test.</p>}
        <ResultNote result={result} />
      </Section>
      <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
    </Panel>
  );
}

// ───────────── courier ─────────────

interface CourierSettings {
  steadfast: { enabled: boolean; apiKey: string; secretKey: string };
  pathao: { enabled: boolean; sandbox: boolean; clientId: string; clientSecret: string; username: string; password: string; storeId: number; itemWeight: number };
  defaultProvider: "steadfast" | "pathao"; markShippedOnBooking: boolean; autoSync: boolean; itemDescription: string; defaultNote: string;
}

function TestButton({ provider, disabled }: { provider: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      setResult({ ok: true, text: (await post<{ message: string }>("/api/admin/courier/test", { provider })).message });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-dark btn-sm rounded-xl!" onClick={run} disabled={busy || disabled}>{busy ? <Spinner className="size-4" /> : <><Zap className="size-4" /> Test connection</>}</button>
        {disabled && <span className="text-xs text-stone-500">Save your changes first, then test.</span>}
      </div>
      <ResultNote result={result} />
    </div>
  );
}

export function CourierTab() {
  const s = useSettings<CourierSettings>("courier");
  const [stores, setStores] = useState<{ id: number; name: string }[] | null>(null);
  const [loadingStores, setLoadingStores] = useState(false);
  const [storeError, setStoreError] = useState<string | null>(null);
  if (!s.value) return <PageLoader />;
  const v = s.value;
  const secrets = s.meta?.secrets ?? {};
  const sf = (p: Partial<CourierSettings["steadfast"]>) => s.patch({ steadfast: { ...v.steadfast, ...p } });
  const pa = (p: Partial<CourierSettings["pathao"]>) => s.patch({ pathao: { ...v.pathao, ...p } });
  const loadStores = async () => {
    setLoadingStores(true);
    setStoreError(null);
    try {
      const list = await get<{ id: number; name: string }[]>("/api/admin/courier/pathao/stores");
      setStores(list);
      if (list.length === 1 && !v.pathao.storeId) pa({ storeId: list[0].id });
    } catch (err) {
      setStoreError(errorMessage(err));
    } finally {
      setLoadingStores(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blush text-brand"><Truck className="size-5" /></span>
        <p><strong className="text-ink">One-click delivery booking:</strong> on any order press <em>Book courier</em> and the parcel is created in your courier account with the address and cash to collect. The tracking number is saved, the customer is notified, and the order moves to <em>Delivered</em> or <em>Returned</em> by itself when the courier updates it.</p>
      </div>

      <Panel>
        <Section title="Steadfast" description="Nationwide delivery with cash-on-delivery. Only an API key and secret are needed.">
          <Switch checked={v.steadfast.enabled} onChange={(enabled) => sf({ enabled })} label="Use Steadfast" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="API key"><Input className="font-mono" value={v.steadfast.apiKey} onChange={(e) => sf({ apiKey: e.target.value })} spellCheck={false} /></Field>
            <Field label="Secret key"><SecretInput value={v.steadfast.secretKey} onChange={(secretKey) => sf({ secretKey })} saved={secrets["steadfast.secretKey"]} /></Field>
          </div>
          <HowTo steps={["Sign in to your Steadfast merchant panel.", "Open the API section and generate your API key and secret key.", "Paste both here, save, then test the connection."]} link={{ href: "https://steadfast.com.bd", label: "steadfast.com.bd" }} />
          <TestButton provider="steadfast" disabled={s.dirty} />
        </Section>

        <Section title="Pathao" description="Pathao Courier merchant API. Pick-up comes from the store you choose below.">
          <Switch checked={v.pathao.enabled} onChange={(enabled) => pa({ enabled })} label="Use Pathao" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Client ID"><Input className="font-mono" value={v.pathao.clientId} onChange={(e) => pa({ clientId: e.target.value })} spellCheck={false} /></Field>
            <Field label="Client secret"><SecretInput value={v.pathao.clientSecret} onChange={(clientSecret) => pa({ clientSecret })} saved={secrets["pathao.clientSecret"]} /></Field>
            <Field label="Merchant email"><Input type="email" value={v.pathao.username} onChange={(e) => pa({ username: e.target.value })} /></Field>
            <Field label="Merchant password"><SecretInput value={v.pathao.password} onChange={(password) => pa({ password })} saved={secrets["pathao.password"]} /></Field>
            <Field label="Pickup store" hint={stores ? undefined : "Save the details above, then load your stores"}>
              {stores && stores.length > 0 ? (
                <Select value={v.pathao.storeId || ""} onChange={(e) => pa({ storeId: Number(e.target.value) })}>
                  <option value="">Choose a store…</option>
                  {stores.map((st) => <option key={st.id} value={st.id}>{st.name} (ID {st.id})</option>)}
                </Select>
              ) : (
                <div className="flex gap-2">
                  <Input type="number" value={v.pathao.storeId || ""} onChange={(e) => pa({ storeId: Number(e.target.value) || 0 })} placeholder="Store ID" />
                  <button type="button" className="btn btn-outline btn-sm shrink-0 rounded-xl!" onClick={loadStores} disabled={loadingStores || s.dirty}>{loadingStores ? <Spinner className="size-4" /> : "Load my stores"}</button>
                </div>
              )}
              {storeError && <p className="mt-1.5 text-xs text-rose-600">{storeError}</p>}
            </Field>
            <Field label="Default parcel weight (kg)" hint="0.5 kg suits one or two shirts"><Input type="number" min={0.5} max={10} step={0.5} value={v.pathao.itemWeight} onChange={(e) => pa({ itemWeight: Number(e.target.value) || 0.5 })} /></Field>
          </div>
          <Switch checked={v.pathao.sandbox} onChange={(sandbox) => pa({ sandbox })} label="Test mode (sandbox)" description="Use Pathao's test system while trying things out. Parcels booked here aren't real." />
          <HowTo steps={["Sign in to the Pathao merchant panel (merchant.pathao.com).", "Open Developer's API to see your Client ID and Client secret.", "Use the same email and password you sign in with."]} link={{ href: "https://merchant.pathao.com", label: "merchant.pathao.com" }} />
          <TestButton provider="pathao" disabled={s.dirty} />
        </Section>

        <Section title="Booking options">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Courier chosen first"><Select value={v.defaultProvider} onChange={(e) => s.patch({ defaultProvider: e.target.value as CourierSettings["defaultProvider"] })}><option value="steadfast">Steadfast</option><option value="pathao">Pathao</option></Select></Field>
            <Field label="Parcel description" hint="Sent with each parcel, followed by the items"><Input value={v.itemDescription} onChange={(e) => s.patch({ itemDescription: e.target.value })} /></Field>
            <Field label="Note for the rider (optional)" className="sm:col-span-2" hint="Added to every parcel, e.g. “Please call before delivery”"><Input value={v.defaultNote} onChange={(e) => s.patch({ defaultNote: e.target.value })} /></Field>
          </div>
          <Switch checked={v.markShippedOnBooking} onChange={(markShippedOnBooking) => s.patch({ markShippedOnBooking })} label="Mark the order shipped when the parcel is booked" description="The customer gets the “on the way” email/SMS with the tracking number." />
          <Switch checked={v.autoSync} onChange={(autoSync) => s.patch({ autoSync })} label="Update delivery status automatically" description="Every hour booked parcels are checked; delivered ones are marked Delivered (and cash-on-delivery paid), returned ones go back into stock." />
        </Section>
        <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
      </Panel>
    </div>
  );
}

// ───────────── SMS log ─────────────

interface SmsRow { id: number; to: string; message: string; template: string | null; provider: string | null; status: string; error: string | null; segments: number; createdAt: string }

export function SmsLogPage() {
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const { data, isFetching } = useQuery({
    queryKey: ["admin", "sms-logs", status, page],
    queryFn: () => get<Paged<SmsRow> & { smsLast30Days: number }>("/api/admin/logs/sms", { status, page }),
  });
  return (
    <AdminPage title="SMS log" description={data ? `${data.smsLast30Days} SMS sent in the last 30 days (counting long messages as several).` : "Every text message the store tried to send."}>
      <div className="mb-4"><FilterSelect label="Status" value={status} onChange={(x) => { setStatus(x); setPage(1); }} options={[{ value: "all", label: "All" }, { value: "sent", label: "Sent" }, { value: "failed", label: "Failed" }, { value: "skipped", label: "Skipped" }]} /></div>
      <DataTable rows={data?.items} loading={isFetching} rowKey={(l) => l.id} empty="No SMS yet. Turn on SMS in Settings → SMS."
        columns={[
          { key: "date", header: "When", cell: (l) => <span className="whitespace-nowrap text-xs text-stone-500">{dateTime(l.createdAt)}</span> },
          { key: "to", header: "To", cell: (l) => <span className="break-all font-mono text-xs">{l.to}</span> },
          { key: "msg", header: "Message", cell: (l) => <div><p className="max-w-md text-sm">{l.message}</p><p className="text-xs text-stone-400">{SMS_LABELS[l.template ?? ""]?.label ?? l.template}{l.segments > 1 && ` · ${l.segments} SMS`}</p></div> },
          { key: "status", header: "Status", cell: (l) => <div><StatusPill status={l.status} />{l.error && <p className="mt-1 max-w-xs text-xs text-rose-600">{l.error}</p>}</div> },
        ]} />
      {data && <Pager page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />}
    </AdminPage>
  );
}
