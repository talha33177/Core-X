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
[Route("api/admin/media")]
public class MediaController(AppDbContext db, MediaService media) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? folder, [FromQuery] string? q, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var query = db.MediaFiles.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(folder) && folder != "all") query = query.Where(m => m.Folder == folder);
        if (!string.IsNullOrWhiteSpace(q)) query = query.Where(m => m.FileName.Contains(q) || (m.Alt != null && m.Alt.Contains(q)));
        return Ok(await query.OrderByDescending(m => m.CreatedAt).ThenByDescending(m => m.Id).ToPagedAsync(page, 36, ct));
    }

    [HttpPost]
    [RequestSizeLimit(80 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 80 * 1024 * 1024)]
    public async Task<IActionResult> Upload([FromForm] List<IFormFile> files, [FromForm] string? folder, CancellationToken ct)
    {
        if (files.Count == 0) throw new AppException("Choose at least one image.");
        if (files.Count > 20) throw new AppException("Upload up to 20 images at a time.");
        var saved = new List<MediaFile>();
        foreach (var file in files) saved.Add(await media.SaveUploadAsync(file, folder ?? "general", ct));
        return Ok(saved);
    }

    public sealed class MediaUpdate
    {
        [MaxLength(200)] public string? Alt { get; set; }
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, MediaUpdate input, CancellationToken ct)
    {
        var file = await db.MediaFiles.FirstOrDefaultAsync(m => m.Id == id, ct) ?? throw new AppException("File not found.", 404);
        file.Alt = input.Alt?.Trim();
        await db.SaveChangesAsync(ct);
        return Ok(file);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var file = await db.MediaFiles.FirstOrDefaultAsync(m => m.Id == id, ct) ?? throw new AppException("File not found.", 404);
        var inUse = await db.ProductImages.AnyAsync(i => i.Url == file.Url, ct) ||
                    await db.Banners.AnyAsync(b => b.ImageUrl == file.Url || b.MobileImageUrl == file.Url, ct) ||
                    await db.Categories.AnyAsync(c => c.ImageUrl == file.Url || c.BannerUrl == file.Url, ct) ||
                    await db.Settings.AnyAsync(s => s.Value.Contains(file.Url), ct);
        if (inUse) throw new AppException("This image is still used by a product, banner, category or setting. Replace it there first.");
        await media.DeleteAsync(file, ct);
        return Ok(new { ok = true });
    }
}

[ApiController]
[Authorize(Policy = Policies.Staff)]
[Route("api/admin")]
public class EngagementController(AppDbContext db, ActivityLogger activity) : ControllerBase
{
    // ───────────── reviews ─────────────

    [HttpGet("reviews")]
    public async Task<IActionResult> Reviews([FromQuery] string? status, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var query = db.Reviews.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(status) && status != "all") query = query.Where(r => r.Status == status);
        var result = await query.OrderByDescending(r => r.CreatedAt)
            .Select(r => new
            {
                r.Id, r.Name, r.Email, r.Rating, r.Title, r.Body, r.Status, r.IsVerifiedPurchase, r.AdminReply, r.CreatedAt,
                product = new { r.Product.Id, r.Product.Name, r.Product.Slug, image = r.Product.Images.OrderBy(i => i.SortOrder).Select(i => i.ThumbUrl ?? i.Url).FirstOrDefault() },
            })
            .ToPagedAsync(page, 20, ct);
        var counts = await db.Reviews.GroupBy(r => r.Status).Select(g => new { status = g.Key, count = g.Count() }).ToListAsync(ct);
        return Ok(new { result.Items, result.Total, result.Page, result.PageSize, result.TotalPages, counts });
    }

    public sealed class ReviewUpdate
    {
        [Required] public string Status { get; set; } = ReviewStatus.Approved;
        [MaxLength(2000)] public string? AdminReply { get; set; }
    }

    [HttpPut("reviews/{id:int}")]
    public async Task<IActionResult> UpdateReview(int id, ReviewUpdate input, CancellationToken ct)
    {
        if (input.Status is not (ReviewStatus.Approved or ReviewStatus.Pending or ReviewStatus.Rejected)) throw new AppException("Unknown status.");
        var review = await db.Reviews.FirstOrDefaultAsync(r => r.Id == id, ct) ?? throw new AppException("Review not found.", 404);
        review.Status = input.Status;
        review.AdminReply = string.IsNullOrWhiteSpace(input.AdminReply) ? null : input.AdminReply.Trim();
        await db.SaveChangesAsync(ct);
        await StockTools.RecomputeRatingAsync(db, review.ProductId, ct);
        await activity.LogAsync("review." + input.Status, "review", id);
        return Ok(new { ok = true });
    }

    [HttpDelete("reviews/{id:int}")]
    public async Task<IActionResult> DeleteReview(int id, CancellationToken ct)
    {
        var review = await db.Reviews.FirstOrDefaultAsync(r => r.Id == id, ct) ?? throw new AppException("Review not found.", 404);
        db.Reviews.Remove(review);
        await db.SaveChangesAsync(ct);
        await StockTools.RecomputeRatingAsync(db, review.ProductId, ct);
        return Ok(new { ok = true });
    }

    // ───────────── contact messages ─────────────

    [HttpGet("messages")]
    public async Task<IActionResult> Messages([FromQuery] string? filter, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var query = db.ContactMessages.AsNoTracking();
        if (filter == "unread") query = query.Where(m => !m.IsRead);
        return Ok(await query.OrderByDescending(m => m.CreatedAt).ToPagedAsync(page, 20, ct));
    }

    [HttpPut("messages/{id:int}/read")]
    public async Task<IActionResult> MarkRead(int id, [FromQuery] bool read = true, CancellationToken ct = default)
    {
        await db.ContactMessages.Where(m => m.Id == id).ExecuteUpdateAsync(s => s.SetProperty(m => m.IsRead, read), ct);
        return Ok(new { ok = true });
    }

    [HttpDelete("messages/{id:int}")]
    public async Task<IActionResult> DeleteMessage(int id, CancellationToken ct)
    {
        await db.ContactMessages.Where(m => m.Id == id).ExecuteDeleteAsync(ct);
        return Ok(new { ok = true });
    }

    // ───────────── newsletter subscribers ─────────────

    [HttpGet("subscribers")]
    [Authorize(Policy = Policies.Manager)]
    public async Task<IActionResult> Subscribers([FromQuery] string? q, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var query = db.Subscribers.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(q)) query = query.Where(s => s.Email.Contains(q));
        return Ok(await query.OrderByDescending(s => s.CreatedAt).ToPagedAsync(page, 30, ct));
    }

    [HttpGet("subscribers/export")]
    [Authorize(Policy = Policies.Manager)]
    public async Task<IActionResult> ExportSubscribers(CancellationToken ct)
    {
        var rows = await db.Subscribers.AsNoTracking().Where(s => s.IsActive).OrderBy(s => s.CreatedAt).ToListAsync(ct);
        var csv = CsvWriter.Build(["Email", "Subscribed (UTC)"], rows.Select(r => new object?[] { r.Email, r.CreatedAt }));
        return File(System.Text.Encoding.UTF8.GetBytes(csv), "text/csv", $"subscribers-{DateTime.UtcNow:yyyyMMdd}.csv");
    }

    [HttpDelete("subscribers/{id:int}")]
    [Authorize(Policy = Policies.Manager)]
    public async Task<IActionResult> DeleteSubscriber(int id, CancellationToken ct)
    {
        await db.Subscribers.Where(s => s.Id == id).ExecuteDeleteAsync(ct);
        return Ok(new { ok = true });
    }
}
