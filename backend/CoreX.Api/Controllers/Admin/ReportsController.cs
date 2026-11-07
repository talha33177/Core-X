using System.Text;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers.Admin;

[ApiController]
[Authorize(Policy = Policies.Manager)]
[Route("api/admin/reports")]
public class ReportsController(AppDbContext db, SettingsService settings) : ControllerBase
{
    [HttpGet("sales")]
    public async Task<IActionResult> Sales([FromQuery] DateTime? from, [FromQuery] DateTime? to, [FromQuery] string group = "day", CancellationToken ct = default)
    {
        var data = await BuildAsync(from, to, group, ct);
        return Ok(data);
    }

    [HttpGet("sales/export")]
    public async Task<IActionResult> Export([FromQuery] DateTime? from, [FromQuery] DateTime? to, [FromQuery] string group = "day", CancellationToken ct = default)
    {
        var data = await BuildAsync(from, to, group, ct);
        var csv = CsvWriter.Build(["Period", "Orders", "Units", "Gross sales", "Discounts", "Delivery", "Net revenue", "Cost of goods", "Gross profit"],
            data.Rows.Select(r => new object?[] { r.Period, r.Orders, r.Units, r.Gross, r.Discounts, r.Shipping, r.Revenue, r.Cost, r.Profit }));
        return File(Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(csv)).ToArray(), "text/csv", $"sales-{DateTime.UtcNow:yyyyMMdd}.csv");
    }

    public sealed record Row(string Period, int Orders, int Units, decimal Gross, decimal Discounts, decimal Shipping, decimal Revenue, decimal Cost, decimal Profit);

    public sealed record Report(
        string From, string To, string Group, IReadOnlyList<Row> Rows, Row Totals,
        object ByProduct, object ByCategory, object ByPayment, object ByZone, object ByStatus);

    private async Task<Report> BuildAsync(DateTime? from, DateTime? to, string group, CancellationToken ct)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var tz = TimeZones.Find(commerce.TimeZone);
        var todayLocal = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz).Date;
        var fromLocal = (from?.Date ?? todayLocal.AddDays(-29));
        var toLocal = (to?.Date ?? todayLocal);
        if (toLocal < fromLocal) (fromLocal, toLocal) = (toLocal, fromLocal);
        var fromUtc = TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(fromLocal, DateTimeKind.Unspecified), tz);
        var toUtc = TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(toLocal.AddDays(1), DateTimeKind.Unspecified), tz);

        var orders = await db.Orders.AsNoTracking()
            .Where(o => o.CreatedAt >= fromUtc && o.CreatedAt < toUtc)
            .Select(o => new
            {
                o.Id, o.CreatedAt, o.Status, o.PaymentMethod, o.PaymentMethodTitle, o.Total, o.Discount, o.ShippingFee, o.ShippingZoneName,
                Items = o.Items.Select(i => new { i.ProductId, i.ProductName, i.Quantity, i.LineTotal, i.CostPrice }).ToList(),
            })
            .AsSplitQuery()
            .ToListAsync(ct);

        var valid = orders.Where(o => !OrderStatus.IsReleased(o.Status)).ToList();
        string Key(DateTime utc)
        {
            var local = TimeZoneInfo.ConvertTimeFromUtc(utc, tz);
            return group switch { "month" => local.ToString("yyyy-MM"), "week" => local.AddDays(-(((int)local.DayOfWeek + 1) % 7)).ToString("yyyy-MM-dd"), _ => local.ToString("yyyy-MM-dd") };
        }

        var rows = valid.GroupBy(o => Key(o.CreatedAt)).OrderBy(g => g.Key).Select(g =>
        {
            var gross = g.Sum(o => o.Items.Sum(i => i.LineTotal));
            var discounts = g.Sum(o => o.Discount);
            var shipping = g.Sum(o => o.ShippingFee);
            var cost = g.Sum(o => o.Items.Sum(i => i.CostPrice * i.Quantity));
            return new Row(g.Key, g.Count(), g.Sum(o => o.Items.Sum(i => i.Quantity)), gross, discounts, shipping, g.Sum(o => o.Total), cost, gross - discounts - cost);
        }).ToList();

        var totals = new Row("Total", rows.Sum(r => r.Orders), rows.Sum(r => r.Units), rows.Sum(r => r.Gross), rows.Sum(r => r.Discounts),
            rows.Sum(r => r.Shipping), rows.Sum(r => r.Revenue), rows.Sum(r => r.Cost), rows.Sum(r => r.Profit));

        var items = valid.SelectMany(o => o.Items).ToList();
        var productIds = items.Where(i => i.ProductId != null).Select(i => i.ProductId!.Value).Distinct().ToList();
        var productCategories = await db.Products.AsNoTracking().Where(p => productIds.Contains(p.Id))
            .Select(p => new { p.Id, Category = p.Category != null ? p.Category.Name : "Uncategorised" }).ToDictionaryAsync(p => p.Id, p => p.Category, ct);

        var byProduct = items.GroupBy(i => new { i.ProductId, i.ProductName })
            .Select(g => new { productId = g.Key.ProductId, name = g.Key.ProductName, units = g.Sum(i => i.Quantity), revenue = g.Sum(i => i.LineTotal), profit = g.Sum(i => i.LineTotal - i.CostPrice * i.Quantity) })
            .OrderByDescending(x => x.revenue).Take(50).ToList();
        var byCategory = items.GroupBy(i => i.ProductId is int pid && productCategories.TryGetValue(pid, out var c) ? c : "Uncategorised")
            .Select(g => new { name = g.Key, units = g.Sum(i => i.Quantity), revenue = g.Sum(i => i.LineTotal) })
            .OrderByDescending(x => x.revenue).ToList();
        var byPayment = valid.GroupBy(o => o.PaymentMethodTitle ?? o.PaymentMethod)
            .Select(g => new { name = g.Key, orders = g.Count(), revenue = g.Sum(o => o.Total) }).OrderByDescending(x => x.revenue).ToList();
        var byZone = valid.GroupBy(o => o.ShippingZoneName ?? "—")
            .Select(g => new { name = g.Key, orders = g.Count(), revenue = g.Sum(o => o.Total) }).OrderByDescending(x => x.orders).ToList();
        var byStatus = orders.GroupBy(o => o.Status).Select(g => new { status = g.Key, orders = g.Count(), value = g.Sum(o => o.Total) }).ToList();

        return new Report(fromLocal.ToString("yyyy-MM-dd"), toLocal.ToString("yyyy-MM-dd"), group, rows, totals, byProduct, byCategory, byPayment, byZone, byStatus);
    }
}
