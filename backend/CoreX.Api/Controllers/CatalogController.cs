using System.ComponentModel.DataAnnotations;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace CoreX.Api.Controllers;

[ApiController]
[Route("api")]
public class CatalogController(AppDbContext db, CatalogService catalog, SettingsService settings, Microsoft.Extensions.Caching.Memory.IMemoryCache cache) : ControllerBase
{
    [HttpGet("products")]
    public async Task<IActionResult> List([FromQuery] ProductFilter filter, CancellationToken ct)
    {
        // The listing runs about ten queries. Plain browsing (no free-text search or price range) is
        // cached briefly, so shoppers paging through a category don't hit the database every time.
        // Admin edits show up on the storefront within the cache time.
        if (!string.IsNullOrWhiteSpace(filter.Q) || filter.MinPrice is not null || filter.MaxPrice is not null)
            return Ok(await catalog.ListAsync(filter, ct));

        var key = $"catalog:list:{filter.Category}|{filter.Sizes}|{filter.Colors}|{filter.Gender}|{filter.Tag}|{filter.InStock}|{filter.OnSale}|{filter.Featured}|{filter.Sort}|{filter.Page}|{filter.PageSize}";
        if (!cache.TryGetValue(key, out object? result) || result is null)
        {
            result = await catalog.ListAsync(filter, ct);
            if (result.GetType().GetProperty("notFound") is null) // don't cache unknown-category answers
                cache.Set(key, result, TimeSpan.FromSeconds(30));
        }
        return Ok(result);
    }

    [HttpGet("products/{slug}")]
    public async Task<IActionResult> Detail(string slug, CancellationToken ct)
    {
        var preview = User.RoleName() is string role && Roles.IsTeam(role);
        var product = await catalog.DetailAsync(slug, preview, ct);
        return product is null ? NotFound(new { error = "Product not found." }) : Ok(product);
    }

    public sealed class IdsRequest
    {
        [MaxLength(60)] public List<int> Ids { get; set; } = [];
    }

    /// <summary>Cards for wishlist / recently-viewed lists stored in the browser.</summary>
    [HttpPost("products/by-ids")]
    public async Task<IActionResult> ByIds(IdsRequest req, CancellationToken ct)
    {
        var ids = req.Ids.Distinct().Take(60).ToList();
        var cards = await catalog.CardsAsync(catalog.Visible().Where(p => ids.Contains(p.Id)).OrderBy(p => p.Id), ct);
        return Ok(ids.Select(id => cards.FirstOrDefault(c => c.Id == id)).Where(c => c is not null));
    }

    [HttpGet("search/suggest")]
    public async Task<IActionResult> Suggest([FromQuery] string? q, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(q) || q.Trim().Length < 2) return Ok(new { products = Array.Empty<object>(), categories = Array.Empty<object>() });
        var term = q.Trim();
        var products = await catalog.CardsAsync(catalog.Visible()
            .Where(p => p.Name.Contains(term) || p.Tags.Contains(term) || (p.Sku != null && p.Sku.Contains(term)) || (p.Category != null && p.Category.Name.Contains(term)))
            .OrderByDescending(p => p.Name.StartsWith(term)).ThenByDescending(p => p.SalesCount).ThenBy(p => p.Id).Take(6), ct);
        var categories = await db.Categories.AsNoTracking()
            .Where(c => c.IsActive && c.Name.Contains(term)).OrderBy(c => c.SortOrder).Take(4)
            .Select(c => new { c.Name, c.Slug }).ToListAsync(ct);
        return Ok(new { products, categories });
    }

    [HttpGet("products/{slug}/reviews")]
    public async Task<IActionResult> Reviews(string slug, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var productId = await db.Products.Where(p => p.Slug == slug).Select(p => (int?)p.Id).FirstOrDefaultAsync(ct);
        if (productId is null) return NotFound(new { error = "Product not found." });
        var result = await db.Reviews.AsNoTracking()
            .Where(r => r.ProductId == productId && r.Status == ReviewStatus.Approved)
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new { r.Id, r.Name, r.Rating, r.Title, r.Body, r.IsVerifiedPurchase, r.AdminReply, r.CreatedAt })
            .ToPagedAsync(page, 6, ct);
        return Ok(result);
    }

    public sealed class ReviewRequest
    {
        [Range(1, 5)] public int Rating { get; set; }
        [Required, MaxLength(120)] public string Name { get; set; } = "";
        [EmailAddress, MaxLength(200)] public string? Email { get; set; }
        [MaxLength(200)] public string? Title { get; set; }
        [Required, MinLength(10), MaxLength(4000)] public string Body { get; set; } = "";
    }

    [HttpPost("products/{slug}/reviews")]
    [EnableRateLimiting("forms")]
    public async Task<IActionResult> AddReview(string slug, ReviewRequest req, CancellationToken ct)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        if (!commerce.EnableReviews) throw new AppException("Reviews are turned off.");
        var userId = User.UserId();
        if (userId is null && !commerce.AllowGuestReviews) throw new AppException("Please sign in to write a review.", 401);

        var product = await db.Products.Where(p => p.Slug == slug && p.Status == ProductStatus.Active).Select(p => new { p.Id }).FirstOrDefaultAsync(ct)
                      ?? throw new AppException("Product not found.", 404);

        var verified = false;
        if (userId is not null)
        {
            if (await db.Reviews.AnyAsync(r => r.ProductId == product.Id && r.UserId == userId, ct))
                throw new AppException("You've already reviewed this product. Thank you!");
            verified = await db.OrderItems.AnyAsync(i => i.ProductId == product.Id && i.Order.UserId == userId && i.Order.Status == OrderStatus.Delivered, ct);
        }

        var review = new Review
        {
            ProductId = product.Id, UserId = userId, Name = req.Name.Trim(), Email = req.Email?.Trim(), Rating = req.Rating,
            Title = req.Title?.Trim(), Body = req.Body.Trim(), IsVerifiedPurchase = verified,
            Status = commerce.ReviewsRequireApproval ? ReviewStatus.Pending : ReviewStatus.Approved,
        };
        db.Reviews.Add(review);
        await db.SaveChangesAsync(ct);
        if (review.Status == ReviewStatus.Approved) await StockTools.RecomputeRatingAsync(db, product.Id, ct);

        return Ok(new
        {
            ok = true,
            message = review.Status == ReviewStatus.Pending ? "Thank you! Your review will appear once it's approved." : "Thank you for your review!",
        });
    }
}
