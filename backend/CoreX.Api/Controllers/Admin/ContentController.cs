using System.ComponentModel.DataAnnotations;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace CoreX.Api.Controllers.Admin;

[ApiController]
[Authorize(Policy = Policies.Manager)]
[Route("api/admin")]
public class ContentController(AppDbContext db, HtmlCleaner html, ActivityLogger activity, IMemoryCache cache) : ControllerBase
{
    // ───────────── coupons ─────────────

    [HttpGet("coupons")]
    public async Task<IActionResult> Coupons(CancellationToken ct) =>
        Ok(await db.Coupons.AsNoTracking().OrderByDescending(c => c.CreatedAt).ToListAsync(ct));

    public sealed class CouponInput
    {
        [Required, MaxLength(40), RegularExpression("^[A-Za-z0-9_-]+$", ErrorMessage = "Use letters, numbers, dashes or underscores only.")]
        public string Code { get; set; } = "";
        [MaxLength(300)] public string? Description { get; set; }
        [Required] public string Type { get; set; } = CouponType.Percent;
        [Range(0, 100000000)] public decimal Value { get; set; }
        [Range(0, 100000000)] public decimal? MinOrderAmount { get; set; }
        [Range(0, 100000000)] public decimal? MaxDiscount { get; set; }
        [Range(1, 1000000)] public int? UsageLimit { get; set; }
        [Range(1, 1000)] public int? PerCustomerLimit { get; set; }
        public DateTime? StartsAt { get; set; }
        public DateTime? EndsAt { get; set; }
        public bool IsActive { get; set; } = true;
    }

    [HttpPost("coupons")]
    public async Task<IActionResult> CreateCoupon(CouponInput input, CancellationToken ct)
    {
        var coupon = new Coupon();
        await ApplyCouponAsync(coupon, input, ct);
        db.Coupons.Add(coupon);
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("coupon.created", "coupon", coupon.Id, coupon.Code);
        return Ok(new { coupon.Id });
    }

    [HttpPut("coupons/{id:int}")]
    public async Task<IActionResult> UpdateCoupon(int id, CouponInput input, CancellationToken ct)
    {
        var coupon = await db.Coupons.FirstOrDefaultAsync(c => c.Id == id, ct) ?? throw new AppException("Coupon not found.", 404);
        await ApplyCouponAsync(coupon, input, ct);
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("coupon.updated", "coupon", id, coupon.Code);
        return Ok(new { coupon.Id });
    }

    private async Task ApplyCouponAsync(Coupon c, CouponInput input, CancellationToken ct)
    {
        if (!CouponType.All.Contains(input.Type)) throw new AppException("Unknown coupon type.");
        if (input.Type == CouponType.Percent && (input.Value <= 0 || input.Value > 100)) throw new AppException("Percentage must be between 1 and 100.");
        if (input.Type == CouponType.Fixed && input.Value <= 0) throw new AppException("Enter a discount amount.");
        if (input.StartsAt is DateTime s && input.EndsAt is DateTime e && e <= s) throw new AppException("The end date must be after the start date.");
        var code = input.Code.Trim().ToUpperInvariant();
        if (await db.Coupons.AnyAsync(x => x.Code == code && x.Id != c.Id, ct)) throw new AppException("This coupon code already exists.");
        c.Code = code;
        c.Description = input.Description?.Trim();
        c.Type = input.Type;
        c.Value = input.Type == CouponType.FreeShipping ? 0 : input.Value;
        c.MinOrderAmount = input.MinOrderAmount is > 0 ? input.MinOrderAmount : null;
        c.MaxDiscount = input.MaxDiscount is > 0 ? input.MaxDiscount : null;
        c.UsageLimit = input.UsageLimit;
        c.PerCustomerLimit = input.PerCustomerLimit;
        c.StartsAt = input.StartsAt?.ToUniversalTime();
        c.EndsAt = input.EndsAt?.ToUniversalTime();
        c.IsActive = input.IsActive;
        c.UpdatedAt = DateTime.UtcNow;
    }

    [HttpDelete("coupons/{id:int}")]
    public async Task<IActionResult> DeleteCoupon(int id, CancellationToken ct)
    {
        await db.Coupons.Where(c => c.Id == id).ExecuteDeleteAsync(ct);
        await activity.LogAsync("coupon.deleted", "coupon", id);
        return Ok(new { ok = true });
    }

    // ───────────── shipping zones ─────────────

    [HttpGet("shipping-zones")]
    public async Task<IActionResult> Zones(CancellationToken ct) =>
        Ok(await db.ShippingZones.AsNoTracking().OrderBy(z => z.SortOrder).ThenBy(z => z.Id).ToListAsync(ct));

    public sealed class ZoneInput
    {
        [Required, MaxLength(120)] public string Name { get; set; } = "";
        [MaxLength(300)] public string? Description { get; set; }
        [Range(0, 1000000)] public decimal Rate { get; set; }
        [Range(0, 100000000)] public decimal? FreeShippingThreshold { get; set; }
        [MaxLength(60)] public string? EstimatedDays { get; set; }
        public int SortOrder { get; set; }
        public bool IsActive { get; set; } = true;
    }

    [HttpPost("shipping-zones")]
    public async Task<IActionResult> CreateZone(ZoneInput input, CancellationToken ct)
    {
        var zone = new ShippingZone();
        ApplyZone(zone, input);
        db.ShippingZones.Add(zone);
        await db.SaveChangesAsync(ct);
        StoreBootstrapService.Invalidate(cache);
        await activity.LogAsync("shipping.created", "zone", zone.Id, zone.Name);
        return Ok(new { zone.Id });
    }

    [HttpPut("shipping-zones/{id:int}")]
    public async Task<IActionResult> UpdateZone(int id, ZoneInput input, CancellationToken ct)
    {
        var zone = await db.ShippingZones.FirstOrDefaultAsync(z => z.Id == id, ct) ?? throw new AppException("Delivery area not found.", 404);
        ApplyZone(zone, input);
        await db.SaveChangesAsync(ct);
        StoreBootstrapService.Invalidate(cache);
        await activity.LogAsync("shipping.updated", "zone", id, zone.Name);
        return Ok(new { zone.Id });
    }

    private static void ApplyZone(ShippingZone z, ZoneInput input)
    {
        z.Name = input.Name.Trim();
        z.Description = input.Description?.Trim();
        z.Rate = input.Rate;
        z.FreeShippingThreshold = input.FreeShippingThreshold is > 0 ? input.FreeShippingThreshold : null;
        z.EstimatedDays = input.EstimatedDays?.Trim();
        z.SortOrder = input.SortOrder;
        z.IsActive = input.IsActive;
    }

    [HttpDelete("shipping-zones/{id:int}")]
    public async Task<IActionResult> DeleteZone(int id, CancellationToken ct)
    {
        await db.ShippingZones.Where(z => z.Id == id).ExecuteDeleteAsync(ct);
        StoreBootstrapService.Invalidate(cache);
        return Ok(new { ok = true });
    }

    // ───────────── banners ─────────────

    [HttpGet("banners")]
    public async Task<IActionResult> Banners(CancellationToken ct) =>
        Ok(await db.Banners.AsNoTracking().OrderBy(b => b.Placement).ThenBy(b => b.SortOrder).ThenBy(b => b.Id).ToListAsync(ct));

    public sealed class BannerInput
    {
        [MaxLength(200)] public string? Title { get; set; }
        [MaxLength(400)] public string? Subtitle { get; set; }
        [MaxLength(80)] public string? Eyebrow { get; set; }
        [MaxLength(60)] public string? CtaLabel { get; set; }
        [MaxLength(500)] public string? CtaLink { get; set; }
        [Required, MaxLength(500)] public string ImageUrl { get; set; } = "";
        [MaxLength(500)] public string? MobileImageUrl { get; set; }
        public string Align { get; set; } = "left";
        public string Theme { get; set; } = "dark";
        [Range(0, 90)] public int Overlay { get; set; }
        public string Placement { get; set; } = "hero";
        public int SortOrder { get; set; }
        public bool IsActive { get; set; } = true;
        public DateTime? StartsAt { get; set; }
        public DateTime? EndsAt { get; set; }
    }

    [HttpPost("banners")]
    public async Task<IActionResult> CreateBanner(BannerInput input, CancellationToken ct)
    {
        var banner = new Banner();
        ApplyBanner(banner, input);
        db.Banners.Add(banner);
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("banner.created", "banner", banner.Id, banner.Title);
        return Ok(new { banner.Id });
    }

    [HttpPut("banners/{id:int}")]
    public async Task<IActionResult> UpdateBanner(int id, BannerInput input, CancellationToken ct)
    {
        var banner = await db.Banners.FirstOrDefaultAsync(b => b.Id == id, ct) ?? throw new AppException("Banner not found.", 404);
        ApplyBanner(banner, input);
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("banner.updated", "banner", id, banner.Title);
        return Ok(new { banner.Id });
    }

    private static void ApplyBanner(Banner b, BannerInput input)
    {
        b.Title = input.Title?.Trim();
        b.Subtitle = input.Subtitle?.Trim();
        b.Eyebrow = input.Eyebrow?.Trim();
        b.CtaLabel = input.CtaLabel?.Trim();
        b.CtaLink = input.CtaLink?.Trim();
        b.ImageUrl = input.ImageUrl;
        b.MobileImageUrl = string.IsNullOrWhiteSpace(input.MobileImageUrl) ? null : input.MobileImageUrl;
        b.Align = input.Align is "left" or "center" or "right" ? input.Align : "left";
        b.Theme = input.Theme is "light" or "dark" ? input.Theme : "dark";
        b.Overlay = input.Overlay;
        b.Placement = input.Placement is "hero" or "promo" or "details" ? input.Placement : "hero";
        b.SortOrder = input.SortOrder;
        b.IsActive = input.IsActive;
        b.StartsAt = input.StartsAt?.ToUniversalTime();
        b.EndsAt = input.EndsAt?.ToUniversalTime();
        b.UpdatedAt = DateTime.UtcNow;
    }

    [HttpDelete("banners/{id:int}")]
    public async Task<IActionResult> DeleteBanner(int id, CancellationToken ct)
    {
        await db.Banners.Where(b => b.Id == id).ExecuteDeleteAsync(ct);
        return Ok(new { ok = true });
    }

    public sealed class ReorderItem
    {
        public int Id { get; set; }
        public int SortOrder { get; set; }
    }

    [HttpPut("banners/reorder")]
    public async Task<IActionResult> ReorderBanners(List<ReorderItem> items, CancellationToken ct)
    {
        foreach (var item in items)
            await db.Banners.Where(b => b.Id == item.Id).ExecuteUpdateAsync(s => s.SetProperty(b => b.SortOrder, item.SortOrder), ct);
        return Ok(new { ok = true });
    }

    // ───────────── pages ─────────────

    [HttpGet("pages")]
    public async Task<IActionResult> Pages(CancellationToken ct) =>
        Ok(await db.Pages.AsNoTracking().OrderBy(p => p.Title)
            .Select(p => new { p.Id, p.Title, p.Slug, p.IsPublished, p.UpdatedAt }).ToListAsync(ct));

    [HttpGet("pages/{id:int}")]
    public async Task<IActionResult> GetPage(int id, CancellationToken ct)
    {
        var page = await db.Pages.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
        return page is null ? NotFound(new { error = "Page not found." }) : Ok(page);
    }

    public sealed class PageInput
    {
        [Required, MaxLength(200)] public string Title { get; set; } = "";
        [MaxLength(140)] public string? Slug { get; set; }
        public string Content { get; set; } = "";
        public bool IsPublished { get; set; } = true;
        [MaxLength(200)] public string? SeoTitle { get; set; }
        [MaxLength(400)] public string? SeoDescription { get; set; }
    }

    [HttpPost("pages")]
    public async Task<IActionResult> CreatePage(PageInput input, CancellationToken ct)
    {
        var page = new Page();
        await ApplyPageAsync(page, input, ct);
        db.Pages.Add(page);
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("page.created", "page", page.Id, page.Title);
        return Ok(new { page.Id, page.Slug });
    }

    [HttpPut("pages/{id:int}")]
    public async Task<IActionResult> UpdatePage(int id, PageInput input, CancellationToken ct)
    {
        var page = await db.Pages.FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new AppException("Page not found.", 404);
        await ApplyPageAsync(page, input, ct);
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("page.updated", "page", id, page.Title);
        return Ok(new { page.Id, page.Slug });
    }

    private async Task ApplyPageAsync(Page page, PageInput input, CancellationToken ct)
    {
        var slug = Text.Slugify(string.IsNullOrWhiteSpace(input.Slug) ? input.Title : input.Slug);
        if (slug.Length == 0) slug = "page";
        if (await db.Pages.AnyAsync(p => p.Slug == slug && p.Id != page.Id, ct)) throw new AppException("Another page already uses this URL.");
        page.Title = input.Title.Trim();
        page.Slug = slug;
        page.Content = html.Clean(input.Content) ?? "";
        page.IsPublished = input.IsPublished;
        page.SeoTitle = input.SeoTitle?.Trim();
        page.SeoDescription = input.SeoDescription?.Trim();
        page.UpdatedAt = DateTime.UtcNow;
    }

    [HttpDelete("pages/{id:int}")]
    public async Task<IActionResult> DeletePage(int id, CancellationToken ct)
    {
        await db.Pages.Where(p => p.Id == id).ExecuteDeleteAsync(ct);
        await activity.LogAsync("page.deleted", "page", id);
        return Ok(new { ok = true });
    }
}
