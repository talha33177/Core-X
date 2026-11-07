using System.ComponentModel.DataAnnotations;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(AppDbContext db, AuthService auth, Notifier notifier, SettingsService settings) : ControllerBase
{
    public sealed class RegisterRequest
    {
        [Required, MaxLength(120)] public string Name { get; set; } = "";
        [Required, EmailAddress, MaxLength(200)] public string Email { get; set; } = "";
        [MaxLength(30)] public string? Phone { get; set; }
        [Required, MaxLength(128)] public string Password { get; set; } = "";
    }

    [HttpPost("register")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Register(RegisterRequest req, CancellationToken ct)
    {
        AuthService.ValidatePassword(req.Password);
        var email = req.Email.Trim().ToLowerInvariant();
        if (await db.Users.AnyAsync(u => u.Email == email, ct))
            throw new AppException("An account with this email already exists. Try signing in instead.");

        string? phone = null;
        if (!string.IsNullOrWhiteSpace(req.Phone))
        {
            var commerce = await settings.GetAsync<CommerceSettings>(ct);
            phone = (commerce.Country == "BD" ? Phone.NormalizeBd(req.Phone) : Phone.NormalizeAny(req.Phone))
                    ?? throw new AppException("Please enter a valid phone number.");
        }

        var user = new User { Name = req.Name.Trim(), Email = email, Phone = phone, Role = Roles.Customer };
        user.PasswordHash = AuthService.Hash(user, req.Password);
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        await auth.SignInAsync(user, remember: true);
        await notifier.WelcomeAsync(user);
        return Ok(Me(user));
    }

    public sealed class LoginRequest
    {
        /// <summary>An email address, or the username of a team account.</summary>
        [Required, MaxLength(200)] public string Email { get; set; } = "";
        [Required, MaxLength(128)] public string Password { get; set; } = "";
        public bool Remember { get; set; } = true;
    }

    [HttpPost("login")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Login(LoginRequest req, CancellationToken ct)
    {
        var user = await auth.CheckCredentialsAsync(req.Email, req.Password, ct);
        if (user is null) throw new AppException("Incorrect sign-in details.", 401);
        if (!user.IsActive) throw new AppException("This account has been disabled. Please contact support.", 403);
        await auth.SignInAsync(user, req.Remember);
        return Ok(Me(user));
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        await auth.SignOutAsync();
        return Ok(new { ok = true });
    }

    [HttpGet("me")]
    public async Task<IActionResult> GetMe(CancellationToken ct)
    {
        var id = User.UserId();
        if (id is null) return Ok(null);
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id && u.IsActive, ct);
        return Ok(user is null ? null : Me(user));
    }

    public sealed class ForgotRequest
    {
        [Required, EmailAddress, MaxLength(200)] public string Email { get; set; } = "";
    }

    [HttpPost("forgot-password")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Forgot(ForgotRequest req, CancellationToken ct)
    {
        var email = req.Email.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email && u.IsActive, ct);
        if (user is not null)
        {
            var token = await auth.CreateResetTokenAsync(user, ct);
            await notifier.PasswordResetAsync(user, token);
        }
        // Same answer either way so the endpoint can't be used to discover accounts.
        return Ok(new { ok = true, message = "If an account exists for that email, a reset link is on its way." });
    }

    public sealed class ResetRequest
    {
        [Required, MaxLength(200)] public string Token { get; set; } = "";
        [Required, MaxLength(128)] public string Password { get; set; } = "";
    }

    [HttpPost("reset-password")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Reset(ResetRequest req, CancellationToken ct)
    {
        AuthService.ValidatePassword(req.Password);
        var user = await auth.ConsumeResetTokenAsync(req.Token, ct)
                   ?? throw new AppException("This reset link is invalid or has expired. Please request a new one.");
        AuthService.SetPassword(user, req.Password);
        await db.SaveChangesAsync(ct);
        return Ok(new { ok = true, message = "Your password has been updated. You can sign in now." });
    }

    internal static object Me(User u) => new
    {
        u.Id, u.Name, u.Email, u.Phone, u.Role,
        isTeam = Roles.IsTeam(u.Role),
    };
}

[ApiController]
[Authorize]
[Route("api/account")]
public class AccountController(AppDbContext db, AuthService auth, CatalogService catalog, OrderService orders, SettingsService settings) : ControllerBase
{
    private int Uid => User.UserId() ?? throw new AppException("Please sign in.", 401);

    public sealed class ProfileRequest
    {
        [Required, MaxLength(120)] public string Name { get; set; } = "";
        [MaxLength(30)] public string? Phone { get; set; }
    }

    [HttpGet("profile")]
    public async Task<IActionResult> Profile(CancellationToken ct)
    {
        var u = await db.Users.AsNoTracking().Where(x => x.Id == Uid)
            .Select(x => new { x.Name, x.Email, x.Phone, x.CreatedAt, orders = x.Orders.Count, spent = x.Orders.Where(o => o.Status != OrderStatus.Cancelled).Sum(o => (decimal?)o.Total) ?? 0 })
            .FirstOrDefaultAsync(ct);
        return Ok(u);
    }

    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile(ProfileRequest req, CancellationToken ct)
    {
        var user = await db.Users.FirstAsync(u => u.Id == Uid, ct);
        string? phone = null;
        if (!string.IsNullOrWhiteSpace(req.Phone))
        {
            var commerce = await settings.GetAsync<CommerceSettings>(ct);
            phone = (commerce.Country == "BD" ? Phone.NormalizeBd(req.Phone) : Phone.NormalizeAny(req.Phone))
                    ?? throw new AppException("Please enter a valid phone number.");
        }
        user.Name = req.Name.Trim();
        user.Phone = phone;
        user.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(AuthController.Me(user));
    }

    public sealed class PasswordRequest
    {
        [Required, MaxLength(128)] public string CurrentPassword { get; set; } = "";
        [Required, MaxLength(128)] public string NewPassword { get; set; } = "";
    }

    [HttpPost("password")]
    public async Task<IActionResult> ChangePassword(PasswordRequest req, CancellationToken ct)
    {
        var current = await db.Users.AsNoTracking().FirstAsync(u => u.Id == Uid, ct);
        var user = await auth.CheckCredentialsAsync(current.Email, req.CurrentPassword, ct)
                   ?? throw new AppException("Your current password is incorrect.");
        AuthService.SetPassword(user, req.NewPassword);
        await db.SaveChangesAsync(ct);
        await auth.SignInAsync(user, remember: true); // refresh cookie with the new security stamp
        return Ok(new { ok = true, message = "Password updated." });
    }

    // ───────────── addresses ─────────────

    public sealed class AddressRequest
    {
        [MaxLength(40)] public string? Label { get; set; }
        [Required, MaxLength(120)] public string Name { get; set; } = "";
        [Required, MaxLength(30)] public string Phone { get; set; } = "";
        [Required, MaxLength(500)] public string Line { get; set; } = "";
        [MaxLength(120)] public string? Area { get; set; }
        [MaxLength(120)] public string? City { get; set; }
        public int? ZoneId { get; set; }
        public bool IsDefault { get; set; }
    }

    [HttpGet("addresses")]
    public async Task<IActionResult> Addresses(CancellationToken ct) =>
        Ok(await db.Addresses.AsNoTracking().Where(a => a.UserId == Uid).OrderByDescending(a => a.IsDefault).ThenByDescending(a => a.CreatedAt)
            .Select(a => new { a.Id, a.Label, a.Name, a.Phone, a.Line, a.Area, a.City, a.ZoneId, a.IsDefault }).ToListAsync(ct));

    [HttpPost("addresses")]
    public async Task<IActionResult> AddAddress(AddressRequest req, CancellationToken ct)
    {
        var address = new Address { UserId = Uid };
        await ApplyAsync(address, req, ct);
        db.Addresses.Add(address);
        await db.SaveChangesAsync(ct);
        return Ok(new { address.Id });
    }

    [HttpPut("addresses/{id:int}")]
    public async Task<IActionResult> UpdateAddress(int id, AddressRequest req, CancellationToken ct)
    {
        var address = await db.Addresses.FirstOrDefaultAsync(a => a.Id == id && a.UserId == Uid, ct) ?? throw new AppException("Address not found.", 404);
        await ApplyAsync(address, req, ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { address.Id });
    }

    [HttpDelete("addresses/{id:int}")]
    public async Task<IActionResult> DeleteAddress(int id, CancellationToken ct)
    {
        await db.Addresses.Where(a => a.Id == id && a.UserId == Uid).ExecuteDeleteAsync(ct);
        return Ok(new { ok = true });
    }

    private async Task ApplyAsync(Address a, AddressRequest req, CancellationToken ct)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        a.Phone = (commerce.Country == "BD" ? Phone.NormalizeBd(req.Phone) : Phone.NormalizeAny(req.Phone))
                  ?? throw new AppException("Please enter a valid phone number.");
        a.Label = req.Label?.Trim();
        a.Name = req.Name.Trim();
        a.Line = req.Line.Trim();
        a.Area = req.Area?.Trim();
        a.City = req.City?.Trim() ?? "";
        a.ZoneId = req.ZoneId;
        var count = await db.Addresses.CountAsync(x => x.UserId == a.UserId && x.Id != a.Id, ct);
        a.IsDefault = req.IsDefault || count == 0;
        if (a.IsDefault)
            await db.Addresses.Where(x => x.UserId == a.UserId && x.Id != a.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsDefault, false), ct);
    }

    // ───────────── orders ─────────────

    [HttpGet("orders")]
    public async Task<IActionResult> Orders([FromQuery] int page = 1, CancellationToken ct = default) =>
        Ok(await db.Orders.AsNoTracking().Where(o => o.UserId == Uid).OrderByDescending(o => o.CreatedAt)
            .Select(o => new
            {
                o.OrderNumber, o.AccessKey, o.Status, o.PaymentStatus, o.Total, o.CreatedAt,
                itemCount = o.Items.Sum(i => i.Quantity),
                images = o.Items.Select(i => i.ImageUrl).Take(3).ToList(),
            })
            .ToPagedAsync(page, 10, ct));

    [HttpGet("orders/{number}")]
    public async Task<IActionResult> Order(string number, CancellationToken ct)
    {
        var order = await db.Orders.AsNoTracking().Include(o => o.Items).Include(o => o.Events).AsSplitQuery()
            .FirstOrDefaultAsync(o => o.OrderNumber == number && o.UserId == Uid, ct);
        return order is null ? NotFound(new { error = "Order not found." }) : Ok(await OrderViews.PublicAsync(order, settings, full: true));
    }

    [HttpPost("orders/{number}/cancel")]
    public async Task<IActionResult> Cancel(string number, CancellationToken ct)
    {
        var order = await db.Orders.Include(o => o.Items).Include(o => o.Events)
            .FirstOrDefaultAsync(o => o.OrderNumber == number && o.UserId == Uid, ct) ?? throw new AppException("Order not found.", 404);
        if (order.Status != OrderStatus.Pending) throw new AppException("This order can no longer be cancelled online. Please contact us.");
        await orders.UpdateStatusAsync(order, OrderStatus.Cancelled, "Cancelled by customer", notify: true, actor: order.CustomerName, ct);
        return Ok(new { ok = true });
    }

    // ───────────── wishlist ─────────────

    [HttpGet("wishlist")]
    public async Task<IActionResult> Wishlist(CancellationToken ct)
    {
        var ids = await db.WishlistItems.Where(w => w.UserId == Uid).OrderByDescending(w => w.CreatedAt).Select(w => w.ProductId).ToListAsync(ct);
        var cards = await catalog.CardsAsync(catalog.Visible().Where(p => ids.Contains(p.Id)).OrderBy(p => p.Id), ct);
        return Ok(new { ids, products = ids.Select(id => cards.FirstOrDefault(c => c.Id == id)).Where(c => c is not null) });
    }

    public sealed class WishlistSync
    {
        public List<int> Ids { get; set; } = [];
    }

    /// <summary>Merges a guest's local wishlist into the account and returns the combined ids.</summary>
    [HttpPost("wishlist/sync")]
    public async Task<IActionResult> Sync(WishlistSync req, CancellationToken ct)
    {
        var existing = await db.WishlistItems.Where(w => w.UserId == Uid).Select(w => w.ProductId).ToListAsync(ct);
        var valid = await db.Products.Where(p => req.Ids.Contains(p.Id)).Select(p => p.Id).ToListAsync(ct);
        foreach (var id in valid.Except(existing).Take(100)) db.WishlistItems.Add(new WishlistItem { UserId = Uid, ProductId = id });
        await db.SaveChangesAsync(ct);
        return Ok(await db.WishlistItems.Where(w => w.UserId == Uid).Select(w => w.ProductId).ToListAsync(ct));
    }

    [HttpPost("wishlist/{productId:int}")]
    public async Task<IActionResult> AddWish(int productId, CancellationToken ct)
    {
        if (!await db.WishlistItems.AnyAsync(w => w.UserId == Uid && w.ProductId == productId, ct) &&
            await db.Products.AnyAsync(p => p.Id == productId, ct))
        {
            db.WishlistItems.Add(new WishlistItem { UserId = Uid, ProductId = productId });
            await db.SaveChangesAsync(ct);
        }
        return Ok(new { ok = true });
    }

    [HttpDelete("wishlist/{productId:int}")]
    public async Task<IActionResult> RemoveWish(int productId, CancellationToken ct)
    {
        await db.WishlistItems.Where(w => w.UserId == Uid && w.ProductId == productId).ExecuteDeleteAsync(ct);
        return Ok(new { ok = true });
    }
}
