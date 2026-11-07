/* Meta Pixel, GA4 and Google Tag Manager — enabled only when IDs are set in Admin → Settings → Integrations. */

type Cfg = { facebookPixelId?: string; ga4MeasurementId?: string; gtmContainerId?: string };
type AnyFn = (...args: unknown[]) => void;

declare global {
  interface Window {
    fbq?: AnyFn & { queue?: unknown[]; loaded?: boolean; version?: string; push?: AnyFn; callMethod?: AnyFn };
    _fbq?: unknown;
    dataLayer?: unknown[];
    gtag?: AnyFn;
  }
}

let cfg: Cfg = {};
let currencyCode = "BDT";
let started = false;

function script(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

export function initAnalytics(config: Cfg, currency: string) {
  currencyCode = currency;
  if (started) return;
  // Keep test visits on this computer out of the store's real Pixel and Tag Manager numbers.
  if (["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) return;
  cfg = config;
  started = true;

  const pixel = config.facebookPixelId?.trim();
  if (pixel && /^\d{5,20}$/.test(pixel)) {
    const fbq = function (...args: unknown[]) {
      const f = window.fbq!;
      if (f.callMethod) f.callMethod(...args);
      else f.queue!.push(args);
    } as NonNullable<Window["fbq"]>;
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.push = fbq;
    window.fbq = fbq;
    window._fbq = fbq;
    script("https://connect.facebook.net/en_US/fbevents.js");
    window.fbq("init", pixel);
  }

  const ga = config.ga4MeasurementId?.trim();
  if (ga && /^G-[A-Z0-9]+$/i.test(ga)) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function (...args: unknown[]) {
      window.dataLayer!.push(args);
    };
    window.gtag("js", new Date());
    window.gtag("config", ga, { send_page_view: false });
    script(`https://www.googletagmanager.com/gtag/js?id=${ga}`);
  }

  const gtm = config.gtmContainerId?.trim();
  if (gtm && /^GTM-[A-Z0-9]+$/i.test(gtm)) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    script(`https://www.googletagmanager.com/gtm.js?id=${gtm}`);
  }
}

function fb(event: string, data?: Record<string, unknown>) {
  window.fbq?.("track", event, data);
}
function ga(event: string, data?: Record<string, unknown>) {
  window.gtag?.("event", event, data);
}
function layer(event: string, data?: Record<string, unknown>) {
  if (cfg.gtmContainerId) window.dataLayer?.push({ event, ...data });
}

export interface TrackItem {
  id: number | string;
  name: string;
  price: number;
  quantity?: number;
  category?: string | null;
}

const gaItems = (items: TrackItem[]) =>
  items.map((i) => ({ item_id: String(i.id), item_name: i.name, price: i.price, quantity: i.quantity ?? 1, item_category: i.category ?? undefined }));

export const track = {
  pageView(path: string) {
    fb("PageView");
    ga("page_view", { page_path: path, page_location: location.href, page_title: document.title });
    layer("page_view", { page_path: path });
  },
  viewItem(item: TrackItem) {
    fb("ViewContent", { content_ids: [String(item.id)], content_name: item.name, content_type: "product", value: item.price, currency: currencyCode });
    ga("view_item", { currency: currencyCode, value: item.price, items: gaItems([item]) });
    layer("view_item", { ecommerce: { currency: currencyCode, value: item.price, items: gaItems([item]) } });
  },
  addToCart(item: TrackItem) {
    const value = item.price * (item.quantity ?? 1);
    fb("AddToCart", { content_ids: [String(item.id)], content_name: item.name, content_type: "product", value, currency: currencyCode });
    ga("add_to_cart", { currency: currencyCode, value, items: gaItems([item]) });
    layer("add_to_cart", { ecommerce: { currency: currencyCode, value, items: gaItems([item]) } });
  },
  beginCheckout(value: number, items: TrackItem[]) {
    fb("InitiateCheckout", { value, currency: currencyCode, num_items: items.reduce((s, i) => s + (i.quantity ?? 1), 0), content_ids: items.map((i) => String(i.id)) });
    ga("begin_checkout", { currency: currencyCode, value, items: gaItems(items) });
    layer("begin_checkout", { ecommerce: { currency: currencyCode, value, items: gaItems(items) } });
  },
  purchase(orderNumber: string, value: number, items: TrackItem[]) {
    fb("Purchase", { value, currency: currencyCode, content_ids: items.map((i) => String(i.id)), content_type: "product", num_items: items.length });
    ga("purchase", { transaction_id: orderNumber, currency: currencyCode, value, items: gaItems(items) });
    layer("purchase", { ecommerce: { transaction_id: orderNumber, currency: currencyCode, value, items: gaItems(items) } });
  },
  search(term: string) {
    fb("Search", { search_string: term });
    ga("search", { search_term: term });
  },
  lead() {
    fb("Lead");
    ga("generate_lead");
  },
};

/** Online orders count as a purchase only once paid; checkout parks the details here for the order page. */
export const PENDING_PURCHASE_KEY = "corex.pending-purchase";
