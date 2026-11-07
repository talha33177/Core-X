using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers.Admin;

[ApiController]
[Authorize(Policy = Policies.Staff)]
[Route("api/admin/dashboard")]
public class DashboardController(AppDbContext db, SettingsService settings) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] int days = 30, CancellationToken ct = default)
    {
        days = Math.Clamp(days, 1, 365);
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var tz = TimeZones.Find(commerce.TimeZone);
        var todayLocal = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz).Date;
        var fromLocal = todayLocal.AddDays(-(days - 1));
        var fromUtc = TimeZoneInfo.ConvertTimeToUtc(fromLocal, tz);
        var prevFromUtc = TimeZoneInfo.ConvertTimeToUtc(fromLocal.AddDays(-days), tz);

        var orders = await db.Orders.AsNoTracking()
            .Where(o => o.CreatedAt >= prevFromUtc)
            .Select(o => new OrderStat(
                o.Id, o.CreatedAt, o.Total, o.Discount, o.Status,
                o.Items.Sum(i => (decimal?)(i.CostPrice * i.Quantity)) ?? 0,
                o.Items.Sum(i => (decimal?)i.LineTotal) ?? 0,
                o.Items.Sum(i => (int?)i.Quantity) ?? 0))
            .ToListAsync(ct);

        var current = orders.Where(o => o.CreatedAt >= fromUtc).ToList();
        var previous = orders.Where(o => o.CreatedAt < fromUtc).ToList();
        static bool Counts(string status) => !OrderStatus.IsReleased(status);

        static object Kpis(IEnumerable<OrderStat> list)
        {
            var valid = list.Where(o => Counts(o.Status)).ToList();
            var revenue = valid.Sum(o => o.Total);
            var profit = valid.Sum(o => o.ItemsRevenue - o.Discount - o.Cost);
            var count = valid.Count;
            return new { revenue, orders = count, aov = count == 0 ? 0 : Math.Round(revenue / count, 2), profit, units = valid.Sum(o => o.Units) };
        }

        var newCustomers = await db.Users.CountAsync(u => u.Role == Roles.Customer && u.CreatedAt >= fromUtc, ct);
        var prevCustomers = await db.Users.CountAsync(u => u.Role == Roles.Customer && u.CreatedAt >= prevFromUtc && u.CreatedAt < fromUtc, ct);

        var series = Enumerable.Range(0, days).Select(i =>
        {
            var day = fromLocal.AddDays(i);
            var dayOrders = current.Where(o => TimeZoneInfo.ConvertTimeFromUtc(o.CreatedAt, tz).Date == day && Counts(o.Status)).ToList();
            return new { date = day.ToString("yyyy-MM-dd"), revenue = dayOrders.Sum(o => o.Total), orders = dayOrders.Count };
        }).ToList();

        var byStatus = current.GroupBy(o => o.Status).Select(g => new { status = g.Key, count = g.Count() }).OrderByDescending(x => x.count).ToList();

        var currentIds = current.Where(o => Counts(o.Status)).Select(o => o.Id).ToList();
        var topProducts = await db.OrderItems.AsNoTracking()
            .Where(i => currentIds.Contains(i.OrderId))
            .GroupBy(i => new { i.ProductId, i.ProductName })
            .Select(g => new { g.Key.ProductId, name = g.Key.ProductName, units = g.Sum(i => i.Quantity), revenue = g.Sum(i => i.LineTotal), image = g.Max(i => i.ImageUrl) })
            .OrderByDescending(x => x.units).Take(6).ToListAsync(ct);

        var lowStock = await db.ProductVariants.AsNoTracking()
            .Where(v => v.IsActive && v.Product.TrackInventory && !v.Product.AllowBackorder && v.Product.Status == ProductStatus.Active && v.Stock <= commerce.LowStockThreshold)
            .OrderBy(v => v.Stock).Take(8)
            .Select(v => new
            {
                v.Id, v.ProductId, product = v.Product.Name, v.Stock,
                variant = (v.Color != null ? v.Color.Name : "") + (v.Color != null && v.Size != null ? " / " : "") + (v.Size != null ? v.Size.Name : ""),
                image = v.Product.Images.OrderBy(i => i.SortOrder).Select(i => i.ThumbUrl ?? i.Url).FirstOrDefault(),
            })
            .ToListAsync(ct);

        var recent = await db.Orders.AsNoTracking().OrderByDescending(o => o.CreatedAt).Take(8)
            .Select(o => new { o.Id, o.OrderNumber, o.CustomerName, o.Total, o.Status, o.PaymentStatus, o.CreatedAt })
            .ToListAsync(ct);

        var todo = new
        {
            pendingOrders = await db.Orders.CountAsync(o => o.Status == OrderStatus.Pending, ct),
            paymentsToVerify = await db.Orders.CountAsync(o => o.PaymentStatus == PaymentStatus.Pending, ct),
            pendingReviews = await db.Reviews.CountAsync(r => r.Status == ReviewStatus.Pending, ct),
            unreadMessages = await db.ContactMessages.CountAsync(m => !m.IsRead, ct),
            lowStock = await db.ProductVariants.CountAsync(v => v.IsActive && v.Product.TrackInventory && !v.Product.AllowBackorder && v.Product.Status == ProductStatus.Active && v.Stock <= commerce.LowStockThreshold, ct),
        };

        return Ok(new
        {
            days,
            current = Kpis(current),
            previous = Kpis(previous),
            customers = new { current = newCustomers, previous = prevCustomers },
            series, byStatus, topProducts, lowStock, recent, todo,
        });
    }

    /// <summary>Small counts for the admin sidebar badges plus the newest order (polled for new-order alerts, so kept cheap).</summary>
    [HttpGet("badges")]
    public async Task<IActionResult> Badges(CancellationToken ct) => Ok(new
    {
        pendingOrders = await db.Orders.CountAsync(o => o.Status == OrderStatus.Pending, ct),
        paymentsToVerify = await db.Orders.CountAsync(o => o.PaymentStatus == PaymentStatus.Pending, ct),
        pendingReviews = await db.Reviews.CountAsync(r => r.Status == ReviewStatus.Pending, ct),
        unreadMessages = await db.ContactMessages.CountAsync(m => !m.IsRead, ct),
        latestOrder = await db.Orders.AsNoTracking().OrderByDescending(o => o.Id)
            .Select(o => new { o.Id, o.OrderNumber, o.CustomerName, o.Total, o.Source }).FirstOrDefaultAsync(ct),
    });

    /// <summary>Getting-started checklist for a fresh store. Each item links to the page that completes it.</summary>
    [HttpGet("setup")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Setup(CancellationToken ct)
    {
        var general = await settings.GetAsync<GeneralSettings>(ct);
        var smtp = await settings.GetAsync<SmtpSettings>(ct);
        var notify = await settings.GetAsync<NotificationSettings>(ct);
        var payments = await settings.GetAsync<PaymentSettings>(ct);
        var integrations = await settings.GetAsync<IntegrationSettings>(ct);
        var sms = await settings.GetAsync<SmsSettings>(ct);
        var courier = await settings.GetAsync<CourierSettings>(ct);

        // Seed artwork is all created in the first minutes; anything uploaded later is a real photo.
        var firstMedia = await db.MediaFiles.MinAsync(m => (DateTime?)m.CreatedAt, ct) ?? DateTime.UtcNow;
        var seedCutoff = firstMedia.AddMinutes(15);
        var needPhotos = await db.Products.CountAsync(p => p.Status == ProductStatus.Active &&
            !p.Images.Any(i => db.MediaFiles.Any(m => m.Url == i.Url && m.CreatedAt > seedCutoff)), ct);
        var defaultAdmin = await db.Users.AnyAsync(u => u.Role == Roles.Admin && u.IsActive && u.Email.EndsWith("@corex.local"), ct);
        var wallets = payments.Methods.Where(m => m.Type == "manual").ToList();

        var items = new[]
        {
            Item("logo", "Upload your logo", "Shown in the header, emails and invoices.", !string.IsNullOrWhiteSpace(general.LogoUrl), "/admin/settings/general"),
            Item("siteUrl", "Set your website address", "Used in emails, the sitemap and link previews.", !string.IsNullOrWhiteSpace(general.SiteUrl), "/admin/settings/general"),
            Item("photos", "Add real product photos", needPhotos == 0 ? "Every product has a real photo." : $"{needPhotos} product{(needPhotos == 1 ? "" : "s")} still show placeholder artwork.", needPhotos == 0, "/admin/products"),
            Item("wallet", "Turn on bKash / Nagad", "Add your wallet number so customers can Send Money at checkout.", wallets.Any(m => m.Enabled && !string.IsNullOrWhiteSpace(m.AccountNumber)), "/admin/settings/payments"),
            Item("smtp", "Connect your email", "Order confirmations are emailed through your mailbox (SMTP).", smtp.Enabled && !string.IsNullOrWhiteSpace(smtp.Host), "/admin/settings/email"),
            Item("alerts", "Choose who gets new-order emails", "Add your email so you hear about every order.", !string.IsNullOrWhiteSpace(notify.AdminEmails), "/admin/settings/notifications"),
            Item("sms", "Turn on SMS updates", "Most customers don't give an email — texts keep them informed.", sms.Enabled, "/admin/settings/sms"),
            Item("courier", "Connect your courier", "Book Steadfast or Pathao parcels in one click; delivery status updates itself.",
                CourierService.IsConfigured(courier, "steadfast") || CourierService.IsConfigured(courier, "pathao"), "/admin/settings/courier"),
            Item("pixel", "Connect your Facebook Pixel", "Measure your Facebook and Instagram ads.", !string.IsNullOrWhiteSpace(integrations.FacebookPixelId), "/admin/settings/integrations"),
            Item("admin", "Use your own admin email", "Replace the starter admin login with your real email and a new password.", !defaultAdmin, "/admin/team"),
        };
        return Ok(new { items, done = items.Count(i => i.Done), total = items.Length });

        static SetupItem Item(string key, string title, string text, bool done, string link) => new(key, title, text, done, link);
    }

    private sealed record SetupItem(string Key, string Title, string Text, bool Done, string Link);

    /// <summary>Global admin search (Ctrl + K): orders by number/phone/name/TrxID, products by name/SKU, customers.</summary>
    [HttpGet("~/api/admin/search")]
    public async Task<IActionResult> Search([FromQuery] string? q, CancellationToken ct)
    {
        var term = (q ?? "").Trim().TrimStart('#');
        if (term.Length < 2) return Ok(new { orders = Array.Empty<object>(), products = Array.Empty<object>(), customers = Array.Empty<object>() });

        var orders = await db.Orders.AsNoTracking()
            .Where(o => o.OrderNumber.Contains(term) || o.CustomerPhone.Contains(term) || o.CustomerName.Contains(term) ||
                        (o.PaymentTrxId != null && o.PaymentTrxId.Contains(term)) || (o.TrackingNumber != null && o.TrackingNumber.Contains(term)))
            .OrderByDescending(o => o.CreatedAt).Take(6)
            .Select(o => new { o.Id, o.OrderNumber, o.CustomerName, o.CustomerPhone, o.Total, o.Status, o.PaymentStatus, o.CreatedAt })
            .ToListAsync(ct);
        var products = await db.Products.AsNoTracking()
            .Where(p => p.Name.Contains(term) || (p.Sku != null && p.Sku.Contains(term)) || p.Variants.Any(v => v.Sku != null && v.Sku.Contains(term)))
            .OrderBy(p => p.Name).Take(6)
            .Select(p => new { p.Id, p.Name, p.Sku, p.Status, p.FinalPrice, p.TotalStock, image = p.Images.OrderBy(i => i.SortOrder).Select(i => i.ThumbUrl ?? i.Url).FirstOrDefault() })
            .ToListAsync(ct);
        var customers = User.IsInRole(Roles.Staff) ? [] : await db.Users.AsNoTracking()
            .Where(u => u.Role == Roles.Customer && (u.Name.Contains(term) || u.Email.Contains(term) || (u.Phone != null && u.Phone.Contains(term))))
            .OrderBy(u => u.Name).Take(5)
            .Select(u => new { u.Id, u.Name, u.Email, u.Phone })
            .ToListAsync(ct);
        return Ok(new { orders, products, customers });
    }

    private sealed record OrderStat(int Id, DateTime CreatedAt, decimal Total, decimal Discount, string Status, decimal Cost, decimal ItemsRevenue, int Units);
}

public static class TimeZones
{
    public static TimeZoneInfo Find(string? id)
    {
        foreach (var candidate in new[] { id, "Asia/Dhaka", "Bangladesh Standard Time" })
        {
            if (string.IsNullOrWhiteSpace(candidate)) continue;
            try { return TimeZoneInfo.FindSystemTimeZoneById(candidate); }
            catch (TimeZoneNotFoundException) { }
            catch (InvalidTimeZoneException) { }
        }
        return TimeZoneInfo.Utc;
    }
}
