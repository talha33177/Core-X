using System.Globalization;
using System.Net;
using System.Text;
using System.Threading.Channels;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;

namespace CoreX.Api.Services;

public sealed record OutgoingEmail(string To, string Subject, string Html, string Template, string? ReplyTo = null);

/// <summary>In-memory queue so requests never wait on SMTP. Drained by <see cref="EmailWorker"/>.</summary>
public sealed class EmailQueue
{
    private readonly Channel<OutgoingEmail> _channel = Channel.CreateUnbounded<OutgoingEmail>();
    public void Enqueue(OutgoingEmail email) => _channel.Writer.TryWrite(email);
    public IAsyncEnumerable<OutgoingEmail> ReadAllAsync(CancellationToken ct) => _channel.Reader.ReadAllAsync(ct);
}

public sealed record SendResult(string Status, string? Error);

public sealed class EmailSender(SettingsService settings)
{
    public async Task<SendResult> SendAsync(OutgoingEmail email, CancellationToken ct = default)
    {
        var smtp = await settings.GetAsync<SmtpSettings>(ct);
        if (!smtp.Enabled || string.IsNullOrWhiteSpace(smtp.Host) || string.IsNullOrWhiteSpace(smtp.FromEmail))
            return new SendResult("skipped", "SMTP is disabled or incomplete (host and from-address are required).");

        var message = new MimeMessage();
        message.From.Add(new MailboxAddress(smtp.FromName, smtp.FromEmail));
        foreach (var address in SplitAddresses(email.To)) message.To.Add(MailboxAddress.Parse(address));
        if (message.To.Count == 0) return new SendResult("skipped", "No recipient.");
        var replyTo = email.ReplyTo ?? smtp.ReplyTo;
        if (!string.IsNullOrWhiteSpace(replyTo) && MailboxAddress.TryParse(replyTo, out var rt)) message.ReplyTo.Add(rt);
        message.Subject = email.Subject;
        message.Body = new BodyBuilder { HtmlBody = email.Html, TextBody = Text.StripHtml(email.Html) }.ToMessageBody();

        using var client = new SmtpClient { Timeout = 20_000 };
        var security = smtp.Security switch
        {
            "none" => SecureSocketOptions.None,
            "ssl" => SecureSocketOptions.SslOnConnect,
            "starttls" => SecureSocketOptions.StartTls,
            _ => SecureSocketOptions.Auto,
        };
        await client.ConnectAsync(smtp.Host, smtp.Port, security, ct);
        if (!string.IsNullOrWhiteSpace(smtp.Username))
            await client.AuthenticateAsync(smtp.Username, settings.Unprotect(smtp.Password), ct);
        await client.SendAsync(message, ct);
        await client.DisconnectAsync(true, ct);
        return new SendResult("sent", null);
    }

    public static IEnumerable<string> SplitAddresses(string? list) =>
        (list ?? "").Split([',', ';', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(a => MailboxAddress.TryParse(a, out _));
}

public sealed class EmailWorker(EmailQueue queue, IServiceScopeFactory scopes, ILogger<EmailWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var email in queue.ReadAllAsync(stoppingToken))
        {
            using var scope = scopes.CreateScope();
            var sender = scope.ServiceProvider.GetRequiredService<EmailSender>();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            SendResult result;
            try
            {
                result = await sender.SendAsync(email, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogWarning(ex, "Email to {To} failed", email.To);
                result = new SendResult("failed", ex.Message);
            }

            try
            {
                db.EmailLogs.Add(new EmailLog
                {
                    To = Text.Truncate(email.To, 300),
                    Subject = Text.Truncate(email.Subject, 300),
                    Template = email.Template,
                    Status = result.Status,
                    Error = Text.Truncate(result.Error, 2000),
                });
                await db.SaveChangesAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogError(ex, "Could not write email log");
            }
        }
    }
}

/// <summary>Builds branded HTML emails and queues them according to the notification settings.</summary>
public sealed class Notifier(SettingsService settings, EmailQueue queue, EmailSender sender, IHttpContextAccessor http, IConfiguration config)
{
    private sealed record Brand(GeneralSettings General, ThemeSettings Theme, CommerceSettings Commerce, SocialSettings Social, string BaseUrl);

    public async Task OrderPlacedAsync(Order order)
    {
        var brand = await BrandAsync();
        var notify = await settings.GetAsync<NotificationSettings>();
        var values = OrderValues(order, brand);
        var link = $"{brand.BaseUrl}/order/{order.OrderNumber}?key={order.AccessKey}";

        if (!string.IsNullOrWhiteSpace(order.CustomerEmail) && Template(notify, "order_placed") is { Enabled: true } t)
        {
            var method = (await settings.GetAsync<PaymentSettings>()).Methods.FirstOrDefault(m => m.Key == order.PaymentMethod);
            var body = OrderSummaryHtml(order, brand) + PaymentNoteHtml(order, brand, method);
            Queue(order.CustomerEmail!, t, values, body, "View your order", link, brand, "order_placed");
        }

        if (Template(notify, "admin_new_order") is { Enabled: true } a && !string.IsNullOrWhiteSpace(notify.AdminEmails))
        {
            var customer = $"""
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4a3d41">
                  <strong>{E(order.CustomerName)}</strong> · {E(order.CustomerPhone)}{(string.IsNullOrEmpty(order.CustomerEmail) ? "" : " · " + E(order.CustomerEmail))}<br>
                  {E(order.ShippingAddress)}{(string.IsNullOrEmpty(order.ShippingArea) ? "" : ", " + E(order.ShippingArea))}, {E(order.ShippingCity)}<br>
                  Payment: {E(order.PaymentMethodTitle ?? order.PaymentMethod)}{(string.IsNullOrEmpty(order.PaymentTrxId) ? "" : $" · TrxID <strong>{E(order.PaymentTrxId)}</strong> from {E(order.PaymentSender)}")}
                </p>
                """;
            Queue(notify.AdminEmails, a, values, customer + OrderSummaryHtml(order, brand), "Open in admin", $"{brand.BaseUrl}/admin/orders/{order.Id}", brand, "admin_new_order");
        }
    }

    public async Task OrderStatusChangedAsync(Order order, string? note)
    {
        if (string.IsNullOrWhiteSpace(order.CustomerEmail)) return;
        var notify = await settings.GetAsync<NotificationSettings>();
        if (Template(notify, "order_" + order.Status) is not { Enabled: true } t) return;
        var brand = await BrandAsync();
        var values = OrderValues(order, brand);
        var extra = new StringBuilder();
        if (order.Status == OrderStatus.Shipped && !string.IsNullOrWhiteSpace(order.TrackingNumber))
        {
            extra.Append($"""<p style="margin:0 0 16px;font-size:14px;color:#4a3d41">Courier: <strong>{E(order.CourierName ?? "—")}</strong><br>Tracking number: <strong>{E(order.TrackingNumber)}</strong></p>""");
        }
        if (!string.IsNullOrWhiteSpace(note))
            extra.Append($"""<p style="margin:0 0 16px;padding:12px 14px;background:#FFF5F7;border-radius:8px;font-size:14px;color:#4a3d41">{E(note)}</p>""");
        var cta = !string.IsNullOrWhiteSpace(order.TrackingUrl) && order.Status == OrderStatus.Shipped ? ("Track parcel", order.TrackingUrl!) : ("View order", $"{brand.BaseUrl}/order/{order.OrderNumber}?key={order.AccessKey}");
        Queue(order.CustomerEmail!, t, values, extra + OrderSummaryHtml(order, brand), cta.Item1, cta.Item2, brand, "order_" + order.Status);
    }

    public async Task WelcomeAsync(User user)
    {
        var notify = await settings.GetAsync<NotificationSettings>();
        if (Template(notify, "welcome") is not { Enabled: true } t) return;
        var brand = await BrandAsync();
        Queue(user.Email, t, BaseValues(brand, user.Name), "", "Start shopping", brand.BaseUrl + "/shop", brand, "welcome");
    }

    public async Task PasswordResetAsync(User user, string token)
    {
        var notify = await settings.GetAsync<NotificationSettings>();
        var t = Template(notify, "password_reset") ?? new EmailTemplateConfig { Subject = "Reset your password", Heading = "Reset your password" };
        var brand = await BrandAsync();
        var link = $"{brand.BaseUrl}/reset-password?token={Uri.EscapeDataString(token)}";
        var body = """<p style="margin:0 0 16px;font-size:13px;color:#7b6b70">If you didn't ask for this, you can safely ignore this email — your password won't change.</p>""";
        Queue(user.Email, t, BaseValues(brand, user.Name), body, "Choose a new password", link, brand, "password_reset");
    }

    public async Task ContactAsync(ContactMessage msg)
    {
        var notify = await settings.GetAsync<NotificationSettings>();
        if (string.IsNullOrWhiteSpace(notify.AdminEmails) || Template(notify, "admin_contact") is not { Enabled: true } t) return;
        var brand = await BrandAsync();
        var body = $"""
            <p style="margin:0 0 8px;font-size:14px;color:#4a3d41"><strong>{E(msg.Name)}</strong> · {E(msg.Email)}{(string.IsNullOrEmpty(msg.Phone) ? "" : " · " + E(msg.Phone))}</p>
            <p style="margin:0 0 8px;font-size:14px;color:#4a3d41"><strong>{E(msg.Subject ?? "(no subject)")}</strong></p>
            <p style="margin:0 0 16px;padding:14px;background:#FFF5F7;border-radius:8px;font-size:14px;line-height:1.6;color:#4a3d41;white-space:pre-line">{E(msg.Message)}</p>
            """;
        Queue(notify.AdminEmails, t, BaseValues(brand, msg.Name), body, "Open inbox", brand.BaseUrl + "/admin/messages", brand, "admin_contact", msg.Email);
    }

    public async Task LowStockAsync(IEnumerable<(string Product, string Variant, int Stock)> items)
    {
        var list = items.ToList();
        if (list.Count == 0) return;
        var notify = await settings.GetAsync<NotificationSettings>();
        if (string.IsNullOrWhiteSpace(notify.AdminEmails) || Template(notify, "admin_low_stock") is not { Enabled: true } t) return;
        var brand = await BrandAsync();
        var rows = string.Concat(list.Select(i =>
            $"""<tr><td style="padding:8px 0;border-bottom:1px solid #F3E3E7;font-size:14px">{E(i.Product)} <span style="color:#7b6b70">{E(i.Variant)}</span></td><td style="padding:8px 0;border-bottom:1px solid #F3E3E7;text-align:right;font-size:14px;font-weight:600;color:{brand.Theme.PrimaryColor}">{i.Stock} left</td></tr>"""));
        var body = $"""<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px">{rows}</table>""";
        Queue(notify.AdminEmails, t, BaseValues(brand, "team"), body, "Open inventory", brand.BaseUrl + "/admin/inventory", brand, "admin_low_stock");
    }

    /// <summary>Sends a test email synchronously so the admin sees SMTP errors immediately.</summary>
    public async Task<SendResult> SendTestAsync(string to)
    {
        var brand = await BrandAsync();
        var t = new EmailTemplateConfig { Subject = "SMTP test from {store} ✓", Heading = "It works! 🌸", Intro = "Your SMTP settings are configured correctly. Order confirmations and notifications will be delivered from this address." };
        var html = Layout(brand, Text.Fill(t.Heading, BaseValues(brand, "")), Text.Fill(t.Intro, BaseValues(brand, "")), "", "Visit your store", brand.BaseUrl);
        return await sender.SendAsync(new OutgoingEmail(to, Text.Fill(t.Subject, BaseValues(brand, "")), html, "test"));
    }

    // ───────────── building blocks ─────────────

    private void Queue(string to, EmailTemplateConfig t, Dictionary<string, string?> values, string bodyHtml, string? ctaLabel, string? ctaUrl, Brand brand, string template, string? replyTo = null)
    {
        var subject = Text.Fill(t.Subject, values);
        var html = Layout(brand, Text.Fill(t.Heading, values), E(Text.Fill(t.Intro, values)), bodyHtml, ctaLabel, ctaUrl);
        queue.Enqueue(new OutgoingEmail(to, subject, html, template, replyTo));
    }

    private static EmailTemplateConfig? Template(NotificationSettings n, string key) =>
        n.Templates.TryGetValue(key, out var t) ? t : NotificationSettings.DefaultTemplates().GetValueOrDefault(key);

    private async Task<Brand> BrandAsync()
    {
        var general = await settings.GetAsync<GeneralSettings>();
        var baseUrl = general.SiteUrl;
        if (string.IsNullOrWhiteSpace(baseUrl))
        {
            var req = http.HttpContext?.Request;
            baseUrl = req is not null ? $"{req.Scheme}://{req.Host}" : config["App:PublicUrl"] ?? "";
        }
        return new Brand(general, await settings.GetAsync<ThemeSettings>(), await settings.GetAsync<CommerceSettings>(),
            await settings.GetAsync<SocialSettings>(), baseUrl.TrimEnd('/'));
    }

    private static Dictionary<string, string?> BaseValues(Brand b, string name) => new()
    {
        ["store"] = b.General.StoreName,
        ["name"] = name,
        ["year"] = DateTime.UtcNow.Year.ToString(CultureInfo.InvariantCulture),
    };

    private static Dictionary<string, string?> OrderValues(Order o, Brand b)
    {
        var v = BaseValues(b, FirstName(o.CustomerName));
        v["order"] = o.OrderNumber;
        v["total"] = Money(o.Total, b.Commerce);
        v["status"] = CultureInfo.InvariantCulture.TextInfo.ToTitleCase(o.Status);
        v["tracking"] = o.TrackingNumber;
        v["courier"] = o.CourierName;
        return v;
    }

    private static string FirstName(string name) => name.Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? name;

    public static string Money(decimal amount, CommerceSettings c)
    {
        var number = amount.ToString("N" + Math.Clamp(c.Decimals, 0, 3), CultureInfo.InvariantCulture);
        return c.CurrencyPosition == "after" ? $"{number} {c.CurrencySymbol}" : $"{c.CurrencySymbol}{number}";
    }

    private static string E(string? s) => WebUtility.HtmlEncode(s ?? "");

    private static string Abs(Brand b, string? url) =>
        string.IsNullOrEmpty(url) ? "" : url.StartsWith("http", StringComparison.OrdinalIgnoreCase) ? url : b.BaseUrl + url;

    private static string OrderSummaryHtml(Order o, Brand b)
    {
        var sb = new StringBuilder();
        sb.Append($"""
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 4px">
              <tr><td style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#9b8a8f;padding-bottom:8px">Order {E(o.OrderNumber)}</td></tr>
            </table>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #F3E3E7">
            """);
        foreach (var i in o.Items)
        {
            var variant = string.Join(" · ", new[] { i.ColorName, i.SizeName }.Where(s => !string.IsNullOrWhiteSpace(s)));
            var img = string.IsNullOrEmpty(i.ImageUrl) ? "" :
                $"""<img src="{E(Abs(b, i.ImageUrl))}" width="56" height="70" alt="" style="display:block;border-radius:6px;object-fit:cover;background:#FFF5F7">""";
            sb.Append($"""
                <tr>
                  <td width="68" style="padding:12px 0;border-bottom:1px solid #F3E3E7;vertical-align:top">{img}</td>
                  <td style="padding:12px 8px;border-bottom:1px solid #F3E3E7;vertical-align:top;font-size:14px;color:#1D1517">
                    <div style="font-weight:600">{E(i.ProductName)}</div>
                    <div style="color:#7b6b70;font-size:13px">{E(variant)}{(variant.Length > 0 ? " · " : "")}Qty {i.Quantity}</div>
                  </td>
                  <td style="padding:12px 0;border-bottom:1px solid #F3E3E7;vertical-align:top;text-align:right;font-size:14px;white-space:nowrap">{Money(i.LineTotal, b.Commerce)}</td>
                </tr>
                """);
        }
        sb.Append("</table>");
        string Row(string label, string value, bool strong = false) =>
            $"""<tr><td style="padding:4px 0;font-size:{(strong ? 16 : 14)}px;color:{(strong ? "#1D1517" : "#7b6b70")};{(strong ? "font-weight:700" : "")}">{label}</td><td style="padding:4px 0;text-align:right;font-size:{(strong ? 16 : 14)}px;{(strong ? $"font-weight:700;color:{b.Theme.PrimaryColor}" : "color:#1D1517")}">{value}</td></tr>""";
        sb.Append("""<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0 20px">""");
        sb.Append(Row("Subtotal", Money(o.Subtotal, b.Commerce)));
        if (o.Discount > 0) sb.Append(Row($"Discount{(string.IsNullOrEmpty(o.CouponCode) ? "" : $" ({E(o.CouponCode)})")}", "−" + Money(o.Discount, b.Commerce)));
        sb.Append(Row($"Delivery{(string.IsNullOrEmpty(o.ShippingZoneName) ? "" : $" ({E(o.ShippingZoneName)})")}", o.ShippingFee == 0 ? "Free" : Money(o.ShippingFee, b.Commerce)));
        if (o.PaymentFee > 0) sb.Append(Row($"{E(o.PaymentMethodTitle ?? "Payment")} charge", Money(o.PaymentFee, b.Commerce)));
        sb.Append(Row("Total", Money(o.Total, b.Commerce), strong: true));
        sb.Append("</table>");
        sb.Append($"""
            <p style="margin:0 0 20px;font-size:13px;line-height:1.6;color:#7b6b70">
              <strong style="color:#1D1517">Delivering to:</strong> {E(o.CustomerName)}, {E(o.CustomerPhone)}<br>
              {E(o.ShippingAddress)}{(string.IsNullOrEmpty(o.ShippingArea) ? "" : ", " + E(o.ShippingArea))}, {E(o.ShippingCity)}
            </p>
            """);
        return sb.ToString();
    }

    private static string PaymentNoteHtml(Order o, Brand b, PaymentMethodConfig? method)
    {
        const string box = "margin:0 0 20px;padding:12px 14px;background:#FFF5F7;border-radius:8px;font-size:13px;color:#4a3d41";
        if (o.PaymentStatus == PaymentStatus.Pending && !string.IsNullOrEmpty(o.PaymentTrxId))
            return $"""<p style="{box}">We received your {E(o.PaymentMethodTitle)} payment reference <strong>{E(o.PaymentTrxId)}</strong>. Our team will verify it shortly.</p>""";
        if (o.PaymentStatus == PaymentStatus.Unpaid && method is { Type: "gateway" })
            return $"""<p style="{box}">Your items are reserved. Complete your <strong>{E(method.Title)}</strong> payment of <strong>{Money(o.Total, b.Commerce)}</strong> from your order page to confirm the order.</p>""";
        if (o.PaymentStatus == PaymentStatus.Unpaid && method is { Type: "manual" } && !string.IsNullOrWhiteSpace(method.AccountNumber))
            return $"""<p style="{box}">To confirm your order, Send Money <strong>{Money(o.Total, b.Commerce)}</strong> to our {E(method.Title)} number <strong>{E(method.AccountNumber)}</strong>, then add the Transaction ID on your order page.</p>""";
        if (o.PaymentMethod == "cod")
            return $"""<p style="margin:0 0 20px;font-size:13px;color:#7b6b70">Payment: Cash on Delivery — please keep <strong style="color:#1D1517">{Money(o.Total, b.Commerce)}</strong> ready.</p>""";
        return "";
    }

    private static string Layout(Brand b, string heading, string introHtml, string bodyHtml, string? ctaLabel, string? ctaUrl)
    {
        var primary = b.Theme.PrimaryColor;
        var logo = !string.IsNullOrEmpty(b.General.LogoUrl)
            ? $"""<img src="{E(Abs(b, b.General.LogoUrl))}" alt="{E(b.General.StoreName)}" height="48" style="height:48px;max-width:220px;display:inline-block">"""
            : $"""<span style="font-family:Georgia,'Times New Roman',serif;font-size:28px;letter-spacing:.08em;color:{primary};font-weight:700">{E(b.General.StoreName.ToUpperInvariant())}</span>""";
        var cta = string.IsNullOrEmpty(ctaLabel) || string.IsNullOrEmpty(ctaUrl) ? "" : $"""
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px"><tr><td style="border-radius:999px;background:{primary}">
              <a href="{E(ctaUrl)}" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:600;letter-spacing:.04em;color:#ffffff;text-decoration:none;border-radius:999px">{E(ctaLabel)}</a>
            </td></tr></table>
            """;
        var socials = string.Join(" &nbsp;·&nbsp; ", new[] { ("Facebook", b.Social.Facebook), ("Instagram", b.Social.Instagram), ("TikTok", b.Social.TikTok), ("YouTube", b.Social.YouTube) }
            .Where(s => !string.IsNullOrWhiteSpace(s.Item2))
            .Select(s => $"""<a href="{E(s.Item2)}" style="color:#F6B6C6;text-decoration:none">{s.Item1}</a>"""));
        var year = DateTime.UtcNow.Year.ToString(CultureInfo.InvariantCulture);
        return $$"""
            <!doctype html>
            <html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{E(b.General.StoreName)}}</title></head>
            <body style="margin:0;padding:0;background:#FFF5F7;font-family:'Segoe UI',Helvetica,Arial,sans-serif;color:#1D1517">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFF5F7;padding:28px 12px">
                <tr><td align="center">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #F3E3E7">
                    <tr><td style="height:4px;background:linear-gradient(90deg,{{primary}},{{b.Theme.AccentColor}});background-color:{{primary}};font-size:0;line-height:0">&nbsp;</td></tr>
                    <tr><td align="center" style="padding:28px 32px 20px"><a href="{{E(b.BaseUrl)}}" style="text-decoration:none">{{logo}}</a></td></tr>
                    <tr><td style="padding:4px 32px 28px">
                      <h1 style="margin:0 0 10px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.3;color:#1D1517;font-weight:700">{{E(heading)}}</h1>
                      <p style="margin:0 0 20px;font-size:15px;line-height:1.65;color:#5b4b50">{{introHtml}}</p>
                      {{bodyHtml}}
                      {{cta}}
                    </td></tr>
                    <tr><td style="padding:22px 32px;background:#1D1517;color:#cbb9be;font-size:12px;line-height:1.7;text-align:center">
                      <div style="color:#ffffff;font-weight:600;letter-spacing:.06em">{{E(b.General.StoreName)}}</div>
                      <div>{{E(b.General.Address)}}{{(string.IsNullOrEmpty(b.General.Phone) ? "" : " · " + E(b.General.Phone))}}</div>
                      {{(socials.Length > 0 ? $"<div style=\"margin-top:6px\">{socials}</div>" : "")}}
                      <div style="margin-top:8px;color:#8f7d82">{{E(b.General.Copyright.Replace("{year}", year))}}</div>
                    </td></tr>
                  </table>
                </td></tr>
              </table>
            </body></html>
            """;
    }
}
