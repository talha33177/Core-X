using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.RegularExpressions;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers.Admin;

[ApiController]
[Authorize(Policy = Policies.Staff)]
[Route("api/admin/settings")]
public partial class SettingsController(SettingsService settings, Notifier notifier, ActivityLogger activity) : ControllerBase
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly HashSet<string> ManagerGroups = new(StringComparer.OrdinalIgnoreCase) { HomepageSettings.Key, NavigationSettings.Key };

    private bool Allowed(string group) =>
        User.IsInRole(Roles.Admin) || (ManagerGroups.Contains(group) && User.IsInRole(Roles.Manager));

    [HttpGet("{group}")]
    public async Task<IActionResult> Get(string group, CancellationToken ct)
    {
        if (!SettingsService.Groups.TryGetValue(group, out var type)) return NotFound(new { error = "Unknown settings group." });
        if (!Allowed(group)) return Forbid();
        var value = await settings.GetAsync(group.ToLowerInvariant(), type, ct);
        // Secrets never leave the server: the admin sees only whether each one is saved.
        var secrets = new Dictionary<string, bool>();
        switch (value)
        {
            case SmtpSettings smtp:
                var hasPassword = !string.IsNullOrEmpty(smtp.Password);
                smtp.Password = "";
                return Ok(new { value = smtp, hasPassword });
            case SmsSettings sms:
                secrets["apiKey"] = Mask(sms.ApiKey, v => sms.ApiKey = v);
                break;
            case CourierSettings courier:
                secrets["steadfast.secretKey"] = Mask(courier.Steadfast.SecretKey, v => courier.Steadfast.SecretKey = v);
                secrets["pathao.clientSecret"] = Mask(courier.Pathao.ClientSecret, v => courier.Pathao.ClientSecret = v);
                secrets["pathao.password"] = Mask(courier.Pathao.Password, v => courier.Pathao.Password = v);
                break;
            case PaymentSettings payments:
                foreach (var m in payments.Methods)
                {
                    secrets[$"{m.Key}.merchantSecret"] = Mask(m.MerchantSecret, v => m.MerchantSecret = v);
                    secrets[$"{m.Key}.merchantPassword"] = Mask(m.MerchantPassword, v => m.MerchantPassword = v);
                }
                break;
        }
        return Ok(new { value, secrets });

        static bool Mask(string current, Action<string> set)
        {
            set("");
            return !string.IsNullOrEmpty(current);
        }
    }

    /// <summary>An empty secret keeps the saved one; anything else is encrypted.</summary>
    private string KeepOrProtect(string? incoming, string saved) =>
        string.IsNullOrEmpty(incoming) ? saved : settings.Protect(incoming.Trim());

    [HttpPut("{group}")]
    public async Task<IActionResult> Save(string group, [FromBody] JsonElement body, CancellationToken ct)
    {
        if (!SettingsService.Groups.TryGetValue(group, out var type)) return NotFound(new { error = "Unknown settings group." });
        if (!Allowed(group)) return Forbid();
        var key = group.ToLowerInvariant();
        object value;
        try
        {
            value = body.Deserialize(type, Json) ?? throw new AppException("Invalid settings payload.");
        }
        catch (JsonException ex)
        {
            throw new AppException("Invalid settings payload: " + ex.Message);
        }

        switch (value)
        {
            case ThemeSettings theme:
                foreach (var c in new[] { theme.PrimaryColor, theme.PrimaryDarkColor, theme.AccentColor, theme.BlushColor, theme.InkColor, theme.AnnouncementBackground, theme.AnnouncementTextColor })
                    if (!HexColor().IsMatch(c ?? "")) throw new AppException($"\"{c}\" isn't a valid colour. Use the #RRGGBB format.");
                theme.AnnouncementMessages = theme.AnnouncementMessages.Select(m => m.Trim()).Where(m => m.Length > 0).Take(10).ToList();
                break;
            case CommerceSettings commerce:
                commerce.Decimals = Math.Clamp(commerce.Decimals, 0, 3);
                commerce.LowStockThreshold = Math.Clamp(commerce.LowStockThreshold, 0, 1000);
                commerce.MaxQuantityPerItem = Math.Clamp(commerce.MaxQuantityPerItem, 1, 1000);
                commerce.OrderPrefix = Regex.Replace(commerce.OrderPrefix ?? "", "[^A-Za-z0-9]", "").ToUpperInvariant();
                if (commerce.OrderPrefix.Length > 8) commerce.OrderPrefix = commerce.OrderPrefix[..8];
                commerce.UnpaidOnlineOrderMinutes = Math.Clamp(commerce.UnpaidOnlineOrderMinutes, 0, 7 * 24 * 60);
                if (commerce.UnpaidOnlineOrderMinutes is > 0 and < 15) commerce.UnpaidOnlineOrderMinutes = 15;
                break;
            case PaymentSettings payments:
            {
                var saved = (await settings.GetAsync<PaymentSettings>(ct)).Methods;
                payments.Methods = payments.Methods.Where(m => !string.IsNullOrWhiteSpace(m.Key) && !string.IsNullOrWhiteSpace(m.Title)).ToList();
                foreach (var m in payments.Methods)
                {
                    var before = saved.FirstOrDefault(x => x.Key == m.Key);
                    m.Key = Text.Slugify(m.Key);
                    m.FeePercent = Math.Round(Math.Clamp(m.FeePercent, 0, 20), 2);
                    m.UssdCode = (m.UssdCode ?? "").Trim();
                    m.AccountNumber = (m.AccountNumber ?? "").Trim();
                    m.MerchantId = (m.MerchantId ?? "").Trim();
                    m.MerchantUsername = (m.MerchantUsername ?? "").Trim();
                    m.MerchantSecret = KeepOrProtect(m.MerchantSecret, before?.MerchantSecret ?? "");
                    m.MerchantPassword = KeepOrProtect(m.MerchantPassword, before?.MerchantPassword ?? "");
                    if (m.Type == "manual" && m.Enabled && m.AccountNumber.Length == 0)
                        throw new AppException($"Add your {m.Title} number before turning it on, so customers know where to send money.");
                    if (m.Type == "gateway")
                    {
                        if (!PaymentGateways.Providers.Contains(m.Provider)) throw new AppException($"Choose a gateway for {m.Title}.");
                        m.FeePercent = 0;
                        if (m.Enabled && !PaymentGateways.IsConfigured(m))
                            throw new AppException($"Fill in all the {PaymentGateways.ProviderTitle(m.Provider)} details before turning {m.Title} on.");
                    }
                    else
                    {
                        m.MerchantSecret = m.MerchantPassword = "";
                    }
                }
                if (payments.Methods.Select(m => m.Key).Distinct().Count() != payments.Methods.Count) throw new AppException("Each payment method needs a unique key.");
                if (!payments.Methods.Any(m => m.Enabled)) throw new AppException("Enable at least one payment method.");
                break;
            }
            case SmsSettings sms:
            {
                var saved = await settings.GetAsync<SmsSettings>(ct);
                sms.ApiKey = KeepOrProtect(sms.ApiKey, saved.ApiKey);
                if (!SmsSender.Providers.Contains(sms.Provider)) sms.Provider = "bulksmsbd";
                sms.SenderId = (sms.SenderId ?? "").Trim();
                sms.CustomUrl = (sms.CustomUrl ?? "").Trim();
                sms.CustomMethod = string.Equals(sms.CustomMethod, "POST", StringComparison.OrdinalIgnoreCase) ? "POST" : "GET";
                if (sms.Enabled && sms.Provider == "custom" && !Uri.TryCreate(sms.CustomUrl, UriKind.Absolute, out _))
                    throw new AppException("Enter your SMS gateway's full URL (starting with https://).");
                if (sms.Enabled && sms.Provider != "custom" && string.IsNullOrEmpty(sms.ApiKey))
                    throw new AppException("Enter your SMS API key before turning SMS on.");
                foreach (var t in sms.Templates.Values) t.Text = (t.Text ?? "").Trim();
                break;
            }
            case CourierSettings courier:
            {
                var saved = await settings.GetAsync<CourierSettings>(ct);
                courier.Steadfast.ApiKey = (courier.Steadfast.ApiKey ?? "").Trim();
                courier.Steadfast.SecretKey = KeepOrProtect(courier.Steadfast.SecretKey, saved.Steadfast.SecretKey);
                courier.Pathao.ClientId = (courier.Pathao.ClientId ?? "").Trim();
                courier.Pathao.Username = (courier.Pathao.Username ?? "").Trim();
                courier.Pathao.ClientSecret = KeepOrProtect(courier.Pathao.ClientSecret, saved.Pathao.ClientSecret);
                courier.Pathao.Password = KeepOrProtect(courier.Pathao.Password, saved.Pathao.Password);
                courier.Pathao.ItemWeight = Math.Clamp(courier.Pathao.ItemWeight, 0.5m, 10m);
                if (!CourierService.Providers.Contains(courier.DefaultProvider)) courier.DefaultProvider = "steadfast";
                if (courier.Steadfast.Enabled && !CourierService.IsConfigured(courier, "steadfast"))
                    throw new AppException("Enter your Steadfast API key and secret key before turning it on.");
                if (courier.Pathao.Enabled && !CourierService.IsConfigured(courier, "pathao"))
                    throw new AppException("Enter all the Pathao details, including the pickup store, before turning it on.");
                break;
            }
            case SmtpSettings smtp:
            {
                var current = await settings.GetAsync<SmtpSettings>(ct);
                smtp.Password = string.IsNullOrEmpty(smtp.Password) ? current.Password : settings.Protect(smtp.Password);
                smtp.Port = Math.Clamp(smtp.Port, 1, 65535);
                break;
            }
            case GeneralSettings general:
                general.SiteUrl = (general.SiteUrl ?? "").Trim().TrimEnd('/');
                general.WhatsApp = new string((general.WhatsApp ?? "").Where(char.IsDigit).ToArray());
                break;
            case HomepageSettings home:
                foreach (var s in home.Sections) s.Limit = Math.Clamp(s.Limit, 1, 24);
                break;
        }

        await settings.SaveAsync(key, value, type, ct);
        await activity.LogAsync("settings.saved", "settings", key);
        return Ok(new { ok = true });
    }

    public sealed class TestEmailRequest
    {
        [Required, EmailAddress] public string To { get; set; } = "";
    }

    [HttpPost("smtp/test")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> TestEmail(TestEmailRequest req)
    {
        try
        {
            var result = await notifier.SendTestAsync(req.To);
            return result.Status == "sent"
                ? Ok(new { ok = true, message = $"Test email sent to {req.To}. Check the inbox (and spam folder)." })
                : BadRequest(new { error = result.Error ?? "SMTP is not configured." });
        }
        catch (Exception ex)
        {
            return BadRequest(new { error = "SMTP error: " + ex.Message });
        }
    }

    [GeneratedRegex("^#[0-9A-Fa-f]{6}$")] private static partial Regex HexColor();
}

[ApiController]
[Authorize(Policy = Policies.Admin)]
[Route("api/admin")]
public class TeamController(AppDbContext db, ActivityLogger activity) : ControllerBase
{
    [HttpGet("team")]
    public async Task<IActionResult> List(CancellationToken ct) =>
        Ok(await db.Users.AsNoTracking().Where(u => Roles.Team.Contains(u.Role)).OrderBy(u => u.Name)
            .Select(u => new { u.Id, u.Name, u.Email, u.Phone, u.Role, u.IsActive, u.LastLoginAt, u.CreatedAt }).ToListAsync(ct));

    public sealed class MemberInput
    {
        [Required, MaxLength(120)] public string Name { get; set; } = "";
        /// <summary>An email address or a username. A username can't use "forgot password", which needs an email.</summary>
        [Required, MaxLength(200), RegularExpression(@"^\S+$", ErrorMessage = "Email or username can't contain spaces.")] public string Email { get; set; } = "";
        [Required] public string Role { get; set; } = Roles.Staff;
        [MaxLength(128)] public string? Password { get; set; }
        public bool IsActive { get; set; } = true;
    }

    [HttpPost("team")]
    public async Task<IActionResult> Create(MemberInput input, CancellationToken ct)
    {
        if (!Roles.IsTeam(input.Role)) throw new AppException("Choose a valid role.");
        AuthService.ValidatePassword(input.Password);
        var email = input.Email.Trim().ToLowerInvariant();
        var existing = await db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);
        if (existing is not null && Roles.IsTeam(existing.Role)) throw new AppException("This person is already on the team.");
        if (existing is not null)
        {
            // Promote an existing customer account rather than creating a duplicate.
            existing.Role = input.Role;
            existing.Name = input.Name.Trim();
            AuthService.SetPassword(existing, input.Password!);
            await db.SaveChangesAsync(ct);
            await activity.LogAsync("team.promoted", "user", existing.Id, $"{email} → {input.Role}");
            return Ok(new { existing.Id });
        }
        var user = new User { Name = input.Name.Trim(), Email = email, Role = input.Role, IsActive = input.IsActive };
        user.PasswordHash = AuthService.Hash(user, input.Password!);
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("team.created", "user", user.Id, $"{email} ({input.Role})");
        return Ok(new { user.Id });
    }

    [HttpPut("team/{id:int}")]
    public async Task<IActionResult> Update(int id, MemberInput input, CancellationToken ct)
    {
        if (!Roles.IsTeam(input.Role)) throw new AppException("Choose a valid role.");
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id && Roles.Team.Contains(u.Role), ct) ?? throw new AppException("Team member not found.", 404);
        var isSelf = id == User.UserId();
        if (isSelf && (input.Role != user.Role || !input.IsActive)) throw new AppException("You can't change your own role or disable your own account.");
        var removesAdmin = user.Role == Roles.Admin && user.IsActive && (input.Role != Roles.Admin || !input.IsActive);
        if (removesAdmin && await db.Users.CountAsync(u => u.Role == Roles.Admin && u.IsActive, ct) <= 1)
            throw new AppException("The store needs at least one active admin.");

        var email = input.Email.Trim().ToLowerInvariant();
        if (await db.Users.AnyAsync(u => u.Email == email && u.Id != id, ct)) throw new AppException("Another account already uses this email.");
        var securityChanged = user.Role != input.Role || user.IsActive != input.IsActive || user.Email != email;
        user.Name = input.Name.Trim();
        user.Email = email;
        user.Role = input.Role;
        user.IsActive = input.IsActive;
        if (!string.IsNullOrEmpty(input.Password)) AuthService.SetPassword(user, input.Password);
        else if (securityChanged) user.SecurityStamp = Guid.NewGuid().ToString("N");
        user.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("team.updated", "user", id, $"{email} ({input.Role}{(input.IsActive ? "" : ", disabled")})");
        return Ok(new { ok = true });
    }

    [HttpGet("logs/email")]
    public async Task<IActionResult> EmailLogs([FromQuery] string? status, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var query = db.EmailLogs.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(status) && status != "all") query = query.Where(l => l.Status == status);
        return Ok(await query.OrderByDescending(l => l.CreatedAt).ThenByDescending(l => l.Id).ToPagedAsync(page, 30, ct));
    }

    [HttpGet("logs/activity")]
    public async Task<IActionResult> ActivityLogs([FromQuery] string? q, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var query = db.ActivityLogs.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(q)) query = query.Where(l => l.Action.Contains(q) || (l.UserName != null && l.UserName.Contains(q)) || (l.Details != null && l.Details.Contains(q)));
        return Ok(await query.OrderByDescending(l => l.CreatedAt).ThenByDescending(l => l.Id).ToPagedAsync(page, 30, ct));
    }
}
