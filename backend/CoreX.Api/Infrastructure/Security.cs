using System.Security.Claims;
using CoreX.Api.Data;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace CoreX.Api.Infrastructure;

public static class Roles
{
    public const string Customer = "customer";
    public const string Staff = "staff";
    public const string Manager = "manager";
    public const string Admin = "admin";
    public static readonly string[] Team = [Admin, Manager, Staff];
    public static bool IsTeam(string role) => Team.Contains(role);
}

/// <summary>
/// Staff   → orders, products, inventory, reviews, messages, media.
/// Manager → everything Staff can do + categories/attributes, customers, marketing, content, shipping, reports.
/// Admin   → everything, including store settings, team accounts and logs.
/// </summary>
public static class Policies
{
    public const string Staff = "team.staff";
    public const string Manager = "team.manager";
    public const string Admin = "team.admin";
}

public static class ClaimTypesEx
{
    public const string Stamp = "corex:stamp";
}

public static class PrincipalExtensions
{
    public static int? UserId(this ClaimsPrincipal p) =>
        int.TryParse(p.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    public static string DisplayName(this ClaimsPrincipal p) => p.FindFirstValue(ClaimTypes.Name) ?? "Unknown";

    public static string? RoleName(this ClaimsPrincipal p) => p.FindFirstValue(ClaimTypes.Role);
}

/// <summary>
/// Invalidates cookies when a user is deactivated or their security stamp changes (password change, role change).
/// Results are cached briefly so we don't hit the database on every request.
/// </summary>
public static class StampValidator
{
    public static async Task ValidateAsync(CookieValidatePrincipalContext context)
    {
        var principal = context.Principal;
        var userId = principal?.UserId();
        var stamp = principal?.FindFirstValue(ClaimTypesEx.Stamp);
        if (userId is null || stamp is null)
        {
            await Reject(context);
            return;
        }

        var cache = context.HttpContext.RequestServices.GetRequiredService<IMemoryCache>();
        var key = $"stamp:{userId}:{stamp}";
        if (!cache.TryGetValue(key, out bool valid))
        {
            var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
            valid = await db.Users.AsNoTracking()
                .AnyAsync(u => u.Id == userId && u.IsActive && u.SecurityStamp == stamp);
            cache.Set(key, valid, TimeSpan.FromSeconds(30));
        }

        if (!valid) await Reject(context);
    }

    private static async Task Reject(CookieValidatePrincipalContext context)
    {
        context.RejectPrincipal();
        await context.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
    }
}

/// <summary>
/// CSRF defence for cookie-authenticated JSON APIs: unsafe requests must carry a custom header.
/// Browsers cannot attach custom headers cross-origin without a CORS preflight, which this API never grants.
/// </summary>
public sealed class ClientHeaderMiddleware(RequestDelegate next)
{
    public const string HeaderName = "X-CoreX-Client";

    public Task InvokeAsync(HttpContext ctx)
    {
        var method = ctx.Request.Method;
        var unsafeMethod = HttpMethods.IsPost(method) || HttpMethods.IsPut(method) ||
                           HttpMethods.IsPatch(method) || HttpMethods.IsDelete(method);
        // Payment gateways post back from their own sites; those endpoints verify everything with the gateway instead.
        if (unsafeMethod && ctx.Request.Path.StartsWithSegments("/api") && !ctx.Request.Path.StartsWithSegments("/api/pay") &&
            !ctx.Request.Headers.ContainsKey(HeaderName))
        {
            ctx.Response.StatusCode = StatusCodes.Status400BadRequest;
            return ctx.Response.WriteAsJsonAsync(new { error = "Missing client header." });
        }
        return next(ctx);
    }
}
