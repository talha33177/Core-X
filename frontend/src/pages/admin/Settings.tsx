import { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Mail, Pencil, Plus, Send, ShieldCheck, Trash2, Wallet, X, Zap } from "lucide-react";
import { del, errorMessage, get, post, put } from "@/lib/api";
import { dateTime, money, relative } from "@/lib/format";
import type { Paged, Theme, PaymentMethod } from "@/lib/types";
import { BODY_FONTS, HEADING_FONTS } from "@/lib/theme";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Modal, useConfirm } from "@/components/ui/Overlay";
import { PageLoader, Spinner, StatusPill } from "@/components/ui/Misc";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/Form";
import { AdminPage, Avatar, ColorField, DataTable, FilterSelect, Pager, Panel, SaveBar, SearchBox } from "@/components/admin/kit";
import { HowTo, ResultNote, SecretInput, Section, useSettings } from "@/components/admin/settingsKit";
import { ImageField } from "@/components/admin/media";
import { SendMoneyGuide, WalletMark } from "@/components/shop/WalletPay";
import { Blossom } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CourierTab, SmsTab } from "./Integrations";

const TABS = [
  { key: "general", label: "General" },
  { key: "appearance", label: "Appearance" },
  { key: "store", label: "Store & checkout" },
  { key: "payments", label: "Payments" },
  { key: "courier", label: "Courier" },
  { key: "email", label: "Email (SMTP)" },
  { key: "sms", label: "SMS" },
  { key: "notifications", label: "Email templates" },
  { key: "seo", label: "SEO" },
  { key: "integrations", label: "Tracking" },
  { key: "social", label: "Social" },
];

export function SettingsPage() {
  const { tab = "general" } = useParams();
  return (
    <AdminPage title="Settings" description="Everything about your store — branding, checkout, payments, email and more.">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[200px_1fr]">
        <nav className="no-scrollbar flex gap-1 overflow-x-auto lg:flex-col">
          {TABS.map((t) => (
            <NavLink key={t.key} to={`/admin/settings/${t.key}`} className={() => cn("shrink-0 rounded-xl px-3 py-2 text-sm transition", tab === t.key ? "bg-ink text-white" : "text-stone-600 hover:bg-white")}>{t.label}</NavLink>
          ))}
        </nav>
        <div className="min-w-0">
          {tab === "general" && <GeneralTab />}
          {tab === "appearance" && <AppearanceTab />}
          {tab === "store" && <StoreTab />}
          {tab === "payments" && <PaymentsTab />}
          {tab === "courier" && <CourierTab />}
          {tab === "email" && <EmailTab />}
          {tab === "sms" && <SmsTab />}
          {tab === "notifications" && <NotificationsTab />}
          {tab === "seo" && <SeoTab />}
          {tab === "integrations" && <IntegrationsTab />}
          {tab === "social" && <SocialTab />}
        </div>
      </div>
    </AdminPage>
  );
}

type General = Record<"storeName" | "tagline" | "logoUrl" | "logoLightUrl" | "faviconUrl" | "siteUrl" | "email" | "phone" | "address" | "businessHours" | "whatsApp" | "footerAbout" | "copyright" | "creditText" | "creditName" | "creditUrl" | "mapEmbedUrl", string>;

function GeneralTab() {
  const s = useSettings<General>("general");
  if (!s.value) return <PageLoader />;
  const v = s.value;
  const text = (key: keyof General, label: string, hint?: string, placeholder?: string) => <Field label={label} hint={hint}><Input value={v[key]} placeholder={placeholder} onChange={(e) => s.patch({ [key]: e.target.value } as Partial<General>)} /></Field>;
  return (
    <Panel>
      <Section title="Store identity" description="Your brand name and tagline appear in the header, emails and browser tabs.">
        <div className="grid gap-4 sm:grid-cols-2">{text("storeName", "Store name")}{text("tagline", "Tagline", "Shown under the logo wordmark")}</div>
        {text("siteUrl", "Website address", "Used in emails, sitemap and social previews", "https://bdcorex.com")}
      </Section>
      <Section title="Logo & icon" description="Upload a PNG or SVG with a transparent background. Without a logo, an elegant wordmark is shown.">
        <div className="grid gap-4 sm:grid-cols-3">
          <ImageField label="Logo" value={v.logoUrl} onChange={(logoUrl) => s.patch({ logoUrl })} folder="branding" aspect="aspect-[3/2]" contain />
          <ImageField label="Logo for dark backgrounds" value={v.logoLightUrl} onChange={(logoLightUrl) => s.patch({ logoLightUrl })} folder="branding" aspect="aspect-[3/2]" contain hint="Used in the footer" />
          <ImageField label="Favicon" value={v.faviconUrl} onChange={(faviconUrl) => s.patch({ faviconUrl })} folder="branding" aspect="aspect-square max-w-32" contain hint="Square, at least 256px" />
        </div>
      </Section>
      <Section title="Contact details" description="Shown in the footer, contact page, emails and invoices.">
        <div className="grid gap-4 sm:grid-cols-2">
          {text("email", "Email")}{text("phone", "Phone")}
          {text("whatsApp", "WhatsApp number", "Digits with country code, e.g. 8801571217088")}{text("businessHours", "Business hours")}
        </div>
        {text("address", "Address")}
        {text("mapEmbedUrl", "Google Maps embed URL", "Optional — paste the src from Google Maps → Share → Embed", "https://www.google.com/maps/embed?pb=…")}
      </Section>
      <Section title="Footer">
        <Field label="About text"><Textarea rows={3} value={v.footerAbout} onChange={(e) => s.patch({ footerAbout: e.target.value })} /></Field>
        {text("copyright", "Copyright line", "{year} is replaced with the current year")}
        <div className="grid gap-4 sm:grid-cols-3">{text("creditText", "Credit text")}{text("creditName", "Credit name")}{text("creditUrl", "Credit link")}</div>
      </Section>
      <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
    </Panel>
  );
}

function AppearanceTab() {
  const s = useSettings<Theme>("theme");
  useEffect(() => {
    const families = [...Object.values(HEADING_FONTS), ...Object.values(BODY_FONTS)].map((f) => `family=${f}`).join("&");
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: `https://fonts.googleapis.com/css2?${families}&display=swap` });
    document.head.appendChild(link);
    return () => link.remove();
  }, []);
  if (!s.value) return <PageLoader />;
  const v = s.value;
  const radius = v.radius === "sharp" ? "2px" : v.radius === "round" ? "22px" : "14px";
  const btnRadius = v.radius === "sharp" ? "2px" : "999px";
  return (
    <div className="grid grid-cols-1 gap-6 2xl:grid-cols-[1fr_340px]">
      <Panel>
        <Section title="Colours" description="Sakura palette by default — crimson, wine and petal pink. Changes apply to the whole store.">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <ColorField label="Primary (buttons, prices)" value={v.primaryColor} onChange={(primaryColor) => s.patch({ primaryColor })} />
            <ColorField label="Primary dark (hover)" value={v.primaryDarkColor} onChange={(primaryDarkColor) => s.patch({ primaryDarkColor })} />
            <ColorField label="Accent (petals, highlights)" value={v.accentColor} onChange={(accentColor) => s.patch({ accentColor })} />
            <ColorField label="Blush (soft backgrounds)" value={v.blushColor} onChange={(blushColor) => s.patch({ blushColor })} />
            <ColorField label="Ink (text)" value={v.inkColor} onChange={(inkColor) => s.patch({ inkColor })} />
          </div>
          <button className="text-xs text-brand hover:underline" onClick={() => s.patch({ primaryColor: "#D1173D", primaryDarkColor: "#8C0F2A", accentColor: "#F6B6C6", blushColor: "#FFF5F7", inkColor: "#1D1517" })}>Reset to sakura defaults</button>
        </Section>
        <Section title="Typography" description="Headings use an elegant serif; body text a clean sans. Bangla text automatically uses Hind Siliguri.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Heading font">
              <Select value={v.headingFont} onChange={(e) => s.patch({ headingFont: e.target.value })}>{Object.keys(HEADING_FONTS).map((f) => <option key={f}>{f}</option>)}</Select>
              <p className="mt-2 text-2xl" style={{ fontFamily: `"${v.headingFont}"` }}>Elegance, woven with tradition</p>
            </Field>
            <Field label="Body font">
              <Select value={v.bodyFont} onChange={(e) => s.patch({ bodyFont: e.target.value })}>{Object.keys(BODY_FONTS).map((f) => <option key={f}>{f}</option>)}</Select>
              <p className="mt-2 text-sm" style={{ fontFamily: `"${v.bodyFont}"` }}>Premium Panjabi in breathable bamboo viscose — made for every celebration.</p>
            </Field>
          </div>
        </Section>
        <Section title="Shape & imagery">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Corner style"><Select value={v.radius} onChange={(e) => s.patch({ radius: e.target.value as Theme["radius"] })}><option value="sharp">Sharp — minimal & editorial</option><option value="soft">Soft — rounded cards, pill buttons</option><option value="round">Round — extra soft</option></Select></Field>
            <Field label="Product photo shape"><Select value={v.productImageRatio} onChange={(e) => s.patch({ productImageRatio: e.target.value as Theme["productImageRatio"] })}><option value="4:5">Portrait 4:5</option><option value="3:4">Tall 3:4</option><option value="1:1">Square 1:1</option></Select></Field>
          </div>
        </Section>
        <Section title="Sakura petals" description="Gently falling petals — paused automatically for visitors who prefer less motion.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount"><Select value={v.petals} onChange={(e) => s.patch({ petals: e.target.value as Theme["petals"] })}><option value="off">Off</option><option value="light">Light</option><option value="medium">Medium</option><option value="heavy">Heavy</option></Select></Field>
            <Field label="Where"><Select value={v.petalsScope} onChange={(e) => s.patch({ petalsScope: e.target.value as Theme["petalsScope"] })}><option value="hero">Homepage banner only</option><option value="home">Whole homepage</option><option value="page">Every page</option></Select></Field>
          </div>
        </Section>
        <Section title="Announcement bar" description="Rotating messages at the very top of the store.">
          <Switch checked={v.announcementEnabled} onChange={(announcementEnabled) => s.patch({ announcementEnabled })} label="Show announcement bar" />
          {v.announcementMessages.map((m, i) => (
            <div key={i} className="flex gap-2">
              <Input className="input-sm" value={m} onChange={(e) => s.patch({ announcementMessages: v.announcementMessages.map((x, j) => (j === i ? e.target.value : x)) })} />
              <button onClick={() => s.patch({ announcementMessages: v.announcementMessages.filter((_, j) => j !== i) })} className="px-2 text-stone-400 hover:text-rose-600" aria-label="Remove"><X className="size-4" /></button>
            </div>
          ))}
          <button onClick={() => s.patch({ announcementMessages: [...v.announcementMessages, ""] })} className="inline-flex items-center gap-1.5 text-sm text-brand"><Plus className="size-4" /> Add message</button>
          <div className="grid gap-4 sm:grid-cols-2">
            <ColorField label="Bar background" value={v.announcementBackground} onChange={(announcementBackground) => s.patch({ announcementBackground })} />
            <ColorField label="Bar text" value={v.announcementTextColor} onChange={(announcementTextColor) => s.patch({ announcementTextColor })} />
          </div>
        </Section>
        <Section title="Extras">
          <Switch checked={v.showWhatsAppButton} onChange={(showWhatsAppButton) => s.patch({ showWhatsAppButton })} label="Floating WhatsApp button" description="Uses the WhatsApp number from General settings" />
          <Switch checked={v.showMobileTabBar} onChange={(showMobileTabBar) => s.patch({ showMobileTabBar })} label="Mobile bottom navigation" description="Home · Shop · Saved · Bag · Account on phones" />
        </Section>
        <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
      </Panel>

      <div className="h-fit space-y-3 2xl:sticky 2xl:top-24">
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Live preview</p>
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white" style={{ fontFamily: `"${v.bodyFont}"` }}>
          {v.announcementEnabled && <div className="py-2 text-center text-[10px] uppercase tracking-[0.2em]" style={{ background: v.announcementBackground, color: v.announcementTextColor }}>{v.announcementMessages[0] || "Announcement"}</div>}
          <div className="p-5" style={{ background: v.blushColor }}>
            <p className="text-[10px] uppercase tracking-[0.25em]" style={{ color: v.primaryColor }}>✿ New season</p>
            <p className="mt-2 text-2xl leading-tight" style={{ fontFamily: `"${v.headingFont}"`, color: v.inkColor }}>Elegance, woven with tradition</p>
            <button className="mt-4 px-5 py-2.5 text-xs font-medium text-white" style={{ background: v.primaryColor, borderRadius: btnRadius }}>Explore collection</button>
          </div>
          <div className="grid grid-cols-2 gap-3 p-4">
            {[0, 1].map((i) => (
              <div key={i}>
                <div className="grid place-items-center" style={{ aspectRatio: v.productImageRatio.replace(":", " / "), borderRadius: radius, background: v.blushColor }}>
                  <Blossom className="size-8" style={{ color: v.accentColor }} />
                </div>
                <p className="mt-2 text-xs" style={{ color: v.inkColor, fontFamily: `"${v.headingFont}"` }}>Cool Grey Panjabi</p>
                <p className="text-xs font-semibold" style={{ color: v.primaryColor }}>৳1,850 <span className="font-normal text-stone-400 line-through">৳2,190</span></p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface Commerce {
  country: string; timeZone: string; currencyCode: string; currencySymbol: string; currencyPosition: string; decimals: number; orderPrefix: string; lowStockThreshold: number;
  showStockCount: boolean; guestCheckout: boolean; requireEmail: boolean; minOrderAmount: number; maxQuantityPerItem: number; enableReviews: boolean; allowGuestReviews: boolean;
  reviewsRequireApproval: boolean; autoMarkCodPaidOnDelivery: boolean; productNote: string; deliveryInfo: string; returnInfo: string; checkoutNote: string;
  verifyCodPhone: boolean; trustReturningCustomers: boolean; unpaidOnlineOrderMinutes: number;
}

function StoreTab() {
  const s = useSettings<Commerce>("commerce");
  if (!s.value) return <PageLoader />;
  const v = s.value;
  return (
    <Panel>
      <Section title="Region & currency">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Country" hint="Bangladesh enables BD mobile-number validation"><Select value={v.country} onChange={(e) => s.patch({ country: e.target.value })}><option value="BD">Bangladesh</option><option value="OTHER">Other</option></Select></Field>
          <Field label="Time zone" hint="Used for reports"><Input value={v.timeZone} onChange={(e) => s.patch({ timeZone: e.target.value })} /></Field>
          <Field label="Currency code"><Input value={v.currencyCode} onChange={(e) => s.patch({ currencyCode: e.target.value.toUpperCase() })} /></Field>
          <Field label="Currency symbol"><Input value={v.currencySymbol} onChange={(e) => s.patch({ currencySymbol: e.target.value })} /></Field>
          <Field label="Symbol position"><Select value={v.currencyPosition} onChange={(e) => s.patch({ currencyPosition: e.target.value })}><option value="before">Before (৳1,850)</option><option value="after">After (1,850 ৳)</option></Select></Field>
          <Field label="Decimal places"><Input type="number" min={0} max={3} value={v.decimals} onChange={(e) => s.patch({ decimals: Number(e.target.value) })} /></Field>
        </div>
      </Section>
      <Section title="Orders">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Order number prefix" hint="e.g. CX → CX-1001"><Input value={v.orderPrefix} onChange={(e) => s.patch({ orderPrefix: e.target.value.toUpperCase() })} /></Field>
          <Field label="Minimum order amount"><Input inputMode="decimal" value={v.minOrderAmount} onChange={(e) => s.patch({ minOrderAmount: Number(e.target.value) || 0 })} /></Field>
          <Field label="Max quantity per item"><Input type="number" value={v.maxQuantityPerItem} onChange={(e) => s.patch({ maxQuantityPerItem: Number(e.target.value) })} /></Field>
        </div>
        <Switch checked={v.guestCheckout} onChange={(guestCheckout) => s.patch({ guestCheckout })} label="Allow guest checkout" description="Customers can order without creating an account" />
        <Switch checked={v.requireEmail} onChange={(requireEmail) => s.patch({ requireEmail })} label="Require email at checkout" />
        <Switch checked={v.autoMarkCodPaidOnDelivery} onChange={(autoMarkCodPaidOnDelivery) => s.patch({ autoMarkCodPaidOnDelivery })} label="Mark cash-on-delivery orders paid when delivered" />
      </Section>
      <Section title="Fake-order protection" description={<>Cash-on-delivery customers type a 4-digit code we text them before the order goes through. Needs <NavLink to="/admin/settings/sms" className="text-brand hover:underline">SMS</NavLink> to be on.</>}>
        <Switch checked={v.verifyCodPhone} onChange={(verifyCodPhone) => s.patch({ verifyCodPhone })} label="Confirm the phone number by SMS code"
          description="Stops orders with fake or mistyped numbers. If the SMS can't be sent, the order still goes through and is flagged for a call." />
        {v.verifyCodPhone && <Switch checked={v.trustReturningCustomers} onChange={(trustReturningCustomers) => s.patch({ trustReturningCustomers })} label="Skip the code for returning customers" description="Phones with an earlier delivered order go straight through." />}
      </Section>
      <Section title="Unpaid online orders" description="Card and bKash-online orders hold their items while the customer pays. Unpaid ones are cancelled after this time so the stock goes back on sale.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Release after (minutes)" hint="0 keeps them until you cancel them yourself">
            <Input type="number" min={0} step={15} value={v.unpaidOnlineOrderMinutes} onChange={(e) => s.patch({ unpaidOnlineOrderMinutes: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
        </div>
      </Section>
      <Section title="Inventory">
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Low-stock threshold" hint="Alerts and “Only X left” labels start at this level"><Input type="number" value={v.lowStockThreshold} onChange={(e) => s.patch({ lowStockThreshold: Number(e.target.value) })} /></Field></div>
        <Switch checked={v.showStockCount} onChange={(showStockCount) => s.patch({ showStockCount })} label="Show “Only X left” to shoppers" description="Exact stock is never revealed above the threshold" />
      </Section>
      <Section title="Reviews">
        <Switch checked={v.enableReviews} onChange={(enableReviews) => s.patch({ enableReviews })} label="Enable product reviews" />
        <Switch checked={v.allowGuestReviews} onChange={(allowGuestReviews) => s.patch({ allowGuestReviews })} label="Allow reviews without an account" />
        <Switch checked={v.reviewsRequireApproval} onChange={(reviewsRequireApproval) => s.patch({ reviewsRequireApproval })} label="Approve reviews before publishing" />
      </Section>
      <Section title="Store messages" description="Short texts shown to shoppers.">
        <Field label="Product page note" hint="e.g. the colour disclaimer"><Textarea rows={2} value={v.productNote} onChange={(e) => s.patch({ productNote: e.target.value })} /></Field>
        <Field label="Delivery information"><Textarea rows={2} value={v.deliveryInfo} onChange={(e) => s.patch({ deliveryInfo: e.target.value })} /></Field>
        <Field label="Returns information"><Textarea rows={2} value={v.returnInfo} onChange={(e) => s.patch({ returnInfo: e.target.value })} /></Field>
        <Field label="Checkout note"><Textarea rows={2} value={v.checkoutNote} onChange={(e) => s.patch({ checkoutNote: e.target.value })} /></Field>
      </Section>
      <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
    </Panel>
  );
}

type Method = Omit<PaymentMethod, "provider"> & {
  enabled: boolean; sortOrder: number;
  provider: string; sandbox: boolean; merchantId: string; merchantUsername: string; merchantSecret: string; merchantPassword: string;
};

const GATEWAY_PRESETS: { key: string; title: string; provider: "sslcommerz" | "bkash"; label: string; instructions: string }[] = [
  { key: "online", title: "Card & mobile banking", provider: "sslcommerz", label: "Cards, bKash, Nagad & banks (SSLCommerz)",
    instructions: "Pay securely with Visa, Mastercard, Amex, bKash, Nagad, Rocket or internet banking. You'll come back here after paying." },
  { key: "bkash-online", title: "bKash (instant)", provider: "bkash", label: "bKash payment gateway (automatic)",
    instructions: "Pay instantly from your bKash account — you'll confirm with your PIN on bKash and come straight back." },
];

/** Credentials and test button for an online payment gateway (SSLCommerz or bKash). */
function GatewayFields({ m, upd, secrets, dirty }: { m: Method; upd: (p: Partial<Method>) => void; secrets: Record<string, boolean>; dirty: boolean }) {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const bkash = m.provider === "bkash";
  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const res = await post<{ message: string }>("/api/admin/settings/payments/test", { key: m.key });
      setResult({ ok: true, text: res.message });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err) });
    } finally {
      setTesting(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={bkash ? "App key" : "Store ID"}><Input className="font-mono" value={m.merchantId} onChange={(e) => upd({ merchantId: e.target.value })} spellCheck={false} /></Field>
        <Field label={bkash ? "App secret" : "Store password"}><SecretInput value={m.merchantSecret} onChange={(merchantSecret) => upd({ merchantSecret })} saved={secrets[`${m.key}.merchantSecret`]} /></Field>
        {bkash && <Field label="Username"><Input className="font-mono" value={m.merchantUsername} onChange={(e) => upd({ merchantUsername: e.target.value })} spellCheck={false} /></Field>}
        {bkash && <Field label="Password"><SecretInput value={m.merchantPassword} onChange={(merchantPassword) => upd({ merchantPassword })} saved={secrets[`${m.key}.merchantPassword`]} /></Field>}
      </div>
      <Switch checked={m.sandbox} onChange={(sandbox) => upd({ sandbox })} label="Test mode (sandbox)" description={m.sandbox ? "No real money moves. Turn this off when you get your live credentials." : "Live — customers are charged for real."} />
      <HowTo
        steps={bkash
          ? ["Apply for a bKash merchant account with the payment gateway (“Tokenized Checkout”).", "bKash emails you the App key, App secret, username and password.", "For testing, bKash's developer site lists sandbox credentials you can paste here."]
          : ["Sign up at SSLCommerz (a sandbox account is free and instant).", "Copy the Store ID and Store password from the email or your SSLCommerz panel.", "After your live account is approved, paste the live details and turn off test mode."]}
        link={bkash ? { href: "https://developer.bka.sh", label: "bKash developer portal" } : { href: "https://developer.sslcommerz.com/registration/", label: "Create an SSLCommerz sandbox account" }} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-dark btn-sm rounded-xl!" onClick={test} disabled={testing || dirty} title={dirty ? "Save first" : undefined}>
          {testing ? <Spinner className="size-4" /> : <><Zap className="size-4" /> Test connection</>}
        </button>
        {dirty && <span className="text-xs text-stone-500">Save your changes first, then test.</span>}
      </div>
      <ResultNote result={result} />
    </div>
  );
}

const WALLET_PRESETS: { key: string; title: string; feePercent: number; ussdCode: string; accountType: string; instructions: string }[] = [
  { key: "bkash", title: "bKash", feePercent: 1.85, ussdCode: "*247#", accountType: "Personal", instructions: "Send Money the total amount to our bKash number, then enter your bKash number and the Transaction ID (TrxID). Your order is confirmed once we verify the payment." },
  { key: "nagad", title: "Nagad", feePercent: 1.3, ussdCode: "*167#", accountType: "Personal", instructions: "Send Money the total amount to our Nagad number, then enter your Nagad number and the Transaction ID." },
  { key: "rocket", title: "Rocket", feePercent: 0, ussdCode: "*322#", accountType: "Personal", instructions: "Send Money the total amount to our Rocket number, then enter your Rocket number and the Transaction ID." },
  { key: "upay", title: "Upay", feePercent: 0, ussdCode: "*268#", accountType: "Personal", instructions: "Send Money the total amount to our Upay number, then enter your Upay number and the Transaction ID." },
  { key: "bank", title: "Bank transfer", feePercent: 0, ussdCode: "", accountType: "", instructions: "Transfer the total to: Bank name · Account name · Branch. Then enter the account you paid from and the transaction reference." },
];

function PaymentsTab() {
  const s = useSettings<{ methods: Method[] }>("payments");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  if (!s.value) return <PageLoader />;
  const methods = s.value.methods;
  const upd = (i: number, p: Partial<Method>) => s.patch({ methods: methods.map((m, j) => (j === i ? { ...m, ...p } : m)) });
  const move = (i: number, dir: -1 | 1) => {
    const next = [...methods];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    s.patch({ methods: next.map((m, k) => ({ ...m, sortOrder: k })) });
  };
  const blank = { provider: "", sandbox: true, merchantId: "", merchantUsername: "", merchantSecret: "", merchantPassword: "" };
  const add = (preset: (typeof WALLET_PRESETS)[number]) => {
    const key = methods.some((m) => m.key === preset.key) ? `${preset.key}-${methods.length + 1}` : preset.key;
    s.patch({ methods: [...methods, { ...blank, ...preset, key, type: "manual", accountNumber: "", requireTransactionId: true, enabled: false, sortOrder: methods.length, logoUrl: "", qrImageUrl: "" }] });
    setOpen(key);
    setAdding(false);
  };
  const addGateway = (preset: (typeof GATEWAY_PRESETS)[number]) => {
    s.patch({ methods: [...methods, { ...blank, key: preset.key, title: preset.title, provider: preset.provider, instructions: preset.instructions, type: "gateway",
      accountNumber: "", accountType: "", feePercent: 0, ussdCode: "", requireTransactionId: false, enabled: false, sortOrder: methods.length, logoUrl: "", qrImageUrl: "" }] });
    setOpen(preset.key);
    setAdding(false);
  };
  const missing = WALLET_PRESETS.filter((p) => !methods.some((m) => m.key === p.key));
  const missingGateways = GATEWAY_PRESETS.filter((p) => !methods.some((m) => m.type === "gateway" && m.provider === p.provider));
  const secrets = s.meta?.secrets ?? {};
  const gatewayReady = (m: Method) => !!m.merchantId.trim() && (!!m.merchantSecret || !!secrets[`${m.key}.merchantSecret`]) &&
    (m.provider !== "bkash" || (!!m.merchantUsername.trim() && (!!m.merchantPassword || !!secrets[`${m.key}.merchantPassword`])));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 xl:grid-cols-2">
        <div className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blush text-brand"><Wallet className="size-5" /></span>
          <p><strong className="text-ink">Wallet Send Money:</strong> customers send to your number and enter the Transaction ID. You tick it off in <NavLink to="/admin/payments" className="font-medium text-brand hover:underline">Payments</NavLink> after checking your statement. No merchant account needed.</p>
        </div>
        <div className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700"><ShieldCheck className="size-5" /></span>
          <p><strong className="text-ink">Online gateway:</strong> customers pay on SSLCommerz or bKash and the order is marked paid automatically — nothing to verify. Needs a merchant account with the gateway.</p>
        </div>
      </div>

      {methods.map((m, i) => {
        const expanded = open === m.key;
        const wallet = m.type === "manual";
        const gateway = m.type === "gateway";
        const ready = gateway ? gatewayReady(m) : !wallet || !!m.accountNumber.trim();
        return (
          <section key={m.key + i} className={cn("overflow-hidden rounded-2xl border bg-white transition", expanded ? "border-stone-300 shadow-[0_18px_40px_-28px_rgba(29,21,23,.45)]" : "border-stone-200")}>
            <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
              <div className="flex flex-col">
                <button onClick={() => move(i, -1)} disabled={i === 0} className="text-stone-300 hover:text-ink disabled:opacity-30" aria-label="Move up"><ChevronUp className="size-4" /></button>
                <button onClick={() => move(i, 1)} disabled={i === methods.length - 1} className="text-stone-300 hover:text-ink disabled:opacity-30" aria-label="Move down"><ChevronDown className="size-4" /></button>
              </div>
              <WalletMark method={m} />
              <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(expanded ? null : m.key)}>
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{m.title || "New method"}
                  {wallet && m.feePercent > 0 && <span className="chip bg-amber-50 text-amber-800">+{m.feePercent}% charge</span>}
                  {wallet && m.requireTransactionId && <span className="chip bg-sky-50 text-sky-700">Asks for TrxID</span>}
                  {gateway && <span className={cn("chip", m.sandbox ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700")}>{m.sandbox ? "Test mode" : "Live"}</span>}
                </p>
                <p className="truncate text-xs text-stone-500">
                  {gateway ? `${m.provider === "bkash" ? "bKash payment gateway" : "SSLCommerz"} · ${ready ? "paid orders are confirmed automatically" : "add your merchant details to turn it on"}`
                    : wallet ? (m.accountNumber ? `${m.accountNumber}${m.accountType ? ` · ${m.accountType}` : ""}` : "No number yet — add one to turn it on") : "Customer pays the courier in cash"}
                </p>
              </button>
              <Switch ariaLabel={`Offer ${m.title || "this method"} at checkout`} checked={m.enabled} onChange={(enabled) => { if (enabled && !ready) { setOpen(m.key); return; } upd(i, { enabled }); }} />
              <button onClick={() => setOpen(expanded ? null : m.key)} className="hidden rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-ink sm:block" aria-label={expanded ? "Collapse" : "Edit"}><ChevronDown className={cn("size-4 transition", expanded && "rotate-180")} /></button>
            </div>
            {expanded && (
              <div className={cn("grid grid-cols-1 gap-6 border-t border-stone-100 bg-stone-50/40 p-4 sm:p-5", wallet && "2xl:grid-cols-[1fr_380px]")}>
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Name shown to customers" className={gateway ? "sm:col-span-2" : undefined}><Input value={m.title} onChange={(e) => upd(i, { title: e.target.value })} /></Field>
                    {wallet && <Field label={`Your ${m.title || "wallet"} number`} required error={m.enabled && !ready ? "Required while this method is on" : undefined}><Input className="font-mono" value={m.accountNumber} onChange={(e) => upd(i, { accountNumber: e.target.value })} placeholder="01XXXXXXXXX" /></Field>}
                    {wallet && (
                      <Field label="Account type" hint={/merchant/i.test(m.accountType) ? "Customers use “Payment” in their app" : "Customers use “Send Money” in their app"}>
                        <Select value={m.accountType} onChange={(e) => upd(i, { accountType: e.target.value })}>
                          <option value="Personal">Personal</option><option value="Merchant">Merchant</option><option value="Agent">Agent</option><option value="">Not shown</option>
                        </Select>
                      </Field>
                    )}
                    {wallet && (
                      <Field label="Charge added to the order (%)" hint={m.key === "bkash" ? "bKash cash-out costs about 1.85%. Use 0 to absorb it yourself." : "Use 0 for no extra charge."}>
                        <Input type="number" min={0} max={20} step={0.05} value={m.feePercent} onChange={(e) => upd(i, { feePercent: Math.max(0, Number(e.target.value) || 0) })} />
                      </Field>
                    )}
                    {wallet && <Field label="Dial code (optional)" hint="Shown as a tap-to-dial step on phones"><Input value={m.ussdCode} onChange={(e) => upd(i, { ussdCode: e.target.value })} placeholder="*247#" /></Field>}
                  </div>
                  <Field label="Note for customers"><Textarea rows={2} value={m.instructions} onChange={(e) => upd(i, { instructions: e.target.value })} /></Field>
                  {gateway && <GatewayFields m={m} upd={(p) => upd(i, p)} secrets={secrets} dirty={s.dirty} />}
                  {wallet && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <ImageField label="Logo (optional)" value={m.logoUrl} onChange={(logoUrl) => upd(i, { logoUrl })} folder="branding" aspect="aspect-[3/2]" contain hint="Square PNG works best. Without one, a brand-coloured badge is shown." />
                      <ImageField label="QR code (optional)" value={m.qrImageUrl} onChange={(qrImageUrl) => upd(i, { qrImageUrl })} folder="branding" aspect="aspect-square max-w-48" contain hint="Your wallet's “My QR” — customers can scan it instead of typing the number." />
                    </div>
                  )}
                  {wallet && <Switch checked={m.requireTransactionId} onChange={(requireTransactionId) => upd(i, { requireTransactionId })} label="Ask for the wallet number and Transaction ID at checkout" description="Turn off to let customers pay later — they can add the TrxID from their order page." />}
                  {m.key !== "cod" && (
                    <button onClick={() => s.patch({ methods: methods.filter((_, j) => j !== i) })} className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-rose-600"><Trash2 className="size-3.5" /> Remove {m.title || "this method"}</button>
                  )}
                </div>
                {wallet && (
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">Checkout preview · ৳2,000 order</p>
                    <SendMoneyGuide method={m} amount={2000 + Math.ceil(2000 * m.feePercent / 100)} fee={m.feePercent > 0 ? Math.ceil(2000 * m.feePercent / 100) : undefined} />
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}

      <div className="relative">
        <button onClick={() => setAdding((a) => !a)} className="btn btn-outline btn-sm rounded-xl!"><Plus className="size-4" /> Add payment method</button>
        {adding && (
          <div className="mt-2 space-y-3 rounded-2xl border border-stone-200 bg-white p-3">
            {missingGateways.length > 0 && (
              <div>
                <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Online — paid automatically</p>
                <div className="flex flex-wrap gap-2">
                  {missingGateways.map((p) => (
                    <button key={p.key} onClick={() => addGateway(p)} className="flex items-center gap-2 rounded-xl border border-stone-200 py-1.5 pl-1.5 pr-3 text-sm transition hover:border-brand hover:text-brand">
                      <WalletMark method={{ key: p.key, type: "gateway", provider: p.provider, title: p.title }} size="sm" /> {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Wallet Send Money — you verify</p>
              <div className="flex flex-wrap gap-2">
                {missing.map((p) => (
                  <button key={p.key} onClick={() => add(p)} className="flex items-center gap-2 rounded-xl border border-stone-200 py-1.5 pl-1.5 pr-3 text-sm transition hover:border-brand hover:text-brand">
                    <WalletMark method={{ key: p.key, type: "manual", title: p.title }} size="sm" /> {p.title}
                  </button>
                ))}
                <button onClick={() => add({ key: "wallet", title: "Other wallet", feePercent: 0, ussdCode: "", accountType: "Personal", instructions: "" })} className="rounded-xl border border-dashed border-stone-300 px-3 py-1.5 text-sm text-stone-600 hover:border-brand hover:text-brand">Custom…</button>
              </div>
            </div>
          </div>
        )}
      </div>
      <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

interface Smtp { enabled: boolean; host: string; port: number; security: string; username: string; password: string; fromName: string; fromEmail: string; replyTo: string }
const PRESETS: Record<string, Partial<Smtp>> = {
  Gmail: { host: "smtp.gmail.com", port: 587, security: "starttls" },
  "Outlook / Office 365": { host: "smtp.office365.com", port: 587, security: "starttls" },
  Zoho: { host: "smtp.zoho.com", port: 465, security: "ssl" },
  "Hostinger / cPanel": { host: "mail.yourdomain.com", port: 465, security: "ssl" },
};

function EmailTab() {
  const s = useSettings<Smtp>("smtp");
  const toast = useToast();
  const { user } = useAuth();
  const [to, setTo] = useState(user?.email ?? "");
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (!s.value) return <PageLoader />;
  const v = s.value;
  const test = async () => {
    if (s.dirty) return toast.error("Save your SMTP settings first, then send a test.");
    setTesting(true);
    setResult(null);
    try {
      const res = await post<{ message: string }>("/api/admin/settings/smtp/test", { to });
      setResult({ ok: true, text: res.message });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err) });
    } finally {
      setTesting(false);
    }
  };
  return (
    <Panel>
      <Section title="Outgoing email" description="Order confirmations, status updates, password resets and admin alerts are sent through this mailbox.">
        <Switch checked={v.enabled} onChange={(enabled) => s.patch({ enabled })} label="Send emails" description={v.enabled ? "Emails are sent in the background and logged under Email log." : "Emails are skipped (and logged) until enabled."} />
        <div className="flex flex-wrap gap-2">{Object.entries(PRESETS).map(([name, p]) => <button key={name} onClick={() => s.patch(p)} className="rounded-full bg-stone-100 px-3 py-1.5 text-xs hover:bg-stone-200">{name}</button>)}</div>
        <div className="grid gap-4 sm:grid-cols-[1fr_120px_180px]">
          <Field label="SMTP host"><Input value={v.host} onChange={(e) => s.patch({ host: e.target.value })} placeholder="smtp.gmail.com" /></Field>
          <Field label="Port"><Input type="number" value={v.port} onChange={(e) => s.patch({ port: Number(e.target.value) })} /></Field>
          <Field label="Security"><Select value={v.security} onChange={(e) => s.patch({ security: e.target.value })}><option value="starttls">STARTTLS (587)</option><option value="ssl">SSL/TLS (465)</option><option value="auto">Auto</option><option value="none">None (25)</option></Select></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username"><Input value={v.username} onChange={(e) => s.patch({ username: e.target.value })} autoComplete="off" /></Field>
          <Field label="Password" hint={s.meta?.hasPassword ? "Saved and encrypted. Leave blank to keep it." : "For Gmail, use an App Password."}><Input type="password" value={v.password} onChange={(e) => s.patch({ password: e.target.value })} placeholder={s.meta?.hasPassword ? "•••••••• (unchanged)" : ""} autoComplete="new-password" /></Field>
        </div>
      </Section>
      <Section title="Sender">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From name"><Input value={v.fromName} onChange={(e) => s.patch({ fromName: e.target.value })} /></Field>
          <Field label="From email"><Input type="email" value={v.fromEmail} onChange={(e) => s.patch({ fromEmail: e.target.value })} /></Field>
          <Field label="Reply-to (optional)" className="sm:col-span-2"><Input type="email" value={v.replyTo} onChange={(e) => s.patch({ replyTo: e.target.value })} /></Field>
        </div>
      </Section>
      <Section title="Send a test" description="Checks the connection and sends a branded sample email.">
        <div className="flex gap-2"><Input type="email" value={to} onChange={(e) => setTo(e.target.value)} /><button className="btn btn-dark btn-sm shrink-0 rounded-xl!" onClick={test} disabled={testing || !to}>{testing ? <Spinner className="size-4" /> : <><Send className="size-4" /> Send test</>}</button></div>
        <ResultNote result={result} />
      </Section>
      <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
    </Panel>
  );
}

const TEMPLATE_LABELS: Record<string, string> = {
  order_placed: "Order received (customer)", order_confirmed: "Order confirmed", order_processing: "Order being packed", order_shipped: "Order shipped",
  order_delivered: "Order delivered", order_cancelled: "Order cancelled", order_returned: "Order returned", welcome: "Welcome (new account)", password_reset: "Password reset",
  admin_new_order: "New order alert (admin)", admin_contact: "Contact form alert (admin)", admin_low_stock: "Low stock alert (admin)",
};
interface Notifications { adminEmails: string; templates: Record<string, { enabled: boolean; subject: string; heading: string; intro: string }> }

function NotificationsTab() {
  const s = useSettings<Notifications>("notifications");
  const [open, setOpen] = useState<string | null>(null);
  if (!s.value) return <PageLoader />;
  const v = s.value;
  return (
    <Panel>
      <Section title="Admin alerts" description="Who gets new-order, contact and low-stock emails. Separate multiple addresses with commas.">
        <Field label="Admin email addresses"><Input value={v.adminEmails} onChange={(e) => s.patch({ adminEmails: e.target.value })} placeholder="owner@example.com, team@example.com" /></Field>
      </Section>
      <Section title="Email templates" description="Placeholders: {name} {order} {total} {status} {tracking} {courier} {store} {year}">
        <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
          {Object.keys(TEMPLATE_LABELS).map((key) => {
            const t = v.templates[key] ?? { enabled: true, subject: "", heading: "", intro: "" };
            const upd = (p: Partial<typeof t>) => s.patch({ templates: { ...v.templates, [key]: { ...t, ...p } } });
            return (
              <li key={key}>
                <div className="flex items-center gap-3 px-4 py-3">
                  <Mail className="size-4 text-stone-400" />
                  <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === key ? null : key)}>
                    <p className="text-sm font-medium">{TEMPLATE_LABELS[key]}</p>
                    <p className="truncate text-xs text-stone-500">{t.subject}</p>
                  </button>
                  <Switch ariaLabel={`Send the "${TEMPLATE_LABELS[key]}" email`} checked={t.enabled} onChange={(enabled) => upd({ enabled })} />
                </div>
                {open === key && (
                  <div className="space-y-3 border-t border-stone-100 bg-stone-50/60 p-4">
                    <Field label="Subject"><Input value={t.subject} onChange={(e) => upd({ subject: e.target.value })} /></Field>
                    <Field label="Heading"><Input value={t.heading} onChange={(e) => upd({ heading: e.target.value })} /></Field>
                    <Field label="Intro text"><Textarea rows={2} value={t.intro} onChange={(e) => upd({ intro: e.target.value })} /></Field>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>
      <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
    </Panel>
  );
}

interface Seo { metaTitle: string; titleSuffix: string; metaDescription: string; keywords: string; ogImageUrl: string; googleVerification: string; facebookDomainVerification: string; allowIndexing: boolean }

function SeoTab() {
  const s = useSettings<Seo>("seo");
  if (!s.value) return <PageLoader />;
  const v = s.value;
  return (
    <Panel>
      <Section title="Homepage listing" description="How your store appears on Google and when the homepage is shared.">
        <div className="rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-emerald-800">{location.host}</p>
          <p className="truncate text-lg text-[#1a0dab]">{v.metaTitle}</p>
          <p className="line-clamp-2 text-sm text-stone-600">{v.metaDescription}</p>
        </div>
        <Field label="Homepage title" hint={`${v.metaTitle.length}/60`}><Input value={v.metaTitle} onChange={(e) => s.patch({ metaTitle: e.target.value })} /></Field>
        <Field label="Meta description" hint={`${v.metaDescription.length}/160`}><Textarea rows={2} value={v.metaDescription} onChange={(e) => s.patch({ metaDescription: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title suffix" hint="Added after every page title"><Input value={v.titleSuffix} onChange={(e) => s.patch({ titleSuffix: e.target.value })} /></Field>
          <Field label="Keywords"><Input value={v.keywords} onChange={(e) => s.patch({ keywords: e.target.value })} /></Field>
        </div>
      </Section>
      <Section title="Social sharing image" description="Shown when your homepage is shared on Facebook, WhatsApp or Messenger. 1200 × 630px works best.">
        <ImageField value={v.ogImageUrl} onChange={(ogImageUrl) => s.patch({ ogImageUrl })} folder="branding" aspect="aspect-[1200/630] max-w-md" />
      </Section>
      <Section title="Verification & indexing">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Google Search Console code"><Input value={v.googleVerification} onChange={(e) => s.patch({ googleVerification: e.target.value })} placeholder="content value only" /></Field>
          <Field label="Facebook domain verification"><Input value={v.facebookDomainVerification} onChange={(e) => s.patch({ facebookDomainVerification: e.target.value })} /></Field>
        </div>
        <Switch checked={v.allowIndexing} onChange={(allowIndexing) => s.patch({ allowIndexing })} label="Allow search engines to index the store" description="Turn off while building a staging copy" />
        <p className="text-xs text-stone-500">Your sitemap is at <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="text-brand underline">/sitemap.xml</a> — submit it in Google Search Console.</p>
      </Section>
      <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
    </Panel>
  );
}

function IntegrationsTab() {
  const s = useSettings<{ facebookPixelId: string; ga4MeasurementId: string; gtmContainerId: string }>("integrations");
  if (!s.value) return <PageLoader />;
  const v = s.value;
  return (
    <Panel>
      <Section title="Meta (Facebook) Pixel" description="Tracks PageView, ViewContent, AddToCart, InitiateCheckout and Purchase for your Facebook & Instagram ads.">
        <Field label="Pixel ID" hint="Digits only, from Meta Events Manager"><Input value={v.facebookPixelId} onChange={(e) => s.patch({ facebookPixelId: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 123456789012345" /></Field>
      </Section>
      <Section title="Google Analytics 4" description="Sends page views and e-commerce events (view_item, add_to_cart, begin_checkout, purchase).">
        <Field label="Measurement ID"><Input value={v.ga4MeasurementId} onChange={(e) => s.patch({ ga4MeasurementId: e.target.value.toUpperCase() })} placeholder="G-XXXXXXXXXX" /></Field>
      </Section>
      <Section title="Google Tag Manager" description="Optional. E-commerce events are pushed to the dataLayer.">
        <Field label="Container ID"><Input value={v.gtmContainerId} onChange={(e) => s.patch({ gtmContainerId: e.target.value.toUpperCase() })} placeholder="GTM-XXXXXXX" /></Field>
      </Section>
      <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
    </Panel>
  );
}

function SocialTab() {
  const s = useSettings<Record<"facebook" | "instagram" | "tikTok" | "youTube" | "messenger", string>>("social");
  if (!s.value) return <PageLoader />;
  const v = s.value;
  const fields: [keyof typeof v, string, string][] = [["facebook", "Facebook page", "https://facebook.com/yourpage"], ["instagram", "Instagram", "https://instagram.com/yourbrand"], ["tikTok", "TikTok", "https://tiktok.com/@yourbrand"], ["youTube", "YouTube", "https://youtube.com/@yourbrand"], ["messenger", "Messenger link", "https://m.me/yourpage"]];
  return (
    <Panel>
      <Section title="Social profiles" description="Shown as icons in the footer, mobile menu, contact page and emails. Leave blank to hide.">
        {fields.map(([key, label, ph]) => <Field key={key} label={label}><Input value={v[key]} placeholder={ph} onChange={(e) => s.patch({ [key]: e.target.value })} /></Field>)}
      </Section>
      <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} />
    </Panel>
  );
}

// ───────────── delivery areas ─────────────

interface Zone { id?: number; name: string; description: string | null; rate: number; freeShippingThreshold: number | null; estimatedDays: string | null; sortOrder: number; isActive: boolean }

export function ShippingPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin", "zones"], queryFn: () => get<Zone[]>("/api/admin/shipping-zones") });
  const [edit, setEdit] = useState<Zone | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin", "zones"] }); qc.invalidateQueries({ queryKey: ["store"] }); };
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      if (edit.id) await put(`/api/admin/shipping-zones/${edit.id}`, edit);
      else await post("/api/admin/shipping-zones", edit);
      toast.success("Delivery area saved");
      setEdit(null);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AdminPage title="Delivery areas" description="Customers choose their area at checkout; the delivery charge is added automatically."
      actions={<button className="btn btn-primary btn-sm rounded-xl!" onClick={() => setEdit({ name: "", description: "", rate: 0, freeShippingThreshold: null, estimatedDays: "", sortOrder: data?.length ?? 0, isActive: true })}><Plus className="size-4" /> Add area</button>}>
      <DataTable rows={data} rowKey={(z) => z.id!} onRowClick={(z) => setEdit(z)}
        columns={[
          { key: "name", header: "Area", cell: (z) => <div><p className="font-medium">{z.name}</p>{z.description && <p className="max-w-md truncate text-xs text-stone-500">{z.description}</p>}</div> },
          { key: "rate", header: "Charge", cell: (z) => <span className="font-semibold tabular-nums">{money(z.rate)}</span> },
          { key: "free", header: "Free above", cell: (z) => z.freeShippingThreshold ? money(z.freeShippingThreshold) : <span className="text-stone-400">—</span> },
          { key: "eta", header: "Delivery time", cell: (z) => z.estimatedDays ?? "—" },
          { key: "state", header: "Status", cell: (z) => <span className={cn("chip", z.isActive ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-500")}>{z.isActive ? "Active" : "Off"}</span> },
          { key: "x", header: "", className: "text-right", cell: (z) => <button onClick={async (e) => { e.stopPropagation(); if (await confirm({ title: `Delete ${z.name}?`, danger: true, confirmLabel: "Delete" })) { await del(`/api/admin/shipping-zones/${z.id}`); refresh(); } }} className="rounded-lg p-2 text-stone-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete"><Trash2 className="size-4" /></button> },
        ]} />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit delivery area" : "New delivery area"}
        footer={<><button className="btn btn-outline btn-sm rounded-xl!" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={busy}>{busy ? <Spinner className="size-4" /> : "Save"}</button></>}>
        {edit && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" className="sm:col-span-2"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. Inside Dhaka" /></Field>
            <Field label="Covers" hint="Shown under the name at checkout" className="sm:col-span-2"><Input value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} placeholder="e.g. Ashulia, Savar, Keraniganj" /></Field>
            <Field label="Delivery charge"><Input inputMode="decimal" value={edit.rate} onChange={(e) => setEdit({ ...edit, rate: Number(e.target.value.replace(/[^\d.]/g, "")) })} /></Field>
            <Field label="Free delivery above" hint="Optional"><Input inputMode="decimal" value={edit.freeShippingThreshold ?? ""} onChange={(e) => setEdit({ ...edit, freeShippingThreshold: e.target.value ? Number(e.target.value) : null })} /></Field>
            <Field label="Estimated delivery"><Input value={edit.estimatedDays ?? ""} onChange={(e) => setEdit({ ...edit, estimatedDays: e.target.value })} placeholder="1–2 days" /></Field>
            <Field label="Sort order"><Input type="number" value={edit.sortOrder} onChange={(e) => setEdit({ ...edit, sortOrder: Number(e.target.value) })} /></Field>
            <Switch className="sm:col-span-2" checked={edit.isActive} onChange={(isActive) => setEdit({ ...edit, isActive })} label="Available at checkout" />
          </div>
        )}
      </Modal>
    </AdminPage>
  );
}

// ───────────── team ─────────────

interface Member { id?: number; name: string; email: string; phone?: string | null; role: string; isActive: boolean; lastLoginAt?: string | null; password?: string }

export function TeamPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data } = useQuery({ queryKey: ["admin", "team"], queryFn: () => get<Member[]>("/api/admin/team") });
  const [edit, setEdit] = useState<Member | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      if (edit.id) await put(`/api/admin/team/${edit.id}`, edit);
      else await post("/api/admin/team", edit);
      toast.success("Team member saved");
      setEdit(null);
      qc.invalidateQueries({ queryKey: ["admin", "team"] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const roles: Record<string, string> = { admin: "Full access, including settings and team", manager: "Everything except settings, team and logs", staff: "Orders, products, inventory, reviews and messages" };
  return (
    <AdminPage title="Team" description="People who can sign in to this admin panel."
      actions={<button className="btn btn-primary btn-sm rounded-xl!" onClick={() => setEdit({ name: "", email: "", role: "staff", isActive: true, password: "" })}><Plus className="size-4" /> Add member</button>}>
      <DataTable rows={data} rowKey={(m) => m.id!} onRowClick={(m) => setEdit({ ...m, password: "" })}
        columns={[
          { key: "name", header: "Member", cell: (m) => <div className="flex items-center gap-3"><Avatar name={m.name} /><div><p className="font-medium">{m.name}{m.id === user?.id && <span className="ml-2 text-xs text-stone-400">(you)</span>}</p><p className="text-xs text-stone-500">{m.email}</p></div></div> },
          { key: "role", header: "Role", cell: (m) => <span className="chip bg-blush capitalize text-brand">{m.role}</span> },
          { key: "state", header: "Status", cell: (m) => <span className={cn("chip", m.isActive ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-500")}>{m.isActive ? "Active" : "Disabled"}</span> },
          { key: "seen", header: "Last sign-in", cell: (m) => <span className="text-xs text-stone-500">{m.lastLoginAt ? relative(m.lastLoginAt) : "Never"}</span> },
          { key: "edit", header: "", className: "text-right", cell: () => <Pencil className="ml-auto size-4 text-stone-300" /> },
        ]} />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit team member" : "Add team member"}
        footer={<><button className="btn btn-outline btn-sm rounded-xl!" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary btn-sm rounded-xl!" onClick={save} disabled={busy}>{busy ? <Spinner className="size-4" /> : "Save"}</button></>}>
        {edit && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
              <Field label="Email or username"><Input autoCapitalize="none" spellCheck={false} value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            </div>
            <Field label="Role">
              <div className="space-y-2">
                {Object.entries(roles).map(([r, d]) => (
                  <label key={r} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3", edit.role === r ? "border-brand bg-blush/50" : "border-stone-200")}>
                    <input type="radio" className="mt-1 accent-[var(--cx-primary)]" checked={edit.role === r} onChange={() => setEdit({ ...edit, role: r })} />
                    <span><span className="block text-sm font-medium capitalize">{r}</span><span className="block text-xs text-stone-500">{d}</span></span>
                  </label>
                ))}
              </div>
            </Field>
            <Field label={edit.id ? "New password" : "Password"} hint={edit.id ? "Leave blank to keep the current password" : "At least 8 characters"}><Input type="password" value={edit.password ?? ""} onChange={(e) => setEdit({ ...edit, password: e.target.value })} autoComplete="new-password" /></Field>
            {edit.id && <Switch checked={edit.isActive} onChange={(isActive) => setEdit({ ...edit, isActive })} label="Active" description="Disabled members are signed out immediately" />}
          </div>
        )}
      </Modal>
    </AdminPage>
  );
}

// ───────────── logs ─────────────

export function EmailLogPage() {
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const { data, isFetching } = useQuery({ queryKey: ["admin", "email-logs", status, page], queryFn: () => get<Paged<{ id: number; to: string; subject: string; template: string | null; status: string; error: string | null; createdAt: string }>>("/api/admin/logs/email", { status, page }) });
  return (
    <AdminPage title="Email log" description="Every email the store tried to send — useful for checking SMTP problems.">
      <div className="mb-4"><FilterSelect label="Status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "all", label: "All" }, { value: "sent", label: "Sent" }, { value: "failed", label: "Failed" }, { value: "skipped", label: "Skipped" }]} /></div>
      <DataTable rows={data?.items} loading={isFetching} rowKey={(l) => l.id} empty="No emails yet."
        columns={[
          { key: "date", header: "When", cell: (l) => <span className="whitespace-nowrap text-xs text-stone-500">{dateTime(l.createdAt)}</span> },
          { key: "to", header: "To", cell: (l) => <span className="break-all text-sm">{l.to}</span> },
          { key: "subject", header: "Subject", cell: (l) => <div><p className="text-sm">{l.subject}</p>{l.template && <p className="text-xs text-stone-400">{l.template}</p>}</div> },
          { key: "status", header: "Status", cell: (l) => <div><StatusPill status={l.status} />{l.error && <p className="mt-1 max-w-xs text-xs text-rose-600">{l.error}</p>}</div> },
        ]} />
      {data && <Pager page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />}
    </AdminPage>
  );
}

export function ActivityLogPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { data, isFetching } = useQuery({ queryKey: ["admin", "activity", q, page], queryFn: () => get<Paged<{ id: number; userName: string | null; action: string; entity: string | null; entityId: string | null; details: string | null; ip: string | null; createdAt: string }>>("/api/admin/logs/activity", { q, page }) });
  return (
    <AdminPage title="Activity" description="An audit trail of changes made in the admin panel.">
      <SearchBox className="mb-4 w-full sm:w-80" value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search action, person or details…" />
      <DataTable rows={data?.items} loading={isFetching} rowKey={(l) => l.id} empty="No activity yet."
        columns={[
          { key: "date", header: "When", cell: (l) => <span className="whitespace-nowrap text-xs text-stone-500">{dateTime(l.createdAt)}</span> },
          { key: "who", header: "Who", cell: (l) => <span className="text-sm">{l.userName ?? "system"}</span> },
          { key: "action", header: "Action", cell: (l) => <span className="font-mono text-xs">{l.action}</span> },
          { key: "details", header: "Details", cell: (l) => <span className="text-sm text-stone-600">{l.details ?? (l.entity && `${l.entity} #${l.entityId}`)}</span> },
          { key: "ip", header: "IP", cell: (l) => <span className="font-mono text-xs text-stone-400">{l.ip}</span>, className: "hidden xl:table-cell" },
        ]} />
      {data && <Pager page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />}
    </AdminPage>
  );
}
