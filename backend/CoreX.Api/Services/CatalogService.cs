using System.Linq.Expressions;
using CoreX.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Services;

public sealed record SwatchDto(string Name, string Hex);
public sealed record CardVariantDto(int Id, string? Size, string? Color, bool Available);

public sealed record ProductCardDto(
    int Id, string Name, string Slug, decimal Price, decimal? SalePrice, decimal FinalPrice,
    string? Image, string? HoverImage, string? Category, string? CategorySlug, string? Badge,
    bool InStock, bool IsNew, double Rating, int RatingCount,
    IReadOnlyList<SwatchDto> Colors, IReadOnlyList<CardVariantDto> Variants);

public sealed class ProductFilter
{
    public string? Category { get; set; }
    public string? Q { get; set; }
    public string? Sizes { get; set; }
    public string? Colors { get; set; }
    public string? Gender { get; set; }
    public string? Tag { get; set; }
    public decimal? MinPrice { get; set; }
    public decimal? MaxPrice { get; set; }
    public bool? InStock { get; set; }
    public bool? OnSale { get; set; }
    public bool? Featured { get; set; }
    public string? Sort { get; set; }
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 24;
}

public sealed class CatalogService(AppDbContext db, SettingsService settings)
{
    private sealed class CardRow
    {
        public int Id { get; init; }
        public string Name { get; init; } = "";
        public string Slug { get; init; } = "";
        public decimal Price { get; init; }
        public decimal? SalePrice { get; init; }
        public decimal FinalPrice { get; init; }
        public string? Badge { get; init; }
        public bool ManualStockOut { get; init; }
        public bool TrackInventory { get; init; }
        public bool AllowBackorder { get; init; }
        public int TotalStock { get; init; }
        public DateTime CreatedAt { get; init; }
        public double Rating { get; init; }
        public int RatingCount { get; init; }
        public string? Category { get; init; }
        public string? CategorySlug { get; init; }
        public List<ImgRow> Images { get; init; } = [];
        public List<VarRow> Variants { get; init; } = [];
    }

    private sealed class ImgRow { public string Url { get; init; } = ""; public string? Thumb { get; init; } }

    private sealed class VarRow
    {
        public int Id { get; init; }
        public int Stock { get; init; }
        public string? Size { get; init; }
        public int SizeOrder { get; init; }
        public string? Color { get; init; }
        public string? Hex { get; init; }
    }

    private static readonly Expression<Func<Product, CardRow>> CardProjection = p => new CardRow
    {
        Id = p.Id, Name = p.Name, Slug = p.Slug, Price = p.Price, SalePrice = p.SalePrice, FinalPrice = p.FinalPrice,
        Badge = p.Badge, ManualStockOut = p.ManualStockOut, TrackInventory = p.TrackInventory, AllowBackorder = p.AllowBackorder,
        TotalStock = p.TotalStock, CreatedAt = p.CreatedAt, Rating = p.RatingAverage, RatingCount = p.RatingCount,
        Category = p.Category != null ? p.Category.Name : null,
        CategorySlug = p.Category != null ? p.Category.Slug : null,
        Images = p.Images.OrderBy(i => i.SortOrder).ThenBy(i => i.Id).Take(2).Select(i => new ImgRow { Url = i.Url, Thumb = i.ThumbUrl }).ToList(),
        Variants = p.Variants.Where(v => v.IsActive).Select(v => new VarRow
        {
            Id = v.Id, Stock = v.Stock,
            Size = v.Size != null ? v.Size.Name : null, SizeOrder = v.Size != null ? v.Size.SortOrder : 0,
            Color = v.Color != null ? v.Color.Name : null, Hex = v.Color != null ? v.Color.Hex : null,
        }).ToList(),
    };

    public static Expression<Func<Product, bool>> InStockExpr =>
        p => !p.ManualStockOut && (!p.TrackInventory || p.AllowBackorder || p.TotalStock > 0);

    public IQueryable<Product> Visible() => db.Products.AsNoTracking().Where(p => p.Status == ProductStatus.Active);

    public async Task<List<ProductCardDto>> CardsAsync(IQueryable<Product> query, CancellationToken ct = default)
    {
        var rows = await query.Select(CardProjection).AsSplitQuery().ToListAsync(ct);
        return rows.Select(ToCard).ToList();
    }

    private static ProductCardDto ToCard(CardRow r)
    {
        var isNew = r.CreatedAt > DateTime.UtcNow.AddDays(-30);
        var inStock = !r.ManualStockOut && (!r.TrackInventory || r.AllowBackorder || r.TotalStock > 0);
        bool Available(VarRow v) => !r.ManualStockOut && (!r.TrackInventory || r.AllowBackorder || v.Stock > 0);
        var colors = r.Variants.Where(v => v.Color != null).GroupBy(v => v.Color!).Select(g => new SwatchDto(g.Key, g.First().Hex ?? "#cccccc")).ToList();
        var variants = r.Variants.OrderBy(v => v.SizeOrder).ThenBy(v => v.Size).Select(v => new CardVariantDto(v.Id, v.Size, v.Color, Available(v))).ToList();
        return new ProductCardDto(r.Id, r.Name, r.Slug, r.Price, r.SalePrice, r.FinalPrice,
            r.Images.ElementAtOrDefault(0) is { } a ? a.Thumb ?? a.Url : null,
            r.Images.ElementAtOrDefault(1) is { } b ? b.Thumb ?? b.Url : null,
            r.Category, r.CategorySlug, r.Badge, inStock, isNew, Math.Round(r.Rating, 1), r.RatingCount, colors, variants);
    }

    /// <summary>The category plus all of its descendants (categories are a small table, so this is done in memory).</summary>
    public async Task<List<int>> CategoryTreeIdsAsync(int rootId, CancellationToken ct = default)
    {
        var all = await db.Categories.AsNoTracking().Select(c => new { c.Id, c.ParentId }).ToListAsync(ct);
        var result = new List<int> { rootId };
        var frontier = new Queue<int>([rootId]);
        while (frontier.Count > 0)
        {
            var id = frontier.Dequeue();
            foreach (var child in all.Where(c => c.ParentId == id && !result.Contains(c.Id)))
            {
                result.Add(child.Id);
                frontier.Enqueue(child.Id);
            }
        }
        return result;
    }

    public async Task<object> ListAsync(ProductFilter f, CancellationToken ct = default)
    {
        var scope = Visible();
        object? categoryInfo = null;

        if (!string.IsNullOrWhiteSpace(f.Category))
        {
            var cat = await db.Categories.AsNoTracking()
                .Where(c => c.Slug == f.Category && c.IsActive)
                .Select(c => new { c.Id, c.Name, c.Slug, c.Description, c.BannerUrl, c.ImageUrl, c.SeoTitle, c.SeoDescription, Parent = c.Parent == null ? null : new { c.Parent.Name, c.Parent.Slug } })
                .FirstOrDefaultAsync(ct);
            if (cat is null) return new { notFound = true };
            var ids = await CategoryTreeIdsAsync(cat.Id, ct);
            scope = scope.Where(p => p.CategoryId != null && ids.Contains(p.CategoryId.Value));
            categoryInfo = cat;
        }

        if (!string.IsNullOrWhiteSpace(f.Q))
        {
            var q = f.Q.Trim();
            scope = scope.Where(p => p.Name.Contains(q) || p.Tags.Contains(q) || (p.Sku != null && p.Sku.Contains(q)) ||
                                     (p.Category != null && p.Category.Name.Contains(q)) ||
                                     p.Variants.Any(v => v.Sku != null && v.Sku.Contains(q)));
        }
        if (!string.IsNullOrWhiteSpace(f.Gender)) scope = scope.Where(p => p.Gender == f.Gender);
        if (!string.IsNullOrWhiteSpace(f.Tag)) scope = scope.Where(p => p.Tags.Contains(f.Tag));
        if (f.OnSale == true) scope = scope.Where(p => p.SalePrice != null && p.SalePrice < p.Price);
        if (f.Featured == true) scope = scope.Where(p => p.IsFeatured);

        // Facets are computed on the scope (category/search) so shoppers always see every option.
        var sizeFacet = await scope.SelectMany(p => p.Variants).Where(v => v.IsActive && v.Size != null)
            .Select(v => new { v.Size!.Name, v.Size.SortOrder }).Distinct().ToListAsync(ct);
        var colorFacet = await scope.SelectMany(p => p.Variants).Where(v => v.IsActive && v.Color != null)
            .Select(v => new { v.Color!.Name, v.Color.Hex }).Distinct().ToListAsync(ct);
        var priceMin = await scope.MinAsync(p => (decimal?)p.FinalPrice, ct) ?? 0;
        var priceMax = await scope.MaxAsync(p => (decimal?)p.FinalPrice, ct) ?? 0;

        var query = scope;
        var sizes = Split(f.Sizes);
        if (sizes.Count > 0)
            query = query.Where(p => p.Variants.Any(v => v.IsActive && v.Size != null && sizes.Contains(v.Size.Name) &&
                                                        (!p.TrackInventory || p.AllowBackorder || v.Stock > 0)));
        var colors = Split(f.Colors);
        if (colors.Count > 0)
            query = query.Where(p => p.Variants.Any(v => v.IsActive && v.Color != null && colors.Contains(v.Color.Name)));
        if (f.MinPrice is decimal min) query = query.Where(p => p.FinalPrice >= min);
        if (f.MaxPrice is decimal max) query = query.Where(p => p.FinalPrice <= max);
        if (f.InStock == true) query = query.Where(InStockExpr);

        query = (f.Sort ?? "featured") switch
        {
            "newest" => query.OrderByDescending(p => p.CreatedAt),
            "price-asc" => query.OrderBy(p => p.FinalPrice),
            "price-desc" => query.OrderByDescending(p => p.FinalPrice),
            "popular" => query.OrderByDescending(p => p.SalesCount).ThenByDescending(p => p.ViewCount),
            "rating" => query.OrderByDescending(p => p.RatingAverage).ThenByDescending(p => p.RatingCount),
            "name" => query.OrderBy(p => p.Name),
            _ => query.OrderBy(p => p.ManualStockOut || (p.TrackInventory && !p.AllowBackorder && p.TotalStock <= 0))
                      .ThenByDescending(p => p.IsFeatured).ThenByDescending(p => p.CreatedAt),
        };

        var page = Math.Max(1, f.Page);
        var pageSize = Math.Clamp(f.PageSize, 1, 60);
        var total = await query.CountAsync(ct);
        var items = await CardsAsync(((IOrderedQueryable<Product>)query).ThenBy(p => p.Id).Skip((page - 1) * pageSize).Take(pageSize), ct);

        return new
        {
            items, total, page, pageSize,
            totalPages = (int)Math.Ceiling(total / (double)pageSize),
            category = categoryInfo,
            facets = new
            {
                sizes = sizeFacet.OrderBy(s => s.SortOrder).ThenBy(s => s.Name).Select(s => s.Name).Distinct(),
                colors = colorFacet.GroupBy(c => c.Name).Select(g => new { name = g.Key, hex = g.First().Hex }).OrderBy(c => c.name),
                price = new { min = priceMin, max = priceMax },
            },
        };
    }

    public async Task<object?> DetailAsync(string slug, bool includeHidden, CancellationToken ct = default)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        // Old website links used the product id: /product/14
        var legacyId = int.TryParse(slug, out var parsedId) ? parsedId : (int?)null;
        var p = await db.Products.AsNoTracking()
            .Where(x => (x.Slug == slug || x.Id == legacyId) && (includeHidden || x.Status == ProductStatus.Active))
            .Include(x => x.Images.OrderBy(i => i.SortOrder))
            .Include(x => x.Variants).ThenInclude(v => v.Size)
            .Include(x => x.Variants).ThenInclude(v => v.Color)
            .Include(x => x.Category).ThenInclude(c => c!.Parent)
            .Include(x => x.Category).ThenInclude(c => c!.SizeChart)
            .Include(x => x.SizeChart)
            .AsSplitQuery()
            .FirstOrDefaultAsync(ct);
        if (p is null) return null;

        await db.Products.Where(x => x.Id == p.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.ViewCount, x => x.ViewCount + 1), ct);

        bool Available(ProductVariant v) => v.IsActive && !p.ManualStockOut && (!p.TrackInventory || p.AllowBackorder || v.Stock > 0);
        int? StockLeft(ProductVariant v) =>
            commerce.ShowStockCount && p.TrackInventory && !p.AllowBackorder && v.Stock > 0 && v.Stock <= commerce.LowStockThreshold ? v.Stock : null;

        var variants = p.Variants.Where(v => v.IsActive).ToList();
        var chart = p.SizeChart ?? p.Category?.SizeChart;
        var breakdown = await db.Reviews.AsNoTracking()
            .Where(r => r.ProductId == p.Id && r.Status == ReviewStatus.Approved)
            .GroupBy(r => r.Rating).Select(g => new { Rating = g.Key, Count = g.Count() }).ToListAsync(ct);

        var related = new List<ProductCardDto>();
        if (p.CategoryId is int catId)
        {
            related = await CardsAsync(Visible().Where(x => x.CategoryId == catId && x.Id != p.Id)
                .OrderBy(x => x.ManualStockOut || (x.TrackInventory && !x.AllowBackorder && x.TotalStock <= 0))
                .ThenByDescending(x => x.SalesCount).ThenByDescending(x => x.CreatedAt).ThenBy(x => x.Id).Take(8), ct);
        }
        if (related.Count < 4)
        {
            var exclude = related.Select(r => r.Id).Append(p.Id).ToList();
            related.AddRange(await CardsAsync(Visible().Where(x => !exclude.Contains(x.Id))
                .OrderByDescending(x => x.SalesCount).ThenBy(x => x.Id).Take(8 - related.Count), ct));
        }

        return new
        {
            p.Id, p.Name, p.Slug, p.Sku, p.ShortDescription, p.Description, p.Price, p.SalePrice, p.FinalPrice, p.Badge, p.Gender,
            p.Status,
            tags = p.Tags.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries),
            specs = p.Specs,
            images = p.Images.Select(i => new { i.Id, i.Url, i.ThumbUrl, i.Alt, i.ColorId }),
            colors = variants.Where(v => v.Color != null).Select(v => v.Color!).DistinctBy(c => c.Id).OrderBy(c => c.SortOrder)
                .Select(c => new { c.Id, c.Name, c.Hex }),
            sizes = variants.Where(v => v.Size != null).Select(v => v.Size!).DistinctBy(s => s.Id).OrderBy(s => s.SortOrder)
                .Select(s => new { s.Id, s.Name }),
            variants = variants.Select(v => new
            {
                v.Id, v.ColorId, v.SizeId, v.Sku,
                price = v.Price ?? p.FinalPrice,
                available = Available(v),
                stockLeft = StockLeft(v),
            }),
            inStock = !p.ManualStockOut && (!p.TrackInventory || p.AllowBackorder || variants.Any(v => v.Stock > 0)),
            isNew = p.CreatedAt > DateTime.UtcNow.AddDays(-30),
            rating = new
            {
                average = Math.Round(p.RatingAverage, 1),
                count = p.RatingCount,
                breakdown = Enumerable.Range(1, 5).Reverse().Select(star => new { star, count = breakdown.FirstOrDefault(b => b.Rating == star)?.Count ?? 0 }),
            },
            category = p.Category is null ? null : new
            {
                p.Category.Id, p.Category.Name, p.Category.Slug,
                parent = p.Category.Parent is null ? null : new { p.Category.Parent.Name, p.Category.Parent.Slug },
            },
            sizeChart = chart is null ? null : new { chart.Name, chart.Unit, chart.Columns, chart.Rows, chart.Note, chart.ImageUrl },
            seo = new { title = p.SeoTitle, description = p.SeoDescription },
            related,
        };
    }

    public async Task<List<ProductCardDto>> SectionProductsAsync(string source, int? categoryId, int limit, IReadOnlyCollection<int>? exclude = null, CancellationToken ct = default)
    {
        limit = Math.Clamp(limit, 1, 24);
        var q = Visible();
        if (exclude is { Count: > 0 })
        {
            var skip = exclude.ToList();
            q = q.Where(p => !skip.Contains(p.Id));
        }
        if (source == "featured") q = q.Where(p => p.IsFeatured);
        if (source == "sale") q = q.Where(p => p.SalePrice != null && p.SalePrice < p.Price);
        if (source == "category" && categoryId is int cid)
        {
            var ids = await CategoryTreeIdsAsync(cid, ct);
            q = q.Where(p => p.CategoryId != null && ids.Contains(p.CategoryId.Value));
        }

        // The homepage only features what can be bought today; sold-out pieces stay in the shop, not in these rows.
        q = q.Where(p => !p.ManualStockOut && !(p.TrackInventory && !p.AllowBackorder && p.TotalStock <= 0));
        var ordered = source == "bestsellers"
            ? q.OrderByDescending(p => p.SalesCount).ThenByDescending(p => p.ViewCount)
            : q.OrderByDescending(p => p.CreatedAt);
        return await CardsAsync(ordered.ThenBy(p => p.Id).Take(limit), ct);
    }

    public async Task<object> HomeAsync(CancellationToken ct = default)
    {
        var home = await settings.GetAsync<HomepageSettings>(ct);
        var now = DateTime.UtcNow;
        var banners = await db.Banners.AsNoTracking()
            .Where(b => b.IsActive && (b.StartsAt == null || b.StartsAt <= now) && (b.EndsAt == null || b.EndsAt >= now))
            .OrderBy(b => b.SortOrder).ThenBy(b => b.Id)
            .Select(b => new { b.Id, b.Title, b.Subtitle, b.Eyebrow, b.CtaLabel, b.CtaLink, b.ImageUrl, b.MobileImageUrl, b.Align, b.Theme, b.Overlay, b.Placement })
            .ToListAsync(ct);

        var sections = new List<object>();
        var shown = new List<int>();
        foreach (var s in home.Sections.Where(s => s.Enabled && s.Type != "marquee"))
        {
            switch (s.Type)
            {
                case "hero":
                {
                    var slides = banners.Where(b => b.Placement == "hero").ToList();
                    if (slides.Count > 0) sections.Add(new { s.Id, s.Type, slides });
                    break;
                }
                case "promo":
                {
                    var slides = banners.Where(b => b.Placement == "promo").ToList();
                    if (slides.Count > 0) sections.Add(new { s.Id, s.Type, s.Title, slides });
                    break;
                }
                case "details":
                {
                    var slides = banners.Where(b => b.Placement == "details").ToList();
                    if (slides.Count > 0) sections.Add(new { s.Id, s.Type, s.Eyebrow, s.Title, s.Text, s.CtaLabel, s.CtaLink, slides });
                    break;
                }
                case "categories":
                {
                    var cats = await db.Categories.AsNoTracking()
                        .Where(c => c.IsActive && c.ShowOnHome)
                        .OrderBy(c => c.SortOrder).ThenBy(c => c.Name)
                        .Select(c => new
                        {
                            c.Id, c.Name, c.Slug, c.ImageUrl, c.BannerUrl, c.Description,
                            productCount = c.Products.Count(p => p.Status == ProductStatus.Active),
                            // A real photo from the collection, used when the category image is only an icon.
                            coverUrl = c.Products.Where(p => p.Status == ProductStatus.Active && !p.ManualStockOut)
                                .OrderByDescending(p => p.IsFeatured).ThenBy(p => p.CreatedAt)
                                .SelectMany(p => p.Images.OrderBy(i => i.SortOrder).Take(1)).Select(i => i.Url).FirstOrDefault(),
                        })
                        .ToListAsync(ct);
                    if (cats.Count > 0) sections.Add(new { s.Id, s.Type, s.Eyebrow, s.Title, s.Subtitle, categories = cats });
                    break;
                }
                case "products":
                {
                    // A small catalogue would otherwise show the same products in every row.
                    var products = await SectionProductsAsync(s.Source, s.CategoryId, s.Limit, shown, ct);
                    shown.AddRange(products.Select(p => p.Id));
                    if (products.Count > 0)
                        sections.Add(new { s.Id, s.Type, s.Eyebrow, s.Title, s.Subtitle, s.Layout, s.CtaLabel, s.CtaLink, s.Source, products });
                    break;
                }
                case "reviews":
                {
                    var reviews = await db.Reviews.AsNoTracking()
                        .Where(r => r.Status == ReviewStatus.Approved && r.Rating >= 4)
                        .OrderByDescending(r => r.CreatedAt).Take(10)
                        .Select(r => new { r.Id, r.Name, r.Rating, r.Title, r.Body, r.IsVerifiedPurchase, r.CreatedAt, product = new { r.Product.Name, r.Product.Slug } })
                        .ToListAsync(ct);
                    if (reviews.Count > 0) sections.Add(new { s.Id, s.Type, s.Eyebrow, s.Title, reviews });
                    break;
                }
                default:
                    sections.Add(new { s.Id, s.Type, s.Eyebrow, s.Title, s.Subtitle, s.Text, s.ImageUrl, s.SecondImageUrl, s.CtaLabel, s.CtaLink, s.Items });
                    break;
            }
        }
        return new { sections };
    }

    private static List<string> Split(string? csv) =>
        string.IsNullOrWhiteSpace(csv) ? [] : csv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Distinct().Take(20).ToList();
}
