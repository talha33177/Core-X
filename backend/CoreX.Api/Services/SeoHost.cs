using System.Net;
using System.Text;
using System.Text.Json;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Services;

/// <summary>
/// Serves the React build (wwwroot/index.html) for every non-API route and injects per-page SEO:
/// title, description, Open Graph/Twitter tags, canonical URL, JSON-LD and the store bootstrap payload.
/// Crawlers (Google, Facebook, WhatsApp) therefore get real previews even though the app is an SPA.
/// </summary>
public sealed partial class SeoHost(IWebHostEnvironment env)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private string? _indexHtml;
    private DateTime _indexStamp;
    private readonly Lock _lock = new();

    private sealed record Meta(string Title, string Description, string? Image, string Type, string? JsonLd, int Status = 200, bool NoIndex = false, string? Extra = null);

    public async Task ServeAsync(HttpContext ctx)
    {
        var path = ctx.Request.Path.Value ?? "/";
        if (path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase) || path.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase) ||
            (Path.HasExtension(path) && !path.EndsWith(".html", StringComparison.OrdinalIgnoreCase)))
        {
            ctx.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        var html = LoadIndex();
        if (html is null)
        {
            ctx.Response.ContentType = "text/html; charset=utf-8";
            await ctx.Response.WriteAsync("""
                <!doctype html><meta charset="utf-8"><title>Core X API</title>
                <body style="font-family:system-ui;padding:40px;color:#1D1517">
                <h1 style="color:#D1173D">Core X API is running ✿</h1>
                <p>The storefront isn't built into <code>wwwroot</code> yet. During development run the React app:</p>
                <pre style="background:#FFF5F7;padding:16px;border-radius:8px">cd frontend &amp;&amp; npm run dev   →  http://localhost:5173</pre>
                <p>For production, <code>npm run build</code> outputs straight into this API's <code>wwwroot</code>.</p></body>
                """);
            return;
        }

        var sp = ctx.RequestServices;
        var settings = sp.GetRequiredService<SettingsService>();
        var db = sp.GetRequiredService<AppDbContext>();
        var general = await settings.GetAsync<GeneralSettings>();
        var seo = await settings.GetAsync<SeoSettings>();
        var theme = await settings.GetAsync<ThemeSettings>();
        var commerce = await settings.GetAsync<CommerceSettings>();
        var social = await settings.GetAsync<SocialSettings>();
        var baseUrl = (string.IsNullOrWhiteSpace(general.SiteUrl) ? $"{ctx.Request.Scheme}://{ctx.Request.Host}" : general.SiteUrl).TrimEnd('/');

        var meta = await ResolveAsync(path, db, general, seo, commerce, social, baseUrl);
        var boot = await sp.GetRequiredService<StoreBootstrapService>().GetAsync();

        var head = new StringBuilder();
        string Abs(string? url) => string.IsNullOrEmpty(url) ? "" : url.StartsWith("http", StringComparison.OrdinalIgnoreCase) ? url : baseUrl + url;
        string A(string? s) => WebUtility.HtmlEncode(s ?? "");
        string Social(string? url) =>
            string.IsNullOrEmpty(url) ? "" :
            url.StartsWith("/uploads/") && !url.EndsWith(".jpg") && !url.EndsWith(".png") ? $"{baseUrl}/og-image?src={Uri.EscapeDataString(url)}" : Abs(url);
        var image = Social(meta.Image ?? (string.IsNullOrEmpty(seo.OgImageUrl) ? general.LogoUrl : seo.OgImageUrl));
        var canonical = baseUrl + (path == "/" ? "" : path);

        head.Append($"<meta name=\"description\" content=\"{A(meta.Description)}\">");
        head.Append($"<link rel=\"canonical\" href=\"{A(canonical)}\">");
        head.Append($"<meta property=\"og:site_name\" content=\"{A(general.StoreName)}\">");
        head.Append($"<meta property=\"og:type\" content=\"{meta.Type}\">");
        head.Append($"<meta property=\"og:title\" content=\"{A(meta.Title)}\">");
        head.Append($"<meta property=\"og:description\" content=\"{A(meta.Description)}\">");
        head.Append($"<meta property=\"og:url\" content=\"{A(canonical)}\">");
        if (!string.IsNullOrEmpty(image)) head.Append($"<meta property=\"og:image\" content=\"{A(image)}\"><meta name=\"twitter:image\" content=\"{A(image)}\">");
        head.Append($"<meta name=\"twitter:card\" content=\"summary_large_image\"><meta name=\"twitter:title\" content=\"{A(meta.Title)}\">");
        head.Append($"<meta name=\"theme-color\" content=\"{A(theme.PrimaryColor)}\">");
        if (!string.IsNullOrWhiteSpace(seo.Keywords)) head.Append($"<meta name=\"keywords\" content=\"{A(seo.Keywords)}\">");
        if (!string.IsNullOrWhiteSpace(seo.GoogleVerification)) head.Append($"<meta name=\"google-site-verification\" content=\"{A(seo.GoogleVerification)}\">");
        if (!string.IsNullOrWhiteSpace(seo.FacebookDomainVerification)) head.Append($"<meta name=\"facebook-domain-verification\" content=\"{A(seo.FacebookDomainVerification)}\">");
        if (meta.NoIndex || !seo.AllowIndexing) head.Append("<meta name=\"robots\" content=\"noindex,nofollow\">");
        if (!string.IsNullOrEmpty(general.FaviconUrl)) head.Append($"<link rel=\"icon\" href=\"{A(general.FaviconUrl)}\"><link rel=\"apple-touch-icon\" href=\"{A(general.FaviconUrl)}\">");
        if (meta.Extra is not null) head.Append(meta.Extra);
        if (meta.JsonLd is not null) head.Append($"<script type=\"application/ld+json\">{meta.JsonLd.Replace("<", "\\u003c")}</script>");
        head.Append($"<style>:root{{--cx-primary:{CssColor(theme.PrimaryColor)};--cx-primary-dark:{CssColor(theme.PrimaryDarkColor)};--cx-accent:{CssColor(theme.AccentColor)};--cx-blush:{CssColor(theme.BlushColor)};--cx-ink:{CssColor(theme.InkColor)}}}</style>");
        head.Append($"<script>window.__COREX_BOOT__={JsonSerializer.Serialize(boot, Json).Replace("<", "\\u003c")}</script>");

        var output = TitleTag().Replace(html, $"<title>{A(meta.Title)}</title>", 1);
        output = output.Contains("<!--corex:head-->") ? output.Replace("<!--corex:head-->", head.ToString()) : output.Replace("</head>", head + "</head>");

        ctx.Response.StatusCode = meta.Status;
        ctx.Response.ContentType = "text/html; charset=utf-8";
        ctx.Response.Headers.CacheControl = "no-cache";
        await ctx.Response.WriteAsync(output);
    }

    private static string CssColor(string? c) =>
        !string.IsNullOrEmpty(c) && c.Length <= 9 && c.StartsWith('#') && c.Skip(1).All(Uri.IsHexDigit) ? c : "#000000";

    private async Task<Meta> ResolveAsync(string path, AppDbContext db, GeneralSettings general, SeoSettings seo, CommerceSettings commerce, SocialSettings social, string baseUrl)
    {
        string T(string title) => title + seo.TitleSuffix;
        var segments = path.Trim('/').Split('/', StringSplitOptions.RemoveEmptyEntries);
        var noIndexRoots = new[] { "admin", "account", "checkout", "cart", "order", "login", "register", "forgot-password", "reset-password", "wishlist" };
        if (segments.Length > 0 && noIndexRoots.Contains(segments[0]))
            return new Meta(T(Pretty(segments[0])), seo.MetaDescription, null, "website", null, NoIndex: true);

        if (segments.Length == 2 && segments[0] == "product")
        {
            var slug = segments[1];
            var legacyId = int.TryParse(slug, out var parsedId) ? parsedId : (int?)null; // old links: /product/14
            var p = await db.Products.AsNoTracking().Where(x => (x.Slug == slug || x.Id == legacyId) && x.Status == ProductStatus.Active)
                .Select(x => new
                {
                    x.Slug, x.Name, x.SeoTitle, x.SeoDescription, x.ShortDescription, x.Description, x.FinalPrice, x.Sku, x.RatingAverage, x.RatingCount,
                    x.ManualStockOut, x.TrackInventory, x.AllowBackorder, x.TotalStock,
                    Images = x.Images.OrderBy(i => i.SortOrder).Select(i => i.Url).Take(4).ToList(),
                    Category = x.Category != null ? x.Category.Name : null,
                })
                .FirstOrDefaultAsync();
            if (p is null) return new Meta(T("Product not found"), seo.MetaDescription, null, "website", null, 404, true);

            var desc = Text.Truncate(p.SeoDescription ?? p.ShortDescription ?? Text.StripHtml(p.Description), 160);
            var inStock = !p.ManualStockOut && (!p.TrackInventory || p.AllowBackorder || p.TotalStock > 0);
            var url = $"{baseUrl}/product/{p.Slug}";
            var ld = new Dictionary<string, object?>
            {
                ["@context"] = "https://schema.org",
                ["@type"] = "Product",
                ["name"] = p.Name,
                ["image"] = p.Images.Select(i => i.StartsWith("http") ? i : baseUrl + i).ToList(),
                ["description"] = desc,
                ["sku"] = p.Sku,
                ["category"] = p.Category,
                ["brand"] = new Dictionary<string, object> { ["@type"] = "Brand", ["name"] = general.StoreName },
                ["offers"] = new Dictionary<string, object?>
                {
                    ["@type"] = "Offer",
                    ["url"] = url,
                    ["priceCurrency"] = commerce.CurrencyCode,
                    ["price"] = p.FinalPrice.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture),
                    ["availability"] = inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                    ["itemCondition"] = "https://schema.org/NewCondition",
                },
            };
            if (p.RatingCount > 0)
                ld["aggregateRating"] = new Dictionary<string, object> { ["@type"] = "AggregateRating", ["ratingValue"] = Math.Round(p.RatingAverage, 1), ["reviewCount"] = p.RatingCount };
            var priceMeta = $"<meta property=\"product:price:amount\" content=\"{p.FinalPrice:0.##}\"><meta property=\"product:price:currency\" content=\"{commerce.CurrencyCode}\">";
            return new Meta(T(p.SeoTitle ?? p.Name), desc, p.Images.FirstOrDefault(), "product", JsonSerializer.Serialize(ld, Json), Extra: priceMeta);
        }

        if (segments.Length == 2 && segments[0] == "category")
        {
            var slug = segments[1];
            var c = await db.Categories.AsNoTracking().Where(x => x.Slug == slug && x.IsActive)
                .Select(x => new { x.Name, x.SeoTitle, x.SeoDescription, x.Description, Image = x.BannerUrl ?? x.ImageUrl }).FirstOrDefaultAsync();
            if (c is null) return new Meta(T("Collection not found"), seo.MetaDescription, null, "website", null, 404, true);
            return new Meta(T(c.SeoTitle ?? c.Name), Text.Truncate(c.SeoDescription ?? c.Description ?? $"Shop {c.Name} at {general.StoreName}.", 160), c.Image, "website", null);
        }

        if (segments.Length == 2 && segments[0] == "pages")
        {
            var slug = segments[1];
            var pg = await db.Pages.AsNoTracking().Where(x => x.Slug == slug && x.IsPublished)
                .Select(x => new { x.Title, x.SeoTitle, x.SeoDescription, x.Content }).FirstOrDefaultAsync();
            if (pg is null) return new Meta(T("Page not found"), seo.MetaDescription, null, "website", null, 404, true);
            return new Meta(T(pg.SeoTitle ?? pg.Title), Text.Truncate(pg.SeoDescription ?? Text.StripHtml(pg.Content), 160), null, "article", null);
        }

        if (segments.Length == 0)
        {
            var sameAs = new[] { social.Facebook, social.Instagram, social.TikTok, social.YouTube }.Where(s => !string.IsNullOrWhiteSpace(s)).ToList();
            var org = new Dictionary<string, object?>
            {
                ["@context"] = "https://schema.org",
                ["@type"] = "Organization",
                ["name"] = general.StoreName,
                ["url"] = baseUrl,
                ["logo"] = string.IsNullOrEmpty(general.LogoUrl) ? null : (general.LogoUrl.StartsWith("http") ? general.LogoUrl : baseUrl + general.LogoUrl),
                ["sameAs"] = sameAs,
            };
            return new Meta(seo.MetaTitle, seo.MetaDescription, null, "website", JsonSerializer.Serialize(org, Json));
        }

        var known = new Dictionary<string, string>
        {
            ["shop"] = "Shop all", ["track-order"] = "Track your order", ["contact"] = "Contact us", ["search"] = "Search",
        };
        return known.TryGetValue(segments[0], out var label)
            ? new Meta(T(label), seo.MetaDescription, null, "website", null)
            : new Meta(T("Page not found"), seo.MetaDescription, null, "website", null, 404, true);
    }

    private static string Pretty(string segment) =>
        System.Globalization.CultureInfo.InvariantCulture.TextInfo.ToTitleCase(segment.Replace('-', ' '));

    private string? LoadIndex()
    {
        var path = Path.Combine(env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot"), "index.html");
        if (!File.Exists(path)) return null;
        var stamp = File.GetLastWriteTimeUtc(path);
        lock (_lock)
        {
            if (_indexHtml is null || stamp != _indexStamp)
            {
                _indexHtml = File.ReadAllText(path);
                _indexStamp = stamp;
            }
            return _indexHtml;
        }
    }

    [System.Text.RegularExpressions.GeneratedRegex("<title>.*?</title>", System.Text.RegularExpressions.RegexOptions.Singleline)]
    private static partial System.Text.RegularExpressions.Regex TitleTag();

    public static async Task<string> SitemapAsync(HttpContext ctx)
    {
        var sp = ctx.RequestServices;
        var db = sp.GetRequiredService<AppDbContext>();
        var general = await sp.GetRequiredService<SettingsService>().GetAsync<GeneralSettings>();
        var baseUrl = (string.IsNullOrWhiteSpace(general.SiteUrl) ? $"{ctx.Request.Scheme}://{ctx.Request.Host}" : general.SiteUrl).TrimEnd('/');
        var sb = new StringBuilder("""<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">""");
        void Url(string loc, DateTime? mod = null, string freq = "weekly", string priority = "0.6") =>
            sb.Append($"<url><loc>{WebUtility.HtmlEncode(baseUrl + loc)}</loc>{(mod is null ? "" : $"<lastmod>{mod:yyyy-MM-dd}</lastmod>")}<changefreq>{freq}</changefreq><priority>{priority}</priority></url>");

        Url("/", null, "daily", "1.0");
        Url("/shop", null, "daily", "0.9");
        foreach (var c in await db.Categories.AsNoTracking().Where(c => c.IsActive).Select(c => new { c.Slug, c.UpdatedAt }).ToListAsync())
            Url($"/category/{c.Slug}", c.UpdatedAt, "weekly", "0.8");
        foreach (var p in await db.Products.AsNoTracking().Where(p => p.Status == ProductStatus.Active).Select(p => new { p.Slug, p.UpdatedAt }).ToListAsync())
            Url($"/product/{p.Slug}", p.UpdatedAt, "weekly", "0.8");
        foreach (var pg in await db.Pages.AsNoTracking().Where(p => p.IsPublished).Select(p => new { p.Slug, p.UpdatedAt }).ToListAsync())
            Url($"/pages/{pg.Slug}", pg.UpdatedAt, "monthly", "0.4");
        Url("/contact", null, "monthly", "0.4");
        sb.Append("</urlset>");
        return sb.ToString();
    }

    public static async Task<string> RobotsAsync(HttpContext ctx)
    {
        var sp = ctx.RequestServices;
        var settings = sp.GetRequiredService<SettingsService>();
        var seo = await settings.GetAsync<SeoSettings>();
        var general = await settings.GetAsync<GeneralSettings>();
        var baseUrl = (string.IsNullOrWhiteSpace(general.SiteUrl) ? $"{ctx.Request.Scheme}://{ctx.Request.Host}" : general.SiteUrl).TrimEnd('/');
        if (!seo.AllowIndexing) return "User-agent: *\nDisallow: /\n";
        return $"User-agent: *\nDisallow: /admin\nDisallow: /account\nDisallow: /checkout\nDisallow: /cart\nDisallow: /order/\nDisallow: /api/\nAllow: /\n\nSitemap: {baseUrl}/sitemap.xml\n";
    }
}
