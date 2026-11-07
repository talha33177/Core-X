using System.Text.Json;
using CoreX.Api.Data;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace CoreX.Api.Services;

/// <summary>
/// Typed key/value settings stored as JSON rows. Every group has code defaults, so new fields
/// appear automatically and a fresh database works without seeding.
/// </summary>
public sealed class SettingsService(AppDbContext db, IMemoryCache cache, IDataProtectionProvider dp)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = false };
    private readonly IDataProtector _protector = dp.CreateProtector("CoreX.Settings.Secrets");

    /// <summary>Settings groups the admin API may read/write, keyed by group name.</summary>
    public static readonly IReadOnlyDictionary<string, Type> Groups = new Dictionary<string, Type>(StringComparer.OrdinalIgnoreCase)
    {
        [GeneralSettings.Key] = typeof(GeneralSettings),
        [ThemeSettings.Key] = typeof(ThemeSettings),
        [CommerceSettings.Key] = typeof(CommerceSettings),
        [PaymentSettings.Key] = typeof(PaymentSettings),
        [SmtpSettings.Key] = typeof(SmtpSettings),
        [NotificationSettings.Key] = typeof(NotificationSettings),
        [SmsSettings.Key] = typeof(SmsSettings),
        [CourierSettings.Key] = typeof(CourierSettings),
        [SeoSettings.Key] = typeof(SeoSettings),
        [IntegrationSettings.Key] = typeof(IntegrationSettings),
        [SocialSettings.Key] = typeof(SocialSettings),
        [HomepageSettings.Key] = typeof(HomepageSettings),
        [NavigationSettings.Key] = typeof(NavigationSettings),
    };

    public async Task<T> GetAsync<T>(CancellationToken ct = default) where T : class, ISettingsGroup, new() =>
        (T)await GetAsync(T.Key, typeof(T), ct);

    public async Task<object> GetAsync(string key, Type type, CancellationToken ct = default)
    {
        if (cache.TryGetValue(CacheKey(key), out object? cached) && cached is not null) return Clone(cached, type);

        var row = await db.Settings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == key, ct);
        object value;
        try
        {
            value = row is null ? Activator.CreateInstance(type)! : JsonSerializer.Deserialize(row.Value, type, Json) ?? Activator.CreateInstance(type)!;
        }
        catch (JsonException)
        {
            value = Activator.CreateInstance(type)!;
        }
        cache.Set(CacheKey(key), value, TimeSpan.FromMinutes(10));
        return Clone(value, type);
    }

    public Task SaveAsync<T>(T value, CancellationToken ct = default) where T : class, ISettingsGroup, new() =>
        SaveAsync(T.Key, value, typeof(T), ct);

    public async Task SaveAsync(string key, object value, Type type, CancellationToken ct = default)
    {
        var json = JsonSerializer.Serialize(value, type, Json);
        var row = await db.Settings.FirstOrDefaultAsync(s => s.Key == key, ct);
        if (row is null) db.Settings.Add(new Setting { Key = key, Value = json });
        else
        {
            row.Value = json;
            row.UpdatedAt = DateTime.UtcNow;
        }
        await db.SaveChangesAsync(ct);
        cache.Remove(CacheKey(key));
        cache.Remove(StoreBootstrapService.CacheKey);
    }

    public string Protect(string plain) => string.IsNullOrEmpty(plain) ? "" : _protector.Protect(plain);

    public string Unprotect(string cipher)
    {
        if (string.IsNullOrEmpty(cipher)) return "";
        try { return _protector.Unprotect(cipher); }
        catch { return ""; }
    }

    private static string CacheKey(string key) => "settings:" + key;

    // Cached instances are shared; hand out copies so callers can mutate safely.
    private static object Clone(object value, Type type) =>
        JsonSerializer.Deserialize(JsonSerializer.Serialize(value, type, Json), type, Json)!;
}
