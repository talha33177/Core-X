namespace CoreX.Api.Services;

public interface ISettingsGroup
{
    static abstract string Key { get; }
}

public sealed class GeneralSettings : ISettingsGroup
{
    public static string Key => "general";
    public string StoreName { get; set; } = "Core X";
    public string Tagline { get; set; } = "Apparels";
    public string LogoUrl { get; set; } = "";
    public string LogoLightUrl { get; set; } = "";
    public string FaviconUrl { get; set; } = "";
    public string SiteUrl { get; set; } = "";
    public string Email { get; set; } = "corex.apparels@gmail.com";
    public string Phone { get; set; } = "+880 1571-217088";
    public string Address { get; set; } = "Dhaka, Bangladesh";
    public string BusinessHours { get; set; } = "Every day, 10:00 AM – 10:00 PM";
    public string WhatsApp { get; set; } = "8801571217088";
    public string FooterAbout { get; set; } = "Redefining fashion by blending modern elegance with traditional craftsmanship. Timeless styles for the contemporary lifestyle.";
    public string Copyright { get; set; } = "© {year} Core X Apparels. All rights reserved.";
    public string CreditText { get; set; } = "Developed with ❤ by";
    public string CreditName { get; set; } = "Talha_Ahmed";
    public string CreditUrl { get; set; } = "https://talha.portfolio.bdcorex.com/";
    public string MapEmbedUrl { get; set; } = "";
}

public sealed class ThemeSettings : ISettingsGroup
{
    public static string Key => "theme";
    public string PrimaryColor { get; set; } = "#D1173D";
    public string PrimaryDarkColor { get; set; } = "#8C0F2A";
    public string AccentColor { get; set; } = "#F6B6C6";
    public string BlushColor { get; set; } = "#FFF5F7";
    public string InkColor { get; set; } = "#1D1517";
    public string HeadingFont { get; set; } = "Instrument Serif";
    public string BodyFont { get; set; } = "Instrument Sans";
    public string Radius { get; set; } = "soft";           // sharp | soft | round
    public string ProductImageRatio { get; set; } = "3:4"; // 1:1 | 4:5 | 3:4
    public string Petals { get; set; } = "light";          // off | light | medium | heavy
    public string PetalsScope { get; set; } = "home";      // hero | home (whole homepage) | page (every page)
    public bool AnnouncementEnabled { get; set; } = true;
    public List<string> AnnouncementMessages { get; set; } =
    [
        "Cash on Delivery all over Bangladesh",
        "Easy 7-day exchange on every order",
        "Premium fabrics · Honest prices",
    ];
    public string AnnouncementBackground { get; set; } = "#8C0F2A";
    public string AnnouncementTextColor { get; set; } = "#FFFFFF";
    public bool ShowWhatsAppButton { get; set; } = true;
    public bool ShowMobileTabBar { get; set; } = true;
}

public sealed class CommerceSettings : ISettingsGroup
{
    public static string Key => "commerce";
    public string Country { get; set; } = "BD";
    public string TimeZone { get; set; } = "Asia/Dhaka";
    public string CurrencyCode { get; set; } = "BDT";
    public string CurrencySymbol { get; set; } = "৳";
    public string CurrencyPosition { get; set; } = "before"; // before | after
    public int Decimals { get; set; }
    public string OrderPrefix { get; set; } = "CX";
    public int LowStockThreshold { get; set; } = 3;
    public bool ShowStockCount { get; set; } = true;
    public bool GuestCheckout { get; set; } = true;
    public bool RequireEmail { get; set; }
    public decimal MinOrderAmount { get; set; }
    public int MaxQuantityPerItem { get; set; } = 10;
    public bool EnableReviews { get; set; } = true;
    public bool AllowGuestReviews { get; set; } = true;
    public bool ReviewsRequireApproval { get; set; } = true;
    public bool AutoMarkCodPaidOnDelivery { get; set; } = true;
    /// <summary>Cash-on-delivery customers confirm their phone with an SMS code (cuts fake orders). Needs SMS.</summary>
    public bool VerifyCodPhone { get; set; }
    /// <summary>Customers with an earlier delivered order skip the SMS code.</summary>
    public bool TrustReturningCustomers { get; set; } = true;
    /// <summary>Online-payment orders still unpaid after this many minutes are cancelled and their stock released. 0 = never.</summary>
    public int UnpaidOnlineOrderMinutes { get; set; } = 60;
    public string ProductNote { get; set; } = "বি.দ্র.- লাইটিং/আলোর অবস্থা এবং স্ক্রিন ডিসপ্লের তারতম্যের কারণে রঙগুলি কিছুটা ভিন্ন দেখাতে পারে";
    public string DeliveryInfo { get; set; } = "Inside Dhaka: 1–2 working days. Outside Dhaka: 2–4 working days.";
    public string ReturnInfo { get; set; } = "Exchange within 7 days of delivery if the item is unused, unwashed and has its tags attached.";
    public string CheckoutNote { get; set; } = "Our team will call you to confirm the order before dispatch.";
}

public sealed class PaymentMethodConfig
{
    public string Key { get; set; } = "";
    public string Type { get; set; } = "manual";   // cod | manual | gateway
    /// <summary>Online gateway behind a "gateway" method: sslcommerz | bkash.</summary>
    public string Provider { get; set; } = "";
    /// <summary>Use the gateway's test system; no real money moves.</summary>
    public bool Sandbox { get; set; } = true;
    /// <summary>SSLCommerz Store ID, or bKash App Key.</summary>
    public string MerchantId { get; set; } = "";
    /// <summary>bKash API username (not used by SSLCommerz).</summary>
    public string MerchantUsername { get; set; } = "";
    /// <summary>SSLCommerz Store Password, or bKash App Secret. Stored encrypted; never sent to the storefront.</summary>
    public string MerchantSecret { get; set; } = "";
    /// <summary>bKash API password. Stored encrypted.</summary>
    public string MerchantPassword { get; set; } = "";
    public string Title { get; set; } = "";
    public string Instructions { get; set; } = "";
    public string AccountNumber { get; set; } = "";
    public string AccountType { get; set; } = "";   // Personal | Merchant | Agent
    /// <summary>Charge added to the order total, e.g. 1.85 to pass the wallet's cash-out fee on to the customer.</summary>
    public decimal FeePercent { get; set; }
    /// <summary>Dial code shown in the customer's step-by-step guide, e.g. *247# for bKash.</summary>
    public string UssdCode { get; set; } = "";
    public string LogoUrl { get; set; } = "";
    /// <summary>Optional QR code (e.g. the bKash "My QR") customers can scan from the wallet app.</summary>
    public string QrImageUrl { get; set; } = "";
    public bool RequireTransactionId { get; set; } = true;
    public bool Enabled { get; set; }
    public int SortOrder { get; set; }
}

public sealed class PaymentSettings : ISettingsGroup
{
    public static string Key => "payments";
    public List<PaymentMethodConfig> Methods { get; set; } =
    [
        new() { Key = "cod", Type = "cod", Title = "Cash on Delivery", Enabled = true, RequireTransactionId = false, SortOrder = 0,
                Instructions = "Pay in cash when the parcel reaches you. Please keep the exact amount ready." },
        new() { Key = "bkash", Type = "manual", Title = "bKash", AccountType = "Personal", FeePercent = 1.85m, UssdCode = "*247#", SortOrder = 1,
                Instructions = "Send Money the total amount to our bKash number, then enter your bKash number and the Transaction ID (TrxID). Your order is confirmed once we verify the payment." },
        new() { Key = "nagad", Type = "manual", Title = "Nagad", AccountType = "Personal", FeePercent = 1.30m, UssdCode = "*167#", SortOrder = 2,
                Instructions = "Send Money the total amount to our Nagad number, then enter your Nagad number and the Transaction ID." },
        new() { Key = "rocket", Type = "manual", Title = "Rocket", AccountType = "Personal", UssdCode = "*322#", SortOrder = 3,
                Instructions = "Send Money the total amount to our Rocket number, then enter your Rocket number and the Transaction ID." },
    ];

    /// <summary>Known wallets' dial codes, used when a saved method predates the field.</summary>
    public static string DefaultUssd(string key) => key switch { "bkash" => "*247#", "nagad" => "*167#", "rocket" => "*322#", "upay" => "*268#", _ => "" };
}

public sealed class SmtpSettings : ISettingsGroup
{
    public static string Key => "smtp";
    public bool Enabled { get; set; }
    public string Host { get; set; } = "";
    public int Port { get; set; } = 587;
    public string Security { get; set; } = "starttls"; // none | ssl | starttls | auto
    public string Username { get; set; } = "";
    /// <summary>Stored encrypted (ASP.NET Data Protection). Never returned to clients.</summary>
    public string Password { get; set; } = "";
    public string FromName { get; set; } = "Core X";
    public string FromEmail { get; set; } = "";
    public string ReplyTo { get; set; } = "";
}

public sealed class EmailTemplateConfig
{
    public bool Enabled { get; set; } = true;
    public string Subject { get; set; } = "";
    public string Heading { get; set; } = "";
    public string Intro { get; set; } = "";
}

public sealed class NotificationSettings : ISettingsGroup
{
    public static string Key => "notifications";
    public string AdminEmails { get; set; } = "";
    public Dictionary<string, EmailTemplateConfig> Templates { get; set; } = DefaultTemplates();

    public static Dictionary<string, EmailTemplateConfig> DefaultTemplates() => new()
    {
        ["order_placed"] = new() { Subject = "We received your order {order} 🌸", Heading = "Thank you, {name}!", Intro = "Your order has been placed successfully. We'll call you shortly to confirm it." },
        ["order_confirmed"] = new() { Subject = "Your order {order} is confirmed", Heading = "Order confirmed", Intro = "Good news — your order is confirmed and is being prepared with care." },
        ["order_processing"] = new() { Enabled = false, Subject = "Your order {order} is being packed", Heading = "Being packed", Intro = "We're packing your order right now." },
        ["order_shipped"] = new() { Subject = "Your order {order} is on the way 🚚", Heading = "It's on the way!", Intro = "Your parcel has been handed to the courier." },
        ["order_delivered"] = new() { Subject = "Your order {order} has been delivered", Heading = "Delivered — enjoy!", Intro = "Your order has been delivered. We hope you love it." },
        ["order_cancelled"] = new() { Subject = "Your order {order} was cancelled", Heading = "Order cancelled", Intro = "Your order has been cancelled. If this is unexpected, just reply to this email." },
        ["order_returned"] = new() { Enabled = false, Subject = "Return received for order {order}", Heading = "Return received", Intro = "We have received your return." },
        ["welcome"] = new() { Subject = "Welcome to {store} 🌸", Heading = "Welcome, {name}!", Intro = "Your account is ready. Track orders, save addresses and keep a wishlist — all in one place." },
        ["password_reset"] = new() { Subject = "Reset your {store} password", Heading = "Reset your password", Intro = "We received a request to reset your password. The link below is valid for 60 minutes." },
        ["admin_new_order"] = new() { Subject = "🛍 New order {order} — {total}", Heading = "New order received", Intro = "A new order has been placed on your store." },
        ["admin_contact"] = new() { Subject = "New message from {name}", Heading = "New contact message", Intro = "Someone sent a message through the contact form." },
        ["admin_low_stock"] = new() { Subject = "Low stock alert", Heading = "Low stock alert", Intro = "These items are running low after a recent order." },
    };
}

public sealed class SmsTemplateConfig
{
    public bool Enabled { get; set; } = true;
    public string Text { get; set; } = "";
}

public sealed class SmsSettings : ISettingsGroup
{
    public static string Key => "sms";
    public bool Enabled { get; set; }
    /// <summary>bulksmsbd | smsnetbd | custom</summary>
    public string Provider { get; set; } = "bulksmsbd";
    /// <summary>Stored encrypted. Never returned to clients.</summary>
    public string ApiKey { get; set; } = "";
    public string SenderId { get; set; } = "";
    /// <summary>Any other gateway: a URL with {to} {message} {apikey} {sender} placeholders.</summary>
    public string CustomUrl { get; set; } = "";
    public string CustomMethod { get; set; } = "GET"; // GET | POST
    /// <summary>Optional text the gateway's reply must contain for the SMS to count as sent.</summary>
    public string CustomSuccessText { get; set; } = "";
    /// <summary>Phones (comma separated) that get a text for every new order.</summary>
    public string AdminPhones { get; set; } = "";
    public Dictionary<string, SmsTemplateConfig> Templates { get; set; } = DefaultTemplates();

    public static Dictionary<string, SmsTemplateConfig> DefaultTemplates() => new()
    {
        ["order_placed"] = new() { Text = "{store}: Thank you {name}! Order {order} received, total {total}. We will call you to confirm." },
        ["order_confirmed"] = new() { Text = "{store}: Your order {order} is confirmed and is being prepared." },
        ["order_processing"] = new() { Enabled = false, Text = "{store}: Your order {order} is being packed." },
        ["order_shipped"] = new() { Text = "{store}: Order {order} is on the way with {courier}. Tracking: {tracking}. {cash}" },
        ["order_delivered"] = new() { Text = "{store}: Order {order} delivered. Thank you for shopping with us!" },
        ["order_cancelled"] = new() { Text = "{store}: Your order {order} has been cancelled. Questions? Call {phone}." },
        ["order_returned"] = new() { Enabled = false, Text = "{store}: We received the return for order {order}." },
        ["payment_received"] = new() { Text = "{store}: We received {paid} for order {order}. Thank you!" },
        ["payment_rejected"] = new() { Text = "{store}: We couldn't verify the payment for order {order}. Please check your order page or call {phone}." },
        ["admin_new_order"] = new() { Text = "New order {order}: {total} from {name} ({customer_phone})." },
        ["otp"] = new() { Text = "{code} is your {store} order code. It expires in 10 minutes." },
    };
}

public sealed class SteadfastConfig
{
    public bool Enabled { get; set; }
    public string ApiKey { get; set; } = "";
    /// <summary>Stored encrypted.</summary>
    public string SecretKey { get; set; } = "";
}

public sealed class PathaoConfig
{
    public bool Enabled { get; set; }
    public bool Sandbox { get; set; }
    public string ClientId { get; set; } = "";
    /// <summary>Stored encrypted.</summary>
    public string ClientSecret { get; set; } = "";
    public string Username { get; set; } = "";
    /// <summary>Stored encrypted.</summary>
    public string Password { get; set; } = "";
    public int StoreId { get; set; }
    public decimal ItemWeight { get; set; } = 0.5m;
}

public sealed class CourierSettings : ISettingsGroup
{
    public static string Key => "courier";
    public SteadfastConfig Steadfast { get; set; } = new();
    public PathaoConfig Pathao { get; set; } = new();
    /// <summary>Courier picked first in the booking dialog: steadfast | pathao.</summary>
    public string DefaultProvider { get; set; } = "steadfast";
    /// <summary>Mark the order shipped (and notify the customer) as soon as the parcel is booked.</summary>
    public bool MarkShippedOnBooking { get; set; } = true;
    /// <summary>Check booked parcels every hour and mark them delivered or returned automatically.</summary>
    public bool AutoSync { get; set; } = true;
    public string ItemDescription { get; set; } = "Clothing";
    public string DefaultNote { get; set; } = "";
}

public sealed class SeoSettings : ISettingsGroup
{
    public static string Key => "seo";
    public string MetaTitle { get; set; } = "Core X Apparels — Premium Panjabi & Menswear";
    public string TitleSuffix { get; set; } = " | Core X";
    public string MetaDescription { get; set; } = "CORE X — Redefining fashion by blending modern elegance with traditional craftsmanship. Premium Panjabi and menswear, delivered across Bangladesh.";
    public string Keywords { get; set; } = "panjabi, premium panjabi, menswear, bangladesh fashion, core x";
    public string OgImageUrl { get; set; } = "";
    public string GoogleVerification { get; set; } = "";
    public string FacebookDomainVerification { get; set; } = "";
    public bool AllowIndexing { get; set; } = true;
}

public sealed class IntegrationSettings : ISettingsGroup
{
    public static string Key => "integrations";
    public string FacebookPixelId { get; set; } = "";
    public string Ga4MeasurementId { get; set; } = "";
    public string GtmContainerId { get; set; } = "";
}

public sealed class SocialSettings : ISettingsGroup
{
    public static string Key => "social";
    public string Facebook { get; set; } = "https://www.facebook.com/bdcorex";
    public string Instagram { get; set; } = "https://www.instagram.com/bd_corex";
    public string TikTok { get; set; } = "";
    public string YouTube { get; set; } = "";
    public string Messenger { get; set; } = "";
}

public sealed class UspItem
{
    public string Icon { get; set; } = "truck";
    public string Title { get; set; } = "";
    public string Text { get; set; } = "";
}

public sealed class HomeSection
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    /// <summary>hero | usp | categories | products | promo | story | reviews | newsletter</summary>
    public string Type { get; set; } = "products";
    public bool Enabled { get; set; } = true;
    public string Eyebrow { get; set; } = "";
    public string Title { get; set; } = "";
    public string Subtitle { get; set; } = "";
    /// <summary>For product sections: new | featured | bestsellers | sale | category</summary>
    public string Source { get; set; } = "new";
    public int? CategoryId { get; set; }
    public int Limit { get; set; } = 8;
    public string Layout { get; set; } = "carousel"; // carousel | grid
    public string Text { get; set; } = "";
    public string ImageUrl { get; set; } = "";
    /// <summary>Optional second photo (the small one in the brand story collage).</summary>
    public string SecondImageUrl { get; set; } = "";
    public string CtaLabel { get; set; } = "";
    public string CtaLink { get; set; } = "";
    public List<UspItem> Items { get; set; } = [];
}

public sealed class HomepageSettings : ISettingsGroup
{
    public static string Key => "homepage";
    public List<HomeSection> Sections { get; set; } = Defaults();

    public static List<HomeSection> Defaults() =>
    [
        new() { Id = "hero", Type = "hero" },
        new() { Id = "usp", Type = "usp", Items =
            [
                new() { Icon = "truck", Title = "Nationwide delivery", Text = "Fast courier to all 64 districts" },
                new() { Icon = "banknote", Title = "Cash on delivery", Text = "Pay when your parcel arrives" },
                new() { Icon = "refresh", Title = "Easy exchange", Text = "7-day hassle-free exchange" },
                new() { Icon = "sparkles", Title = "Premium fabric", Text = "Carefully sourced, finely finished" },
            ] },
        new() { Id = "new", Type = "products", Source = "new", Eyebrow = "Just landed", Title = "New Arrivals", Limit = 4, Layout = "grid", CtaLabel = "View all", CtaLink = "/shop?sort=newest" },
        DetailsSection(),
        new() { Id = "best", Type = "products", Source = "bestsellers", Eyebrow = "Loved by many", Title = "Best Sellers", Limit = 4, Layout = "grid", CtaLabel = "Shop all", CtaLink = "/shop?sort=popular" },
        new() { Id = "categories", Type = "categories", Eyebrow = "Collections", Title = "Shop by Category" },
        new() { Id = "promo", Type = "promo" },
        new() { Id = "story", Type = "story", Eyebrow = "Our story", Title = "Where modern elegance meets tradition",
                Text = "Core X was born from a simple idea: everyday clothing should feel as special as the moments you wear it to. We choose breathable, premium fabrics, cut them for a clean modern fit and finish every piece with care — so you look sharp from morning prayers to evening celebrations.",
                CtaLabel = "About Core X", CtaLink = "/pages/about" },
        new() { Id = "reviews", Type = "reviews", Eyebrow = "Kind words", Title = "What our customers say" },
        new() { Id = "newsletter", Type = "newsletter", Title = "Join the Core X circle", Text = "Be first to hear about new drops, festive collections and members-only offers." },
    ];

    /// <summary>Close-up photos come from banners placed in "details"; the section hides itself when there are none.</summary>
    public static HomeSection DetailsSection() => new()
    {
        Id = "details", Type = "details", Eyebrow = "The details", Title = "Worth a closer look",
        Text = "Braided plackets, embroidered collars and metal buttons. Every Panjabi is finished to look as good up close as it does across the room.",
        CtaLabel = "Shop all Panjabi", CtaLink = "/shop",
    };
}

public sealed class NavLink
{
    public string Label { get; set; } = "";
    public string Url { get; set; } = "";
    /// <summary>link | categories (renders a category mega-menu)</summary>
    public string Type { get; set; } = "link";
    public bool Highlight { get; set; }
    public List<NavLink> Children { get; set; } = [];
}

public sealed class FooterColumn
{
    public string Title { get; set; } = "";
    public List<NavLink> Links { get; set; } = [];
}

public sealed class NavigationSettings : ISettingsGroup
{
    public static string Key => "navigation";
    public List<NavLink> Header { get; set; } =
    [
        new() { Label = "Shop", Url = "/shop", Type = "categories" },
        new() { Label = "New Arrivals", Url = "/shop?sort=newest" },
        new() { Label = "Panjabi", Url = "/category/panjabi" },
        new() { Label = "T-Shirt", Url = "/category/t-shirt" },
        new() { Label = "Sale", Url = "/shop?onSale=true", Highlight = true },
    ];
    public List<FooterColumn> Footer { get; set; } =
    [
        new() { Title = "Shop", Links =
            [
                new() { Label = "New Arrivals", Url = "/shop?sort=newest" },
                new() { Label = "Panjabi", Url = "/category/panjabi" },
                new() { Label = "T-Shirt", Url = "/category/t-shirt" },
                new() { Label = "Sale", Url = "/shop?onSale=true" },
            ] },
        new() { Title = "Customer Care", Links =
            [
                new() { Label = "Track Order", Url = "/track-order" },
                new() { Label = "Shipping Info", Url = "/pages/shipping" },
                new() { Label = "Returns & Exchanges", Url = "/pages/returns" },
                new() { Label = "Size Guide", Url = "/pages/size-guide" },
                new() { Label = "FAQ", Url = "/pages/faq" },
            ] },
        new() { Title = "Company", Links =
            [
                new() { Label = "About Us", Url = "/pages/about" },
                new() { Label = "Contact", Url = "/contact" },
                new() { Label = "Privacy Policy", Url = "/pages/privacy-policy" },
                new() { Label = "Terms & Conditions", Url = "/pages/terms" },
            ] },
    ];
}
