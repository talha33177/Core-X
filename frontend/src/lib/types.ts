export type Radius = "sharp" | "soft" | "round";

export interface Theme {
  primaryColor: string;
  primaryDarkColor: string;
  accentColor: string;
  blushColor: string;
  inkColor: string;
  headingFont: string;
  bodyFont: string;
  radius: Radius;
  productImageRatio: "1:1" | "4:5" | "3:4";
  petals: "off" | "light" | "medium" | "heavy";
  petalsScope: "hero" | "home" | "page";
  announcementEnabled: boolean;
  announcementMessages: string[];
  announcementBackground: string;
  announcementTextColor: string;
  showWhatsAppButton: boolean;
  showMobileTabBar: boolean;
}

export interface NavLink {
  label: string;
  url: string;
  type: "link" | "categories";
  highlight: boolean;
  children: NavLink[];
}

export interface FooterColumn {
  title: string;
  links: NavLink[];
}

export interface CategoryLite {
  id: number;
  name: string;
  slug: string;
  parentId: number | null;
  imageUrl: string | null;
  description: string | null;
  showInMenu: boolean;
  showOnHome: boolean;
  productCount: number;
}

export interface Zone {
  id: number;
  name: string;
  description: string | null;
  rate: number;
  freeShippingThreshold: number | null;
  estimatedDays: string | null;
}

export interface PaymentMethod {
  key: string;
  type: "cod" | "manual" | "gateway";
  /** Online gateway behind a "gateway" method. */
  provider?: "sslcommerz" | "bkash" | "";
  title: string;
  instructions: string;
  accountNumber: string;
  accountType: string;
  requireTransactionId: boolean;
  feePercent: number;
  ussdCode: string;
  logoUrl: string;
  qrImageUrl: string;
}

export interface Bootstrap {
  general: {
    storeName: string;
    tagline: string;
    logoUrl: string;
    logoLightUrl: string;
    faviconUrl: string;
    siteUrl: string;
    email: string;
    phone: string;
    address: string;
    businessHours: string;
    whatsApp: string;
    footerAbout: string;
    copyright: string;
    creditText: string;
    creditName: string;
    creditUrl: string;
    mapEmbedUrl: string;
  };
  theme: Theme;
  commerce: {
    country: string;
    currencyCode: string;
    currencySymbol: string;
    currencyPosition: "before" | "after";
    decimals: number;
    lowStockThreshold: number;
    showStockCount: boolean;
    guestCheckout: boolean;
    requireEmail: boolean;
    minOrderAmount: number;
    maxQuantityPerItem: number;
    enableReviews: boolean;
    allowGuestReviews: boolean;
    productNote: string;
    deliveryInfo: string;
    returnInfo: string;
    checkoutNote: string;
    verifyCodPhone: boolean;
  };
  payments: PaymentMethod[];
  seo: { metaTitle: string; titleSuffix: string; metaDescription: string; ogImageUrl: string };
  integrations: { facebookPixelId: string; ga4MeasurementId: string; gtmContainerId: string };
  social: { facebook: string; instagram: string; tikTok: string; youTube: string; messenger: string };
  navigation: { header: NavLink[]; footer: FooterColumn[] };
  categories: CategoryLite[];
  shippingZones: Zone[];
}

export interface Swatch {
  name: string;
  hex: string;
}

export interface CardVariant {
  id: number;
  size: string | null;
  color: string | null;
  available: boolean;
}

export interface ProductCard {
  id: number;
  name: string;
  slug: string;
  price: number;
  salePrice: number | null;
  finalPrice: number;
  image: string | null;
  hoverImage: string | null;
  category: string | null;
  categorySlug: string | null;
  badge: string | null;
  inStock: boolean;
  isNew: boolean;
  rating: number;
  ratingCount: number;
  colors: Swatch[];
  variants: CardVariant[];
}

export interface ProductDetail {
  id: number;
  name: string;
  slug: string;
  sku: string | null;
  shortDescription: string | null;
  description: string | null;
  price: number;
  salePrice: number | null;
  finalPrice: number;
  badge: string | null;
  gender: string | null;
  status: string;
  tags: string[];
  specs: { label: string; value: string }[];
  images: { id: number; url: string; thumbUrl: string | null; alt: string | null; colorId: number | null }[];
  colors: { id: number; name: string; hex: string }[];
  sizes: { id: number; name: string }[];
  variants: { id: number; colorId: number | null; sizeId: number | null; sku: string | null; price: number; available: boolean; stockLeft: number | null }[];
  inStock: boolean;
  isNew: boolean;
  rating: { average: number; count: number; breakdown: { star: number; count: number }[] };
  category: { id: number; name: string; slug: string; parent: { name: string; slug: string } | null } | null;
  sizeChart: { name: string; unit: string; columns: string[]; rows: string[][]; note: string | null; imageUrl: string | null } | null;
  seo: { title: string | null; description: string | null };
  related: ProductCard[];
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CartLine {
  variantId: number;
  productId: number;
  name: string;
  slug: string;
  image: string | null;
  size: string | null;
  color: string | null;
  sku: string | null;
  unitPrice: number;
  compareAtPrice: number | null;
  quantity: number;
  requestedQuantity: number;
  maxQuantity: number;
  available: boolean;
  message: string | null;
  lineTotal: number;
}

export interface Quote {
  lines: CartLine[];
  subtotal: number;
  discount: number;
  shippingFee: number;
  paymentFee: number;
  paymentFeePercent: number;
  total: number;
  zoneId: number | null;
  zoneName: string | null;
  freeShippingThreshold: number | null;
  couponCode: string | null;
  couponMessage: string | null;
  couponValid: boolean;
  freeShipping: boolean;
  hasIssues: boolean;
}

export interface OrderView {
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  paymentMethodTitle: string | null;
  paymentTrxId: string | null;
  paymentSender: string | null;
  accessKey: string | null;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  shippingAddress: string;
  shippingArea: string | null;
  shippingCity: string;
  shippingZoneName: string | null;
  notes: string | null;
  subtotal: number;
  discount: number;
  shippingFee: number;
  paymentFee: number;
  total: number;
  couponCode: string | null;
  courierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  items: { productName: string; productSlug: string | null; colorName: string | null; sizeName: string | null; imageUrl: string | null; unitPrice: number; quantity: number; lineTotal: number }[];
  events: { status: string | null; message: string; createdAt: string }[];
  payment: {
    key: string; title: string; accountNumber: string; accountType: string; instructions: string; logoUrl: string; qrImageUrl: string; ussdCode: string;
    awaitingPayment: boolean; canSubmit: boolean;
  } | null;
  online: { key: string; title: string; provider: string; canPay: boolean } | null;
  canCancel: boolean;
}

export interface Me {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  isTeam: boolean;
}

export interface Review {
  id: number;
  name: string;
  rating: number;
  title: string | null;
  body: string;
  isVerifiedPurchase: boolean;
  adminReply: string | null;
  createdAt: string;
}

export interface Banner {
  id: number;
  title: string | null;
  subtitle: string | null;
  eyebrow: string | null;
  ctaLabel: string | null;
  ctaLink: string | null;
  imageUrl: string;
  mobileImageUrl: string | null;
  align: "left" | "center" | "right";
  theme: "light" | "dark";
  overlay: number;
  placement: "hero" | "promo" | "details";
}

export interface HomeSectionData {
  id: string;
  type: string;
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  text?: string;
  imageUrl?: string;
  secondImageUrl?: string;
  ctaLabel?: string;
  ctaLink?: string;
  layout?: "carousel" | "grid";
  source?: string;
  items?: { icon: string; title: string; text: string }[];
  slides?: Banner[];
  products?: ProductCard[];
  categories?: { id: number; name: string; slug: string; imageUrl: string | null; bannerUrl: string | null; coverUrl: string | null; description: string | null; productCount: number }[];
  reviews?: (Review & { product: { name: string; slug: string } })[];
}
