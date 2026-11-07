using System.Globalization;
using System.Security.Cryptography;
using System.Threading.Channels;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using Microsoft.Extensions.Caching.Memory;

namespace CoreX.Api.Services;

public sealed record OutgoingSms(string To, string Message, string Template);

/// <summary>In-memory queue so requests never wait on the SMS gateway. Drained by <see cref="SmsWorker"/>.</summary>
public sealed class SmsQueue
{
    private readonly Channel<OutgoingSms> _channel = Channel.CreateUnbounded<OutgoingSms>();
    public void Enqueue(OutgoingSms sms) => _channel.Writer.TryWrite(sms);
    public IAsyncEnumerable<OutgoingSms> ReadAllAsync(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);
}

public static class SmsText
{
    /// <summary>Anything outside plain ASCII (Bangla, emoji) is sent as Unicode, which fits fewer characters per SMS.</summary>
    public static bool IsUnicode(string text) => text.Any(c => c > 127);

    /// <summary>How many SMS parts a message costs: 160/153 characters for plain text, 70/67 for Unicode.</summary>
    public static int Segments(string text)
    {
        if (string.IsNullOrEmpty(text)) return 0;
        var unicode = IsUnicode(text);
        int single = unicode ? 70 : 160, part = unicode ? 67 : 153;
        return text.Length <= single ? 1 : (int)Math.Ceiling(text.Length / (double)part);
    }

    /// <summary>Bangladeshi gateways want 8801XXXXXXXXX; other numbers are passed through as digits.</summary>
    public static string? ToGateway(string? phone)
    {
        if (Phone.NormalizeBd(phone) is { } bd) return "88" + bd;
        return Phone.NormalizeAny(phone)?.TrimStart('+');
    }

    /// <summary>
    /// Money for SMS. A symbol like ৳ forces the whole message into Unicode (70 characters instead of 160),
    /// roughly doubling the cost, so non-ASCII symbols are written as "Tk" (or the currency code).
    /// </summary>
    public static string Money(decimal amount, CommerceSettings c)
    {
        var number = amount.ToString("N" + Math.Clamp(c.Decimals, 0, 3), CultureInfo.InvariantCulture);
        var symbol = c.CurrencySymbol ?? "";
        if (symbol.Length == 0 || IsUnicode(symbol)) symbol = string.Equals(c.CurrencyCode, "BDT", StringComparison.OrdinalIgnoreCase) ? "Tk" : c.CurrencyCode;
        return c.CurrencyPosition == "after" ? $"{number} {symbol}" : $"{symbol} {number}";
    }

    public static List<string> Recipients(string? list) =>
        (list ?? "").Split([',', ';', '\n', ' '], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(ToGateway).OfType<string>().Distinct().ToList();
}

public sealed class SmsSender(SettingsService settings, IHttpClientFactory http, IConfiguration config)
{
    public static readonly string[] Providers = ["bulksmsbd", "smsnetbd", "custom"];

    public async Task<SendResult> SendAsync(OutgoingSms sms, CancellationToken ct = default)
    {
        var s = await settings.GetAsync<SmsSettings>(ct);
        if (!s.Enabled) return new SendResult("skipped", "SMS is turned off.");
        return await SendWithAsync(s, sms.To, sms.Message, ct);
    }

    public async Task<SendResult> SendWithAsync(SmsSettings s, string to, string message, CancellationToken ct = default)
    {
        var numbers = SmsText.Recipients(to);
        if (numbers.Count == 0) return new SendResult("skipped", "No valid mobile number.");
        if (string.IsNullOrWhiteSpace(message)) return new SendResult("skipped", "The message is empty.");
        var apiKey = settings.Unprotect(s.ApiKey);
        if (s.Provider != "custom" && string.IsNullOrWhiteSpace(apiKey)) return new SendResult("failed", "Add your SMS API key first.");

        var client = http.CreateClient(ProviderHttp.ClientName);
        try
        {
            return s.Provider switch
            {
                "smsnetbd" => await SmsNetBdAsync(client, apiKey, s.SenderId, numbers, message, ct),
                "custom" => await CustomAsync(client, s, apiKey, numbers, message, ct),
                _ => await BulkSmsBdAsync(client, apiKey, s.SenderId, numbers, message, ct),
            };
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            return new SendResult("failed", ProviderHttp.Describe(ex, "The SMS gateway"));
        }
    }

    private async Task<SendResult> BulkSmsBdAsync(HttpClient client, string apiKey, string senderId, List<string> numbers, string message, CancellationToken ct)
    {
        var fields = new Dictionary<string, string> { ["api_key"] = apiKey, ["number"] = string.Join(",", numbers), ["message"] = message };
        if (!string.IsNullOrWhiteSpace(senderId)) fields["senderid"] = senderId.Trim();
        var reply = await ProviderHttp.SendAsync(client, ProviderHttp.Form(ProviderUrls.Get(config, "BulkSmsBd"), fields), ct);
        var code = reply.Str("response_code");
        if (code == "202") return new SendResult("sent", null);
        // Our explanation of a known code is clearer than the gateway's terse text (e.g. "User Id not found").
        var error = BulkSmsBdError(code) ?? (reply.Str("error_message") is { Length: > 0 } e ? e : $"Unexpected reply: {reply.Snippet}");
        return new SendResult("failed", $"BulkSMSBD: {error}");
    }

    private static string? BulkSmsBdError(string? code) => code switch
    {
        "1001" => "Invalid number.",
        "1002" => "Sender ID is wrong or not approved.",
        "1003" => "Required fields are missing.",
        "1005" => "Gateway internal error.",
        "1006" => "Balance validity has expired.",
        "1007" => "Not enough SMS balance.",
        "1011" => "Account not found — check the API key.",
        "1012" => "Masking (sender ID) SMS must be in Bangla.",
        "1013" or "1014" or "1015" => "No gateway is set up for this sender ID.",
        "1018" or "1019" => "This SMS account is disabled.",
        "1031" => "Your SMS account isn't verified yet.",
        "1032" => "This server's IP isn't whitelisted in your SMS account.",
        _ => null,
    };

    private async Task<SendResult> SmsNetBdAsync(HttpClient client, string apiKey, string senderId, List<string> numbers, string message, CancellationToken ct)
    {
        var fields = new Dictionary<string, string> { ["api_key"] = apiKey, ["msg"] = message, ["to"] = string.Join(",", numbers) };
        if (!string.IsNullOrWhiteSpace(senderId)) fields["sender_id"] = senderId.Trim();
        var reply = await ProviderHttp.SendAsync(client, ProviderHttp.Form(ProviderUrls.Get(config, "SmsNetBd"), fields), ct);
        if (reply.Ok && reply.Str("error") == "0") return new SendResult("sent", null);
        return new SendResult("failed", $"sms.net.bd: {reply.Str("msg") ?? reply.Snippet}");
    }

    private static async Task<SendResult> CustomAsync(HttpClient client, SmsSettings s, string apiKey, List<string> numbers, string message, CancellationToken ct)
    {
        if (!Uri.TryCreate(s.CustomUrl?.Trim(), UriKind.Absolute, out _)) return new SendResult("failed", "Add your SMS gateway URL first.");
        var values = new Dictionary<string, string?>
        {
            ["to"] = Uri.EscapeDataString(string.Join(",", numbers)),
            ["message"] = Uri.EscapeDataString(message),
            ["apikey"] = Uri.EscapeDataString(apiKey),
            ["sender"] = Uri.EscapeDataString(s.SenderId ?? ""),
        };
        var url = Text.Fill(s.CustomUrl!.Trim(), values);
        HttpRequestMessage request;
        if (string.Equals(s.CustomMethod, "POST", StringComparison.OrdinalIgnoreCase))
        {
            // POST sends the URL's query string as a form body, which is what most gateways expect.
            var split = url.IndexOf('?');
            request = new HttpRequestMessage(HttpMethod.Post, split < 0 ? url : url[..split])
            {
                Content = new StringContent(split < 0 ? "" : url[(split + 1)..], System.Text.Encoding.UTF8, "application/x-www-form-urlencoded"),
            };
        }
        else request = new HttpRequestMessage(HttpMethod.Get, url);

        var reply = await ProviderHttp.SendAsync(client, request, ct);
        if (!reply.Ok) return new SendResult("failed", $"Gateway answered {reply.Status}: {reply.Snippet}");
        if (!string.IsNullOrWhiteSpace(s.CustomSuccessText) && !reply.Body.Contains(s.CustomSuccessText.Trim(), StringComparison.OrdinalIgnoreCase))
            return new SendResult("failed", $"Gateway reply didn't contain \"{s.CustomSuccessText.Trim()}\": {reply.Snippet}");
        return new SendResult("sent", null);
    }
}

public sealed class SmsWorker(SmsQueue queue, IServiceScopeFactory scopes, ILogger<SmsWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var sms in queue.ReadAllAsync(stoppingToken))
        {
            using var scope = scopes.CreateScope();
            var sender = scope.ServiceProvider.GetRequiredService<SmsSender>();
            var settings = scope.ServiceProvider.GetRequiredService<SettingsService>();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            SendResult result;
            try
            {
                result = await sender.SendAsync(sms, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogWarning(ex, "SMS to {To} failed", sms.To);
                result = new SendResult("failed", ex.Message);
            }
            if (result.Status == "failed") log.LogWarning("SMS to {To} failed: {Error}", sms.To, result.Error);

            try
            {
                var provider = (await settings.GetAsync<SmsSettings>(stoppingToken)).Provider;
                db.SmsLogs.Add(SmsLogRow(sms.To, sms.Message, sms.Template, provider, result));
                await db.SaveChangesAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogError(ex, "Could not write SMS log");
            }
        }
    }

    public static SmsLog SmsLogRow(string to, string message, string template, string provider, SendResult result) => new()
    {
        To = Text.Truncate(to, 200),
        Message = Text.Truncate(message, 1000),
        Template = template,
        Provider = provider,
        Status = result.Status,
        Error = Text.Truncate(result.Error, 1000),
        Segments = SmsText.Segments(message),
    };
}

/// <summary>Builds customer and admin text messages from the SMS templates and queues them.</summary>
public sealed class SmsNotifier(SettingsService settings, SmsQueue queue, SmsSender sender, AppDbContext db)
{
    public async Task<bool> IsReadyAsync(CancellationToken ct = default)
    {
        var s = await settings.GetAsync<SmsSettings>(ct);
        return s.Enabled && (s.Provider == "custom" ? !string.IsNullOrWhiteSpace(s.CustomUrl) : !string.IsNullOrWhiteSpace(s.ApiKey));
    }

    public async Task OrderPlacedAsync(Order order, bool customer = true, CancellationToken ct = default)
    {
        var s = await settings.GetAsync<SmsSettings>(ct);
        if (!s.Enabled) return;
        var values = await ValuesAsync(order, ct);
        if (customer) Queue(s, "order_placed", order.CustomerPhone, values);
        if (!string.IsNullOrWhiteSpace(s.AdminPhones)) Queue(s, "admin_new_order", s.AdminPhones, values);
    }

    public async Task OrderStatusChangedAsync(Order order, CancellationToken ct = default)
    {
        var s = await settings.GetAsync<SmsSettings>(ct);
        if (!s.Enabled) return;
        Queue(s, "order_" + order.Status, order.CustomerPhone, await ValuesAsync(order, ct));
    }

    /// <summary>Payment verified (received = true) or rejected after the customer said they paid.</summary>
    public async Task PaymentAsync(Order order, bool received, CancellationToken ct = default)
    {
        var s = await settings.GetAsync<SmsSettings>(ct);
        if (!s.Enabled) return;
        Queue(s, received ? "payment_received" : "payment_rejected", order.CustomerPhone, await ValuesAsync(order, ct));
    }

    /// <summary>Sends straight away (not queued) so checkout knows whether the code went out.</summary>
    public async Task<SendResult> SendCodeAsync(string phone, string code, CancellationToken ct = default)
    {
        var s = await settings.GetAsync<SmsSettings>(ct);
        var general = await settings.GetAsync<GeneralSettings>(ct);
        var t = Template(s, "otp");
        var text = Text.Fill(string.IsNullOrWhiteSpace(t.Text) ? SmsSettings.DefaultTemplates()["otp"].Text : t.Text,
            new Dictionary<string, string?> { ["code"] = code, ["store"] = general.StoreName });
        var result = await sender.SendWithAsync(s, phone, text, ct);
        db.SmsLogs.Add(SmsWorker.SmsLogRow(phone, text.Replace(code, "••••"), "otp", s.Provider, result));
        await db.SaveChangesAsync(ct);
        return result;
    }

    /// <summary>Sends a sample message right away so the admin sees gateway errors immediately.</summary>
    public async Task<SendResult> SendTestAsync(string to, CancellationToken ct = default)
    {
        var s = await settings.GetAsync<SmsSettings>(ct);
        var general = await settings.GetAsync<GeneralSettings>(ct);
        var text = $"{general.StoreName}: SMS is working! Customers will get order updates from this number.";
        var result = await sender.SendWithAsync(s, to, text, ct);
        db.SmsLogs.Add(SmsWorker.SmsLogRow(to, text, "test", s.Provider, result));
        await db.SaveChangesAsync(ct);
        return result;
    }

    private void Queue(SmsSettings s, string key, string to, Dictionary<string, string?> values)
    {
        var t = Template(s, key);
        if (!t.Enabled || string.IsNullOrWhiteSpace(t.Text) || string.IsNullOrWhiteSpace(to)) return;
        queue.Enqueue(new OutgoingSms(to, Text.Fill(t.Text, values).Trim(), key));
    }

    private static SmsTemplateConfig Template(SmsSettings s, string key) =>
        s.Templates.TryGetValue(key, out var t) ? t : SmsSettings.DefaultTemplates().GetValueOrDefault(key) ?? new SmsTemplateConfig { Enabled = false };

    private async Task<Dictionary<string, string?>> ValuesAsync(Order o, CancellationToken ct)
    {
        var general = await settings.GetAsync<GeneralSettings>(ct);
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var due = o.PaymentStatus == PaymentStatus.Paid ? 0 : Math.Max(0, o.Total - o.PaidAmount);
        var link = string.IsNullOrWhiteSpace(general.SiteUrl) ? "" : $"{general.SiteUrl.TrimEnd('/')}/order/{o.OrderNumber}?key={o.AccessKey}";
        return new Dictionary<string, string?>
        {
            ["store"] = general.StoreName,
            ["phone"] = general.Phone,
            ["name"] = o.CustomerName.Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? o.CustomerName,
            ["customer_phone"] = o.CustomerPhone,
            ["order"] = o.OrderNumber,
            ["total"] = SmsText.Money(o.Total, commerce),
            ["due"] = SmsText.Money(due, commerce),
            ["paid"] = SmsText.Money(o.PaidAmount, commerce),
            // Plain ASCII on purpose: one non-GSM character (like an em dash) would double the SMS cost.
            ["cash"] = due > 0 ? $"Please keep {SmsText.Money(due, commerce)} ready." : "Already paid - nothing to pay on delivery.",
            ["status"] = CultureInfo.InvariantCulture.TextInfo.ToTitleCase(o.Status),
            ["courier"] = o.CourierName ?? "our courier",
            ["tracking"] = o.TrackingNumber ?? "-",
            ["link"] = link,
        };
    }
}

/// <summary>
/// One-time SMS codes that confirm a cash-on-delivery customer's phone. Codes live in memory for 10 minutes,
/// allow 5 tries, and a phone can request at most 5 codes an hour.
/// </summary>
public sealed class OtpService(IMemoryCache cache)
{
    private sealed class Entry
    {
        public string Code { get; init; } = "";
        public DateTime SentAt { get; init; }
        public int Attempts { get; set; }
    }

    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(10);
    public const int ResendSeconds = 45;
    private const int MaxSendsPerHour = 5;

    /// <summary>Seconds until another code may be sent to this phone (0 = now).</summary>
    public int Cooldown(string phone) =>
        cache.TryGetValue(Key(phone), out Entry? e) && e is not null
            ? Math.Max(0, ResendSeconds - (int)(DateTime.UtcNow - e.SentAt).TotalSeconds)
            : 0;

    /// <summary>Creates a new code, or returns null when this phone asked for too many.</summary>
    public string? Issue(string phone)
    {
        var countKey = "otp-count:" + phone;
        var count = cache.GetOrCreate(countKey, e => { e.AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(1); return new int[1]; })!;
        if (count[0] >= MaxSendsPerHour) return null;
        count[0]++;
        var code = RandomNumberGenerator.GetInt32(1000, 10000).ToString(CultureInfo.InvariantCulture);
        cache.Set(Key(phone), new Entry { Code = code, SentAt = DateTime.UtcNow }, Lifetime);
        return code;
    }

    public bool Verify(string phone, string? code)
    {
        if (IsVerified(phone)) return true;
        if (string.IsNullOrWhiteSpace(code) || !cache.TryGetValue(Key(phone), out Entry? e) || e is null) return false;
        if (++e.Attempts > 5)
        {
            cache.Remove(Key(phone));
            return false;
        }
        if (!CryptographicOperations.FixedTimeEquals(System.Text.Encoding.ASCII.GetBytes(e.Code), System.Text.Encoding.ASCII.GetBytes(code.Trim()))) return false;
        cache.Remove(Key(phone));
        // A verified phone stays trusted for a while, so a retry after a stock or coupon error needs no new code.
        cache.Set("otp-ok:" + phone, true, TimeSpan.FromMinutes(30));
        return true;
    }

    public bool IsVerified(string phone) => cache.TryGetValue("otp-ok:" + phone, out bool ok) && ok;

    private static string Key(string phone) => "otp:" + phone;
}
