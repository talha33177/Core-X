using System.ComponentModel.DataAnnotations;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers.Admin;

[ApiController]
[Authorize(Policy = Policies.Staff)]
[Route("api/admin/inventory")]
public class InventoryController(AppDbContext db, SettingsService settings, ActivityLogger activity) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? q, [FromQuery] string? filter, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var query = db.ProductVariants.AsNoTracking().Where(v => v.Product.Status != ProductStatus.Archived);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(v => v.Product.Name.Contains(term) || (v.Sku != null && v.Sku.Contains(term)) || (v.Product.Sku != null && v.Product.Sku.Contains(term)));
        }
        query = filter switch
        {
            "low" => query.Where(v => v.Product.TrackInventory && v.Stock > 0 && v.Stock <= commerce.LowStockThreshold),
            "out" => query.Where(v => v.Product.TrackInventory && v.Stock <= 0),
            "untracked" => query.Where(v => !v.Product.TrackInventory),
            _ => query,
        };
        var result = await query
            .OrderBy(v => v.Product.Name).ThenBy(v => v.Size != null ? v.Size.SortOrder : 0).ThenBy(v => v.Id)
            .Select(v => new
            {
                v.Id, v.ProductId, product = v.Product.Name, productStatus = v.Product.Status, v.Product.TrackInventory, v.Product.ManualStockOut,
                sku = v.Sku ?? v.Product.Sku, v.Stock, v.IsActive,
                color = v.Color != null ? v.Color.Name : null, hex = v.Color != null ? v.Color.Hex : null,
                size = v.Size != null ? v.Size.Name : null,
                image = v.Product.Images.OrderBy(i => i.SortOrder).Select(i => i.ThumbUrl ?? i.Url).FirstOrDefault(),
            })
            .ToPagedAsync(page, 30, ct);
        return Ok(new { result.Items, result.Total, result.Page, result.PageSize, result.TotalPages, lowStockThreshold = commerce.LowStockThreshold });
    }

    public sealed class StockInput
    {
        /// <summary>"set" replaces the stock; "adjust" adds (or subtracts) the amount.</summary>
        [Required] public string Mode { get; set; } = "set";
        [Range(-100000, 1000000)] public int Amount { get; set; }
        [MaxLength(30)] public string Reason { get; set; } = "manual";
        [MaxLength(300)] public string? Note { get; set; }
    }

    [HttpPut("{variantId:int}")]
    public async Task<IActionResult> Update(int variantId, StockInput input, CancellationToken ct)
    {
        var variant = await db.ProductVariants.Include(v => v.Product).FirstOrDefaultAsync(v => v.Id == variantId, ct)
                      ?? throw new AppException("Variant not found.", 404);
        var before = variant.Stock;
        variant.Stock = input.Mode == "adjust" ? before + input.Amount : input.Amount;
        if (variant.Stock == before) return Ok(new { variant.Stock });
        db.StockMovements.Add(new StockMovement
        {
            VariantId = variant.Id, ProductId = variant.ProductId, Change = variant.Stock - before, StockAfter = variant.Stock,
            Reason = string.IsNullOrWhiteSpace(input.Reason) ? "manual" : input.Reason, Note = input.Note?.Trim(), ActorName = User.DisplayName(),
        });
        await db.SaveChangesAsync(ct);
        await StockTools.RecomputeTotalsAsync(db, [variant.ProductId], ct);
        await activity.LogAsync("stock.updated", "variant", variant.Id, $"{variant.Product.Name}: {before} → {variant.Stock}");
        return Ok(new { variant.Stock });
    }

    [HttpGet("movements")]
    public async Task<IActionResult> Movements([FromQuery] int? variantId, [FromQuery] int? productId, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var query = db.StockMovements.AsNoTracking();
        if (variantId is int vid) query = query.Where(m => m.VariantId == vid);
        if (productId is int pid) query = query.Where(m => m.ProductId == pid);
        var result = await query.OrderByDescending(m => m.CreatedAt).ThenByDescending(m => m.Id)
            .Select(m => new
            {
                m.Id, m.VariantId, m.ProductId, m.Change, m.StockAfter, m.Reason, m.Reference, m.Note, m.ActorName, m.CreatedAt,
                product = db.Products.Where(p => p.Id == m.ProductId).Select(p => p.Name).FirstOrDefault(),
                variant = db.ProductVariants.Where(v => v.Id == m.VariantId)
                    .Select(v => (v.Color != null ? v.Color.Name : "") + (v.Color != null && v.Size != null ? " / " : "") + (v.Size != null ? v.Size.Name : "")).FirstOrDefault(),
            })
            .ToPagedAsync(page, 30, ct);
        return Ok(result);
    }
}
