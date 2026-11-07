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
[Authorize(Policy = Policies.Staff)]
[Route("api/admin")]
public class CatalogSetupController(AppDbContext db, ActivityLogger activity, IMemoryCache cache) : ControllerBase
{
    // ───────────── categories ─────────────

    [HttpGet("categories")]
    public async Task<IActionResult> Categories(CancellationToken ct) =>
        Ok(await db.Categories.AsNoTracking().OrderBy(c => c.SortOrder).ThenBy(c => c.Name)
            .Select(c => new
            {
                c.Id, c.Name, c.Slug, c.Description, c.ImageUrl, c.BannerUrl, c.ParentId, c.SortOrder, c.IsActive, c.ShowInMenu,
                c.ShowOnHome, c.SizeChartId, c.SeoTitle, c.SeoDescription,
                productCount = c.Products.Count,
            }).ToListAsync(ct));

    public sealed class CategoryInput
    {
        [Required, MaxLength(120)] public string Name { get; set; } = "";
        [MaxLength(140)] public string? Slug { get; set; }
        [MaxLength(1000)] public string? Description { get; set; }
        [MaxLength(500)] public string? ImageUrl { get; set; }
        [MaxLength(500)] public string? BannerUrl { get; set; }
        public int? ParentId { get; set; }
        public int SortOrder { get; set; }
        public bool IsActive { get; set; } = true;
        public bool ShowInMenu { get; set; } = true;
        public bool ShowOnHome { get; set; } = true;
        public int? SizeChartId { get; set; }
        [MaxLength(200)] public string? SeoTitle { get; set; }
        [MaxLength(400)] public string? SeoDescription { get; set; }
    }

    [HttpPost("categories")]
    [Authorize(Policy = Policies.Manager)]
    public async Task<IActionResult> CreateCategory(CategoryInput input, CancellationToken ct)
    {
        var category = new Category();
        await ApplyCategoryAsync(category, input, ct);
        db.Categories.Add(category);
        await db.SaveChangesAsync(ct);
        StoreBootstrapService.Invalidate(cache);
        await activity.LogAsync("category.created", "category", category.Id, category.Name);
        return Ok(new { category.Id });
    }

    [HttpPut("categories/{id:int}")]
    [Authorize(Policy = Policies.Manager)]
    public async Task<IActionResult> UpdateCategory(int id, CategoryInput input, CancellationToken ct)
    {
        var category = await db.Categories.FirstOrDefaultAsync(c => c.Id == id, ct) ?? throw new AppException("Category not found.", 404);
        await ApplyCategoryAsync(category, input, ct);
        await db.SaveChangesAsync(ct);
        StoreBootstrapService.Invalidate(cache);
        await activity.LogAsync("category.updated", "category", id, category.Name);
        return Ok(new { category.Id });
    }

    private async Task ApplyCategoryAsync(Category c, CategoryInput input, CancellationToken ct)
    {
        if (input.ParentId is int parentId)
        {
            if (parentId == c.Id) throw new AppException("A category can't be its own parent.");
            // Walk up the chain to prevent cycles.
            var all = await db.Categories.AsNoTracking().Select(x => new { x.Id, x.ParentId }).ToListAsync(ct);
            for (int? cursor = parentId; cursor is not null; cursor = all.FirstOrDefault(x => x.Id == cursor)?.ParentId)
                if (cursor == c.Id) throw new AppException("That parent would create a loop.");
        }
        var slug = Text.Slugify(string.IsNullOrWhiteSpace(input.Slug) ? input.Name : input.Slug);
        if (slug.Length == 0) slug = "category";
        var candidate = slug;
        for (var i = 2; await db.Categories.AnyAsync(x => x.Slug == candidate && x.Id != c.Id, ct); i++) candidate = $"{slug}-{i}";

        c.Name = input.Name.Trim();
        c.Slug = candidate;
        c.Description = input.Description?.Trim();
        c.ImageUrl = input.ImageUrl;
        c.BannerUrl = input.BannerUrl;
        c.ParentId = input.ParentId;
        c.SortOrder = input.SortOrder;
        c.IsActive = input.IsActive;
        c.ShowInMenu = input.ShowInMenu;
        c.ShowOnHome = input.ShowOnHome;
        c.SizeChartId = input.SizeChartId;
        c.SeoTitle = input.SeoTitle?.Trim();
        c.SeoDescription = input.SeoDescription?.Trim();
        c.UpdatedAt = DateTime.UtcNow;
    }

    [HttpDelete("categories/{id:int}")]
    [Authorize(Policy = Policies.Manager)]
    public async Task<IActionResult> DeleteCategory(int id, CancellationToken ct)
    {
        var category = await db.Categories.FirstOrDefaultAsync(c => c.Id == id, ct) ?? throw new AppException("Category not found.", 404);
        // Children move up to this category's parent; products become uncategorised (FK set null).
        await db.Categories.Where(c => c.ParentId == id).ExecuteUpdateAsync(s => s.SetProperty(c => c.ParentId, category.ParentId), ct);
        db.Categories.Remove(category);
        await db.SaveChangesAsync(ct);
        StoreBootstrapService.Invalidate(cache);
        await activity.LogAsync("category.deleted", "category", id, category.Name);
        return Ok(new { ok = true });
    }

    public sealed class ReorderItem
    {
        public int Id { get; set; }
        public int SortOrder { get; set; }
    }

    [HttpPut("categories/reorder")]
    [Authorize(Policy = Policies.Manager)]
    public async Task<IActionResult> ReorderCategories(List<ReorderItem> items, CancellationToken ct)
    {
        foreach (var item in items)
            await db.Categories.Where(c => c.Id == item.Id).ExecuteUpdateAsync(s => s.SetProperty(c => c.SortOrder, item.SortOrder), ct);
        StoreBootstrapService.Invalidate(cache);
        return Ok(new { ok = true });
    }

    // ───────────── colours & sizes ─────────────

    [HttpGet("attributes")]
    public async Task<IActionResult> Attributes(CancellationToken ct) => Ok(new
    {
        colors = await db.Colors.AsNoTracking().OrderBy(c => c.SortOrder).ThenBy(c => c.Name)
            .Select(c => new { c.Id, c.Name, c.Hex, c.SortOrder, usage = db.ProductVariants.Count(v => v.ColorId == c.Id) }).ToListAsync(ct),
        sizes = await db.Sizes.AsNoTracking().OrderBy(s => s.SortOrder).ThenBy(s => s.Name)
            .Select(s => new { s.Id, s.Name, s.SortOrder, usage = db.ProductVariants.Count(v => v.SizeId == s.Id) }).ToListAsync(ct),
    });

    public sealed class ColorInput
    {
        [Required, MaxLength(60)] public string Name { get; set; } = "";
        [Required, RegularExpression("^#[0-9A-Fa-f]{6}$")] public string Hex { get; set; } = "#000000";
        public int SortOrder { get; set; }
    }

    [HttpPost("colors")]
    public async Task<IActionResult> CreateColor(ColorInput input, CancellationToken ct)
    {
        var name = input.Name.Trim();
        if (await db.Colors.AnyAsync(c => c.Name == name, ct)) throw new AppException("A colour with this name already exists.");
        var color = new Color { Name = name, Hex = input.Hex.ToUpperInvariant(), SortOrder = input.SortOrder };
        db.Colors.Add(color);
        await db.SaveChangesAsync(ct);
        return Ok(new { color.Id });
    }

    [HttpPut("colors/{id:int}")]
    public async Task<IActionResult> UpdateColor(int id, ColorInput input, CancellationToken ct)
    {
        var color = await db.Colors.FirstOrDefaultAsync(c => c.Id == id, ct) ?? throw new AppException("Colour not found.", 404);
        var name = input.Name.Trim();
        if (await db.Colors.AnyAsync(c => c.Name == name && c.Id != id, ct)) throw new AppException("A colour with this name already exists.");
        color.Name = name;
        color.Hex = input.Hex.ToUpperInvariant();
        color.SortOrder = input.SortOrder;
        await db.SaveChangesAsync(ct);
        return Ok(new { color.Id });
    }

    [HttpDelete("colors/{id:int}")]
    public async Task<IActionResult> DeleteColor(int id, CancellationToken ct)
    {
        if (await db.ProductVariants.AnyAsync(v => v.ColorId == id, ct))
            throw new AppException("This colour is used by product variants. Remove it from those products first.");
        await db.Colors.Where(c => c.Id == id).ExecuteDeleteAsync(ct);
        return Ok(new { ok = true });
    }

    public sealed class SizeInput
    {
        [Required, MaxLength(30)] public string Name { get; set; } = "";
        public int SortOrder { get; set; }
    }

    [HttpPost("sizes")]
    public async Task<IActionResult> CreateSize(SizeInput input, CancellationToken ct)
    {
        var name = input.Name.Trim();
        if (await db.Sizes.AnyAsync(s => s.Name == name, ct)) throw new AppException("This size already exists.");
        var size = new Size { Name = name, SortOrder = input.SortOrder };
        db.Sizes.Add(size);
        await db.SaveChangesAsync(ct);
        return Ok(new { size.Id });
    }

    [HttpPut("sizes/{id:int}")]
    public async Task<IActionResult> UpdateSize(int id, SizeInput input, CancellationToken ct)
    {
        var size = await db.Sizes.FirstOrDefaultAsync(s => s.Id == id, ct) ?? throw new AppException("Size not found.", 404);
        var name = input.Name.Trim();
        if (await db.Sizes.AnyAsync(s => s.Name == name && s.Id != id, ct)) throw new AppException("This size already exists.");
        size.Name = name;
        size.SortOrder = input.SortOrder;
        await db.SaveChangesAsync(ct);
        return Ok(new { size.Id });
    }

    [HttpDelete("sizes/{id:int}")]
    public async Task<IActionResult> DeleteSize(int id, CancellationToken ct)
    {
        if (await db.ProductVariants.AnyAsync(v => v.SizeId == id, ct))
            throw new AppException("This size is used by product variants. Remove it from those products first.");
        await db.Sizes.Where(s => s.Id == id).ExecuteDeleteAsync(ct);
        return Ok(new { ok = true });
    }

    // ───────────── size charts ─────────────

    [HttpGet("size-charts")]
    public async Task<IActionResult> SizeCharts(CancellationToken ct) =>
        Ok(await db.SizeCharts.AsNoTracking().OrderBy(s => s.Name)
            .Select(s => new { s.Id, s.Name, s.Unit, s.Columns, s.Rows, s.Note, s.ImageUrl, s.UpdatedAt }).ToListAsync(ct));

    public sealed class SizeChartInput
    {
        [Required, MaxLength(120)] public string Name { get; set; } = "";
        [MaxLength(20)] public string Unit { get; set; } = "inch";
        public List<string> Columns { get; set; } = [];
        public List<List<string>> Rows { get; set; } = [];
        [MaxLength(1000)] public string? Note { get; set; }
        [MaxLength(500)] public string? ImageUrl { get; set; }
    }

    [HttpPost("size-charts")]
    public async Task<IActionResult> CreateSizeChart(SizeChartInput input, CancellationToken ct)
    {
        var chart = new SizeChart();
        ApplyChart(chart, input);
        db.SizeCharts.Add(chart);
        await db.SaveChangesAsync(ct);
        return Ok(new { chart.Id });
    }

    [HttpPut("size-charts/{id:int}")]
    public async Task<IActionResult> UpdateSizeChart(int id, SizeChartInput input, CancellationToken ct)
    {
        var chart = await db.SizeCharts.FirstOrDefaultAsync(s => s.Id == id, ct) ?? throw new AppException("Size chart not found.", 404);
        ApplyChart(chart, input);
        await db.SaveChangesAsync(ct);
        return Ok(new { chart.Id });
    }

    private static void ApplyChart(SizeChart chart, SizeChartInput input)
    {
        var columns = input.Columns.Select(c => c.Trim()).Take(12).ToList();
        if (columns.Count == 0) throw new AppException("Add at least one column.");
        chart.Name = input.Name.Trim();
        chart.Unit = input.Unit.Trim();
        chart.Columns = columns;
        chart.Rows = input.Rows.Take(40).Select(r => r.Take(columns.Count).Select(cell => cell.Trim()).ToList())
            .Where(r => r.Any(cell => cell.Length > 0)).ToList();
        chart.Note = input.Note?.Trim();
        chart.ImageUrl = input.ImageUrl;
        chart.UpdatedAt = DateTime.UtcNow;
    }

    [HttpDelete("size-charts/{id:int}")]
    public async Task<IActionResult> DeleteSizeChart(int id, CancellationToken ct)
    {
        await db.Products.Where(p => p.SizeChartId == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.SizeChartId, (int?)null), ct);
        await db.Categories.Where(c => c.SizeChartId == id).ExecuteUpdateAsync(s => s.SetProperty(c => c.SizeChartId, (int?)null), ct);
        await db.SizeCharts.Where(s => s.Id == id).ExecuteDeleteAsync(ct);
        return Ok(new { ok = true });
    }
}
