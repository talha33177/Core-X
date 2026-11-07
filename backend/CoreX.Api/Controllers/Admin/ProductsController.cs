using System.ComponentModel.DataAnnotations;
using System.Text;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers.Admin;

[ApiController]
[Authorize(Policy = Policies.Staff)]
[Route("api/admin/products")]
public class ProductsController(AppDbContext db, HtmlCleaner html, ActivityLogger activity, SettingsService settings) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] string? q, [FromQuery] string? status, [FromQuery] int? categoryId, [FromQuery] string? stock,
        [FromQuery] string? sort, [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var query = Filter(db.Products.AsNoTracking(), q, status, categoryId, stock, commerce.LowStockThreshold);
        query = sort switch
        {
            "name" => query.OrderBy(p => p.Name),
            "price" => query.OrderBy(p => p.FinalPrice),
            "price-desc" => query.OrderByDescending(p => p.FinalPrice),
            "stock" => query.OrderBy(p => p.TotalStock),
            "sales" => query.OrderByDescending(p => p.SalesCount),
            "oldest" => query.OrderBy(p => p.CreatedAt),
            _ => query.OrderByDescending(p => p.CreatedAt),
        };
        var result = await query.Select(p => new
        {
            p.Id, p.Name, p.Slug, p.Sku, p.Price, p.SalePrice, p.FinalPrice, p.CostPrice, p.Status, p.TotalStock, p.SalesCount,
            p.IsFeatured, p.ManualStockOut, p.TrackInventory, p.UpdatedAt, p.CreatedAt,
            category = p.Category != null ? p.Category.Name : null,
            image = p.Images.OrderBy(i => i.SortOrder).Select(i => i.ThumbUrl ?? i.Url).FirstOrDefault(),
            variants = p.Variants.Count,
            lowStock = p.Variants.Count(v => v.IsActive && v.Stock > 0 && v.Stock <= commerce.LowStockThreshold),
        }).ToPagedAsync(page, pageSize, ct);
        return Ok(result);
    }

    private static IQueryable<Product> Filter(IQueryable<Product> query, string? q, string? status, int? categoryId, string? stock, int lowThreshold)
    {
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(p => p.Name.Contains(term) || (p.Sku != null && p.Sku.Contains(term)) || p.Tags.Contains(term) ||
                                     p.Variants.Any(v => v.Sku != null && v.Sku.Contains(term)));
        }
        if (!string.IsNullOrWhiteSpace(status) && status != "all") query = query.Where(p => p.Status == status);
        if (categoryId is int cid) query = query.Where(p => p.CategoryId == cid);
        query = stock switch
        {
            "out" => query.Where(p => p.ManualStockOut || (p.TrackInventory && !p.AllowBackorder && p.TotalStock <= 0)),
            "low" => query.Where(p => p.TrackInventory && p.Variants.Any(v => v.IsActive && v.Stock > 0 && v.Stock <= lowThreshold)),
            "in" => query.Where(p => !p.ManualStockOut && (!p.TrackInventory || p.AllowBackorder || p.TotalStock > 0)),
            _ => query,
        };
        return query;
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Get(int id, CancellationToken ct)
    {
        var p = await db.Products.AsNoTracking()
            .Include(x => x.Images.OrderBy(i => i.SortOrder))
            .Include(x => x.Variants)
            .AsSplitQuery()
            .FirstOrDefaultAsync(x => x.Id == id, ct);
        if (p is null) return NotFound(new { error = "Product not found." });
        return Ok(new
        {
            p.Id, p.Name, p.Slug, p.Sku, p.ShortDescription, p.Description, p.Price, p.SalePrice, p.CostPrice, p.CategoryId, p.Gender,
            tags = p.Tags.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries),
            p.Status, p.IsFeatured, p.ManualStockOut, p.TrackInventory, p.AllowBackorder, p.SizeChartId, p.Badge, p.Specs,
            p.SeoTitle, p.SeoDescription, p.SalesCount, p.ViewCount, p.RatingAverage, p.RatingCount, p.CreatedAt, p.UpdatedAt,
            images = p.Images.Select(i => new { i.Id, i.Url, i.ThumbUrl, i.Alt, i.ColorId }),
            variants = p.Variants.OrderBy(v => v.Id).Select(v => new { v.Id, v.ColorId, v.SizeId, v.Sku, v.Stock, v.Price, v.IsActive }),
        });
    }

    public sealed class ImageInput
    {
        public int? Id { get; set; }
        [Required, MaxLength(500)] public string Url { get; set; } = "";
        [MaxLength(500)] public string? ThumbUrl { get; set; }
        [MaxLength(200)] public string? Alt { get; set; }
        public int? ColorId { get; set; }
    }

    public sealed class VariantInput
    {
        public int? Id { get; set; }
        public int? ColorId { get; set; }
        public int? SizeId { get; set; }
        [MaxLength(64)] public string? Sku { get; set; }
        [Range(-100000, 1000000)] public int Stock { get; set; }
        [Range(0, 100000000)] public decimal? Price { get; set; }
        public bool IsActive { get; set; } = true;
    }

    public sealed class ProductInput
    {
        [Required, MaxLength(200)] public string Name { get; set; } = "";
        [MaxLength(220)] public string? Slug { get; set; }
        [MaxLength(64)] public string? Sku { get; set; }
        [MaxLength(600)] public string? ShortDescription { get; set; }
        public string? Description { get; set; }
        [Range(0, 100000000)] public decimal Price { get; set; }
        [Range(0, 100000000)] public decimal? SalePrice { get; set; }
        [Range(0, 100000000)] public decimal? CostPrice { get; set; }
        public int? CategoryId { get; set; }
        [MaxLength(20)] public string? Gender { get; set; }
        public List<string> Tags { get; set; } = [];
        [Required] public string Status { get; set; } = ProductStatus.Active;
        public bool IsFeatured { get; set; }
        public bool ManualStockOut { get; set; }
        public bool TrackInventory { get; set; } = true;
        public bool AllowBackorder { get; set; }
        public int? SizeChartId { get; set; }
        [MaxLength(40)] public string? Badge { get; set; }
        public List<ProductSpec> Specs { get; set; } = [];
        [MaxLength(200)] public string? SeoTitle { get; set; }
        [MaxLength(400)] public string? SeoDescription { get; set; }
        public List<ImageInput> Images { get; set; } = [];
        public List<VariantInput> Variants { get; set; } = [];
    }

    [HttpPost]
    public async Task<IActionResult> Create(ProductInput input, CancellationToken ct)
    {
        var product = new Product();
        await ApplyAsync(product, input, isNew: true, ct);
        db.Products.Add(product);
        await db.SaveChangesAsync(ct);
        await RecordInitialStockAsync(product, ct);
        await StockTools.RecomputeTotalsAsync(db, [product.Id], ct);
        await activity.LogAsync("product.created", "product", product.Id, product.Name);
        return Ok(new { product.Id, product.Slug });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, ProductInput input, CancellationToken ct)
    {
        var product = await db.Products.Include(p => p.Images).Include(p => p.Variants).AsSplitQuery()
            .FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new AppException("Product not found.", 404);
        await ApplyAsync(product, input, isNew: false, ct);
        await db.SaveChangesAsync(ct);
        await RecordInitialStockAsync(product, ct);
        await StockTools.RecomputeTotalsAsync(db, [product.Id], ct);
        await activity.LogAsync("product.updated", "product", product.Id, product.Name);
        return Ok(new { product.Id, product.Slug });
    }

    private async Task ApplyAsync(Product p, ProductInput input, bool isNew, CancellationToken ct)
    {
        if (!ProductStatus.All.Contains(input.Status)) throw new AppException("Invalid status.");
        if (input.SalePrice is decimal sale && (sale <= 0 || sale >= input.Price))
            throw new AppException("Sale price must be greater than 0 and lower than the regular price.");
        if (input.CategoryId is int cid && !await db.Categories.AnyAsync(c => c.Id == cid, ct))
            throw new AppException("Selected category doesn't exist.");

        var baseSlug = Text.Slugify(string.IsNullOrWhiteSpace(input.Slug) ? input.Name : input.Slug);
        if (baseSlug.Length == 0) baseSlug = "product";
        p.Slug = await UniqueSlugAsync(baseSlug, isNew ? null : p.Id, ct);
        p.Name = input.Name.Trim();
        p.Sku = Clean(input.Sku);
        p.ShortDescription = Clean(input.ShortDescription);
        p.Description = html.Clean(input.Description);
        p.Price = input.Price;
        p.SalePrice = input.SalePrice;
        p.CostPrice = input.CostPrice;
        p.CategoryId = input.CategoryId;
        p.Gender = Clean(input.Gender);
        p.Tags = string.Join(",", input.Tags.Select(t => t.Trim()).Where(t => t.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(30));
        if (p.Tags.Length > 500) p.Tags = p.Tags[..500];
        p.Status = input.Status;
        p.IsFeatured = input.IsFeatured;
        p.ManualStockOut = input.ManualStockOut;
        p.TrackInventory = input.TrackInventory;
        p.AllowBackorder = input.AllowBackorder;
        p.SizeChartId = input.SizeChartId;
        p.Badge = Clean(input.Badge);
        p.Specs = input.Specs.Where(s => !string.IsNullOrWhiteSpace(s.Label) && !string.IsNullOrWhiteSpace(s.Value))
            .Select(s => new ProductSpec { Label = s.Label.Trim(), Value = s.Value.Trim() }).Take(30).ToList();
        p.SeoTitle = Clean(input.SeoTitle);
        p.SeoDescription = Clean(input.SeoDescription);
        p.UpdatedAt = DateTime.UtcNow;

        // Images: keep order as given; reuse rows by id.
        var keepImageIds = input.Images.Where(i => i.Id is not null).Select(i => i.Id!.Value).ToHashSet();
        foreach (var gone in p.Images.Where(i => !keepImageIds.Contains(i.Id)).ToList()) p.Images.Remove(gone);
        for (var index = 0; index < input.Images.Count && index < 30; index++)
        {
            var src = input.Images[index];
            var image = src.Id is int imageId ? p.Images.FirstOrDefault(i => i.Id == imageId) : null;
            if (image is null)
            {
                image = new ProductImage();
                p.Images.Add(image);
            }
            image.Url = src.Url;
            image.ThumbUrl = src.ThumbUrl;
            image.Alt = Clean(src.Alt);
            image.ColorId = src.ColorId;
            image.SortOrder = index;
        }

        // Variants: unique colour/size combinations; a product always has at least one.
        var variants = input.Variants.Count > 0 ? input.Variants : [new VariantInput { Stock = 0 }];
        var combos = variants.Select(v => (v.ColorId, v.SizeId)).ToList();
        if (combos.Distinct().Count() != combos.Count) throw new AppException("Each colour/size combination can only appear once.");
        var colorIds = variants.Where(v => v.ColorId is not null).Select(v => v.ColorId!.Value).Distinct().ToList();
        var sizeIds = variants.Where(v => v.SizeId is not null).Select(v => v.SizeId!.Value).Distinct().ToList();
        if (await db.Colors.CountAsync(c => colorIds.Contains(c.Id), ct) != colorIds.Count) throw new AppException("A selected colour no longer exists.");
        if (await db.Sizes.CountAsync(s => sizeIds.Contains(s.Id), ct) != sizeIds.Count) throw new AppException("A selected size no longer exists.");

        var keepVariantIds = variants.Where(v => v.Id is not null).Select(v => v.Id!.Value).ToHashSet();
        foreach (var gone in p.Variants.Where(v => !keepVariantIds.Contains(v.Id)).ToList()) p.Variants.Remove(gone);
        var actor = User.DisplayName();
        foreach (var src in variants)
        {
            var variant = src.Id is int variantId ? p.Variants.FirstOrDefault(v => v.Id == variantId) : null;
            if (variant is null)
            {
                variant = new ProductVariant { Stock = src.Stock };
                p.Variants.Add(variant);
                _addedVariants.Add(variant);
            }
            else if (variant.Stock != src.Stock)
            {
                db.StockMovements.Add(new StockMovement
                {
                    VariantId = variant.Id, ProductId = p.Id, Change = src.Stock - variant.Stock, StockAfter = src.Stock,
                    Reason = "manual", Note = "Edited in product form", ActorName = actor,
                });
                variant.Stock = src.Stock;
            }
            variant.ColorId = src.ColorId;
            variant.SizeId = src.SizeId;
            variant.Sku = Clean(src.Sku);
            variant.Price = src.Price is > 0 ? src.Price : null;
            variant.IsActive = src.IsActive;
        }
    }

    private readonly List<ProductVariant> _addedVariants = [];

    /// <summary>Writes opening-stock ledger entries for variants created in this request (ids exist after save).</summary>
    private async Task RecordInitialStockAsync(Product product, CancellationToken ct)
    {
        if (!_addedVariants.Any(v => v.Stock != 0)) return;
        foreach (var v in _addedVariants.Where(v => v.Stock != 0))
            db.StockMovements.Add(new StockMovement
            {
                VariantId = v.Id, ProductId = product.Id, Change = v.Stock, StockAfter = v.Stock,
                Reason = "restock", Note = "Initial stock", ActorName = User.DisplayName(),
            });
        await db.SaveChangesAsync(ct);
    }

    private async Task<string> UniqueSlugAsync(string slug, int? excludeId, CancellationToken ct)
    {
        var candidate = slug;
        for (var i = 2; await db.Products.AnyAsync(p => p.Slug == candidate && p.Id != excludeId, ct); i++)
            candidate = $"{slug}-{i}";
        return candidate;
    }

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    [HttpPost("{id:int}/duplicate")]
    public async Task<IActionResult> Duplicate(int id, CancellationToken ct)
    {
        var src = await db.Products.AsNoTracking().Include(p => p.Images).Include(p => p.Variants).AsSplitQuery()
            .FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new AppException("Product not found.", 404);
        var copy = new Product
        {
            Name = src.Name + " (Copy)", Slug = await UniqueSlugAsync(src.Slug + "-copy", null, ct), Sku = null,
            ShortDescription = src.ShortDescription, Description = src.Description, Price = src.Price, SalePrice = src.SalePrice,
            CostPrice = src.CostPrice, CategoryId = src.CategoryId, Gender = src.Gender, Tags = src.Tags, Status = ProductStatus.Draft,
            TrackInventory = src.TrackInventory, AllowBackorder = src.AllowBackorder, SizeChartId = src.SizeChartId, Badge = src.Badge,
            Specs = src.Specs.Select(s => new ProductSpec { Label = s.Label, Value = s.Value }).ToList(),
            Images = src.Images.Select(i => new ProductImage { Url = i.Url, ThumbUrl = i.ThumbUrl, Alt = i.Alt, ColorId = i.ColorId, SortOrder = i.SortOrder }).ToList(),
            Variants = src.Variants.Select(v => new ProductVariant { ColorId = v.ColorId, SizeId = v.SizeId, Price = v.Price, IsActive = v.IsActive, Stock = 0 }).ToList(),
        };
        db.Products.Add(copy);
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("product.duplicated", "product", copy.Id, $"{src.Name} → {copy.Name}");
        return Ok(new { copy.Id });
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Manager)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var product = await db.Products.FirstOrDefaultAsync(p => p.Id == id, ct) ?? throw new AppException("Product not found.", 404);
        var hasOrders = await db.OrderItems.AnyAsync(i => i.ProductId == id, ct);
        if (hasOrders)
        {
            product.Status = ProductStatus.Archived;
            product.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            await activity.LogAsync("product.archived", "product", id, product.Name);
            return Ok(new { archived = true, message = "This product has orders, so it was archived instead of deleted." });
        }
        db.Products.Remove(product);
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("product.deleted", "product", id, product.Name);
        return Ok(new { deleted = true });
    }

    public sealed class BulkRequest
    {
        public List<int> Ids { get; set; } = [];
        [Required] public string Action { get; set; } = "";
    }

    [HttpPost("bulk")]
    public async Task<IActionResult> Bulk(BulkRequest req, CancellationToken ct)
    {
        var products = db.Products.Where(p => req.Ids.Contains(p.Id));
        var now = DateTime.UtcNow;
        var affected = req.Action switch
        {
            "activate" => await products.ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, ProductStatus.Active).SetProperty(p => p.UpdatedAt, now), ct),
            "draft" => await products.ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, ProductStatus.Draft).SetProperty(p => p.UpdatedAt, now), ct),
            "archive" => await products.ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, ProductStatus.Archived).SetProperty(p => p.UpdatedAt, now), ct),
            "feature" => await products.ExecuteUpdateAsync(s => s.SetProperty(p => p.IsFeatured, true), ct),
            "unfeature" => await products.ExecuteUpdateAsync(s => s.SetProperty(p => p.IsFeatured, false), ct),
            "stock-out" => await products.ExecuteUpdateAsync(s => s.SetProperty(p => p.ManualStockOut, true), ct),
            "stock-in" => await products.ExecuteUpdateAsync(s => s.SetProperty(p => p.ManualStockOut, false), ct),
            _ => throw new AppException("Unknown bulk action."),
        };
        await activity.LogAsync("product.bulk", "product", null, $"{req.Action} × {affected}");
        return Ok(new { affected });
    }

    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] string? q, [FromQuery] string? status, [FromQuery] int? categoryId, [FromQuery] string? stock, CancellationToken ct)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var rows = await Filter(db.Products.AsNoTracking(), q, status, categoryId, stock, commerce.LowStockThreshold)
            .OrderBy(p => p.Name)
            .SelectMany(p => p.Variants.DefaultIfEmpty(), (p, v) => new
            {
                p.Id, p.Name, p.Slug, ProductSku = p.Sku, Category = p.Category != null ? p.Category.Name : null, p.Status, p.Price, p.SalePrice, p.CostPrice,
                VariantSku = v != null ? v.Sku : null, Color = v != null && v.Color != null ? v.Color.Name : null,
                Size = v != null && v.Size != null ? v.Size.Name : null, Stock = v != null ? v.Stock : 0, p.SalesCount,
            })
            .ToListAsync(ct);
        var csv = CsvWriter.Build(
            ["Product ID", "Name", "Slug", "SKU", "Category", "Status", "Price", "Sale price", "Cost price", "Variant SKU", "Colour", "Size", "Stock", "Units sold"],
            rows.Select(r => new object?[] { r.Id, r.Name, r.Slug, r.ProductSku, r.Category, r.Status, r.Price, r.SalePrice, r.CostPrice, r.VariantSku, r.Color, r.Size, r.Stock, r.SalesCount }));
        return File(Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(csv)).ToArray(), "text/csv", $"products-{DateTime.UtcNow:yyyyMMdd}.csv");
    }
}
