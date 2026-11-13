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
public class StoreController(AppDbContext db, StoreBootstrapService bootstrap, CatalogService catalog, Notifier notifier, Microsoft.Extensions.Caching.Memory.IMemoryCache cache) : ControllerBase
{
    [HttpGet("store")]
    public async Task<IActionResult> Bootstrap(CancellationToken ct) => Ok(await bootstrap.GetAsync(ct));

    // The homepage runs one query per section, so it is cached briefly. Admin edits show within the cache time.
    [HttpGet("store/home")]
    public async Task<IActionResult> Home(CancellationToken ct)
    {
        if (!cache.TryGetValue("catalog:home", out object? home) || home is null)
        {
            home = await catalog.HomeAsync(ct);
            cache.Set("catalog:home", home, TimeSpan.FromSeconds(30));
        }
        return Ok(home);
    }

    [HttpGet("pages/{slug}")]
    public async Task<IActionResult> GetPage(string slug, CancellationToken ct)
    {
        var page = await db.Pages.AsNoTracking()
            .Where(p => p.Slug == slug && p.IsPublished)
            .Select(p => new { p.Title, p.Slug, p.Content, p.SeoTitle, p.SeoDescription, p.UpdatedAt })
            .FirstOrDefaultAsync(ct);
        return page is null ? NotFound(new { error = "Page not found." }) : Ok(page);
    }

    public sealed class ContactRequest
    {
        [Required, MaxLength(120)] public string Name { get; set; } = "";
        [Required, EmailAddress, MaxLength(200)] public string Email { get; set; } = "";
        [MaxLength(30)] public string? Phone { get; set; }
        [MaxLength(200)] public string? Subject { get; set; }
        [Required, MinLength(5), MaxLength(4000)] public string Message { get; set; } = "";
        /// <summary>Honeypot — real users never fill this.</summary>
        public string? Website { get; set; }
    }

    [HttpPost("contact")]
    [EnableRateLimiting("forms")]
    public async Task<IActionResult> Contact(ContactRequest req, CancellationToken ct)
    {
        if (!string.IsNullOrEmpty(req.Website)) return Ok(new { ok = true });
        var msg = new ContactMessage
        {
            Name = req.Name.Trim(), Email = req.Email.Trim(), Phone = req.Phone?.Trim(),
            Subject = req.Subject?.Trim(), Message = req.Message.Trim(),
        };
        db.ContactMessages.Add(msg);
        await db.SaveChangesAsync(ct);
        await notifier.ContactAsync(msg);
        return Ok(new { ok = true });
    }

    public sealed class NewsletterRequest
    {
        [Required, EmailAddress, MaxLength(200)] public string Email { get; set; } = "";
    }

    [HttpPost("newsletter")]
    [EnableRateLimiting("forms")]
    public async Task<IActionResult> Subscribe(NewsletterRequest req, CancellationToken ct)
    {
        var email = req.Email.Trim().ToLowerInvariant();
        var existing = await db.Subscribers.FirstOrDefaultAsync(s => s.Email == email, ct);
        if (existing is null) db.Subscribers.Add(new Subscriber { Email = email });
        else existing.IsActive = true;
        await db.SaveChangesAsync(ct);
        return Ok(new { ok = true, message = "You're on the list — welcome to the circle! 🌸" });
    }
}
