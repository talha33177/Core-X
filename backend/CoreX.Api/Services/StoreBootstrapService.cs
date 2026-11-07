using CoreX.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace CoreX.Api.Services;

/// <summary>
/// Everything the storefront needs on first paint (branding, theme, currency, menus, categories,
/// delivery zones, payment methods). Secrets (SMTP, notification recipients) are never included.
/// </summary>
public sealed class StoreBootstrapService(AppDbContext db, SettingsService settings, IMemoryCache cache)
{
    public const string CacheKey = "store:bootstrap";

    public static void Invalidate(IMemoryCache cache) => cache.Remove(CacheKey);

    public async Task<object> GetAsync(CancellationToken ct = default)
    {
        if (cache.TryGetValue(CacheKey, out object? cached) && cached is not null) return cached;

        var general = await settings.GetAsync<GeneralSettings>(ct);
        var theme = await settings.GetAsync<ThemeSettings>(ct);
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var payments = await settings.GetAsync<PaymentSettings>(ct);
        var seo = await settings.GetAsync<SeoSettings>(ct);
        var integrations = await settings.GetAsync<IntegrationSettings>(ct);
        var social = await settings.GetAsync<SocialSettings>(ct);
        var navigation = await settings.GetAsync<NavigationSettings>(ct);

        var categories = await db.Categories.AsNoTracking()
            .Where(c => c.IsActive)
            .OrderBy(c => c.SortOrder).ThenBy(c => c.Name)
            .Select(c => new
            {
                c.Id, c.Name, c.Slug, c.ParentId, c.ImageUrl, c.Description, c.ShowInMenu, c.ShowOnHome,
                ProductCount = c.Products.Count(p => p.Status == ProductStatus.Active),
            })
            .ToListAsync(ct);

        var zones = await db.ShippingZones.AsNoTracking()
            .Where(z => z.IsActive).OrderBy(z => z.SortOrder)
            .Select(z => new { z.Id, z.Name, z.Description, z.Rate, z.FreeShippingThreshold, z.EstimatedDays })
            .ToListAsync(ct);

        var payload = new
        {
            general = new
            {
                general.StoreName, general.Tagline, general.LogoUrl, general.LogoLightUrl, general.FaviconUrl, general.SiteUrl,
                general.Email, general.Phone, general.Address, general.BusinessHours, general.WhatsApp, general.FooterAbout,
                general.Copyright, general.CreditText, general.CreditName, general.CreditUrl, general.MapEmbedUrl,
            },
            theme,
            commerce = new
            {
                commerce.Country, commerce.CurrencyCode, commerce.CurrencySymbol, commerce.CurrencyPosition, commerce.Decimals,
                commerce.LowStockThreshold, commerce.ShowStockCount, commerce.GuestCheckout, commerce.RequireEmail,
                commerce.MinOrderAmount, commerce.MaxQuantityPerItem, commerce.EnableReviews, commerce.AllowGuestReviews,
                commerce.ProductNote, commerce.DeliveryInfo, commerce.ReturnInfo, commerce.CheckoutNote, commerce.VerifyCodPhone,
            },
            // Gateway credentials stay on the server; only what the checkout needs to draw the option is sent.
            payments = payments.Methods.Where(m => m.Enabled && (m.Type != "gateway" || PaymentGateways.IsConfigured(m))).OrderBy(m => m.SortOrder).Select(m => new
            {
                m.Key, m.Type, m.Provider, m.Title, m.Instructions, m.AccountNumber, m.AccountType, m.RequireTransactionId,
                m.FeePercent, m.LogoUrl, m.QrImageUrl,
                ussdCode = string.IsNullOrWhiteSpace(m.UssdCode) ? PaymentSettings.DefaultUssd(m.Key) : m.UssdCode,
            }),
            seo = new { seo.MetaTitle, seo.TitleSuffix, seo.MetaDescription, seo.OgImageUrl },
            integrations,
            social,
            navigation,
            categories,
            shippingZones = zones,
        };

        cache.Set(CacheKey, (object)payload, TimeSpan.FromMinutes(5));
        return payload;
    }
}
