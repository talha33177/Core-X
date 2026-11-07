using System.Security.Claims;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Services;

public sealed class AuthService(AppDbContext db, IHttpContextAccessor http)
{
    private static readonly PasswordHasher<User> Hasher = new();
    private static readonly string DummyHash = Hasher.HashPassword(new User(), Guid.NewGuid().ToString());
    public const int MinPasswordLength = 8;

    public static string Hash(User user, string password) => Hasher.HashPassword(user, password);

    public static void ValidatePassword(string? password)
    {
        if (string.IsNullOrEmpty(password) || password.Length < MinPasswordLength)
            throw new AppException($"Password must be at least {MinPasswordLength} characters.");
        if (password.Length > 128) throw new AppException("Password is too long.");
    }

    /// <summary>Verifies credentials in constant-ish time and upgrades legacy hashes transparently.</summary>
    public async Task<User?> CheckCredentialsAsync(string email, string password, CancellationToken ct = default)
    {
        var normalized = email.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalized, ct);
        if (user?.PasswordHash is null)
        {
            Hasher.VerifyHashedPassword(new User(), DummyHash, password);
            return null;
        }
        var result = Hasher.VerifyHashedPassword(user, user.PasswordHash, password);
        if (result == PasswordVerificationResult.Failed) return null;
        if (result == PasswordVerificationResult.SuccessRehashNeeded)
        {
            user.PasswordHash = Hash(user, password);
            await db.SaveChangesAsync(ct);
        }
        return user;
    }

    public async Task SignInAsync(User user, bool remember)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.Name),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.Role, user.Role),
            new(ClaimTypesEx.Stamp, user.SecurityStamp),
        };
        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        var props = new AuthenticationProperties
        {
            IsPersistent = remember,
            ExpiresUtc = remember ? DateTimeOffset.UtcNow.AddDays(30) : null,
            AllowRefresh = true,
        };
        await http.HttpContext!.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity), props);
        user.LastLoginAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
    }

    public Task SignOutAsync() => http.HttpContext!.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);

    public async Task<string> CreateResetTokenAsync(User user, CancellationToken ct = default)
    {
        var token = Text.RandomToken(32);
        // Only one live token per user.
        await db.PasswordResetTokens.Where(t => t.UserId == user.Id && t.UsedAt == null).ExecuteDeleteAsync(ct);
        db.PasswordResetTokens.Add(new PasswordResetToken
        {
            UserId = user.Id,
            TokenHash = Text.Sha256(token),
            ExpiresAt = DateTime.UtcNow.AddMinutes(60),
        });
        await db.SaveChangesAsync(ct);
        return token;
    }

    public async Task<User?> ConsumeResetTokenAsync(string token, CancellationToken ct = default)
    {
        var hash = Text.Sha256(token);
        var row = await db.PasswordResetTokens.Include(t => t.User)
            .FirstOrDefaultAsync(t => t.TokenHash == hash && t.UsedAt == null && t.ExpiresAt > DateTime.UtcNow, ct);
        if (row is null) return null;
        row.UsedAt = DateTime.UtcNow;
        return row.User;
    }

    /// <summary>Changes the password and rotates the security stamp, signing out other sessions.</summary>
    public static void SetPassword(User user, string password)
    {
        ValidatePassword(password);
        user.PasswordHash = Hash(user, password);
        user.SecurityStamp = Guid.NewGuid().ToString("N");
        user.UpdatedAt = DateTime.UtcNow;
    }
}
