using System.Globalization;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace CoreX.Api.Services;

/// <summary>
/// Online payments through SSLCommerz (cards, mobile banking, net banking) and bKash Tokenized Checkout.
/// The browser is only trusted to say "come back": every result is confirmed with the gateway server-to-server
/// before an order is marked paid, and a payment is recorded at most once.
/// </summary>
public sealed class PaymentGateways(
    SettingsService settings, IHttpClientFactory http, IMemoryCache cache, IConfiguration config, AppDbContext db,
    SmsNotifier sms, IHttpContextAccessor httpContext, ILogger<PaymentGateways> log)
{
    public static readonly string[] Providers = ["sslcommerz", "bkash"];

    public static string ProviderTitle(string provider) => provider switch { "sslcommerz" => "SSLCommerz", "bkash" => "bKash", _ => provider };

    public static bool IsConfigured(PaymentMethodConfig m) => m.Type == "gateway" && m.Provider switch
    {
        "sslcommerz" => !string.IsNullOrWhiteSpace(m.MerchantId) && !string.IsNullOrWhiteSpace(m.MerchantSecret),
        "bkash" => !string.IsNullOrWhiteSpace(m.MerchantId) && !string.IsNullOrWhiteSpace(m.MerchantSecret) &&
                   !string.IsNullOrWhiteSpace(m.MerchantUsername) && !string.IsNullOrWhiteSpace(m.MerchantPassword),
        _ => false,
    };

    /// <summary>Public address of the store, used for gateway callbacks and the page the customer returns to.</summary>
    public async Task<string> BaseUrlAsync(CancellationToken ct = default)
    {
        var general = await settings.GetAsync<GeneralSettings>(ct);
        if (!string.IsNullOrWhiteSpace(general.SiteUrl)) return general.SiteUrl.TrimEnd('/');
        if (httpContext.HttpContext?.Request is { } req) return $"{req.Scheme}://{req.Host}";
        return (config["App:PublicUrl"] ?? "").TrimEnd('/');
    }

    public static string ReturnUrl(string baseUrl, Order o, string result) =>
        $"{baseUrl}/order/{Uri.EscapeDataString(o.OrderNumber)}?key={Uri.EscapeDataString(o.AccessKey)}&payment={result}";

    private async Task<PaymentMethodConfig> MethodAsync(Order order, CancellationToken ct)
    {
        var payments = await settings.GetAsync<PaymentSettings>(ct);
        var method = payments.Methods.FirstOrDefault(m => m.Key == order.PaymentMethod);
        if (method is not { Type: "gateway" }) throw new AppException("This order isn't paid online.");
        if (!IsConfigured(method)) throw new AppException("Online payment isn't available right now. Please contact us to pay another way.");
        return method;
    }

    // ───────────── start ─────────────

    /// <summary>Opens a payment session for the order and returns the gateway page the customer should go to.</summary>
    public async Task<string> StartAsync(Order order, CancellationToken ct = default)
    {
        if (OrderStatus.IsReleased(order.Status)) throw new AppException("This order was cancelled, so it can't be paid.");
        if (order.PaymentStatus is PaymentStatus.Paid or PaymentStatus.Pending) throw new AppException("This order is already paid. Thank you!");
        var method = await MethodAsync(order, ct);
        var baseUrl = await BaseUrlAsync(ct);
        if (!baseUrl.StartsWith("http", StringComparison.OrdinalIgnoreCase)) throw new AppException("Set your website address in Settings → General before taking online payments.");

        var session = $"{order.OrderNumber}-{Text.RandomToken(6).Replace("-", "").Replace("_", "")}".ToUpperInvariant();
        var (url, gatewayId) = method.Provider switch
        {
            "sslcommerz" => (await SslStartAsync(order, method, session, baseUrl, ct), session),
            "bkash" => await BkashStartAsync(order, method, session, baseUrl, ct),
            _ => throw new AppException("Unknown payment gateway."),
        };

        await db.Orders.Where(o => o.Id == order.Id).ExecuteUpdateAsync(s => s.SetProperty(o => o.GatewaySessionId, gatewayId), ct);
        order.GatewaySessionId = gatewayId;
        return url;
    }

    private string SslBase(PaymentMethodConfig m) => ProviderUrls.Get(config, m.Sandbox ? "SslCommerzSandbox" : "SslCommerzLive");

    private async Task<string> SslStartAsync(Order o, PaymentMethodConfig m, string tranId, string baseUrl, CancellationToken ct)
    {
        var general = await settings.GetAsync<GeneralSettings>(ct);
        var products = string.Join(", ", o.Items.Select(i => i.ProductName).Distinct());
        var fields = new Dictionary<string, string>
        {
            ["store_id"] = m.MerchantId.Trim(),
            ["store_passwd"] = settings.Unprotect(m.MerchantSecret),
            ["total_amount"] = Amount(o.Total),
            ["currency"] = "BDT",
            ["tran_id"] = tranId,
            ["success_url"] = $"{baseUrl}/api/pay/sslcommerz/success",
            ["fail_url"] = $"{baseUrl}/api/pay/sslcommerz/fail",
            ["cancel_url"] = $"{baseUrl}/api/pay/sslcommerz/cancel",
            ["ipn_url"] = $"{baseUrl}/api/pay/sslcommerz/ipn",
            ["cus_name"] = Text.Truncate(o.CustomerName, 50),
            // SSLCommerz insists on an email; fall back to the store's own when the customer gave none.
            ["cus_email"] = string.IsNullOrWhiteSpace(o.CustomerEmail) ? (string.IsNullOrWhiteSpace(general.Email) ? "customer@example.com" : general.Email) : o.CustomerEmail!,
            ["cus_add1"] = Text.Truncate(o.ShippingAddress, 50),
            ["cus_city"] = Text.Truncate(string.IsNullOrWhiteSpace(o.ShippingCity) ? "Dhaka" : o.ShippingCity, 50),
            ["cus_country"] = "Bangladesh",
            ["cus_phone"] = o.CustomerPhone,
            ["shipping_method"] = "NO",
            ["num_of_item"] = o.Items.Sum(i => i.Quantity).ToString(CultureInfo.InvariantCulture),
            ["product_name"] = Text.Truncate(products, 250),
            ["product_category"] = "Clothing",
            ["product_profile"] = "physical-goods",
            ["value_a"] = o.OrderNumber,
        };
        var reply = await CallAsync("SSLCommerz", () => ProviderHttp.Form($"{SslBase(m)}/gwprocess/v4/api.php", fields), ct);
        var url = reply.Str("GatewayPageURL");
        if (reply.Str("status") == "SUCCESS" && !string.IsNullOrWhiteSpace(url)) return url;
        log.LogWarning("SSLCommerz session failed for {Order}: {Reply}", o.OrderNumber, reply.Snippet);
        throw new AppException("SSLCommerz couldn't start the payment: " + (reply.Str("failedreason") is { Length: > 0 } r ? r : reply.Snippet), 502);
    }

    private string BkashBase(PaymentMethodConfig m) => ProviderUrls.Get(config, m.Sandbox ? "BkashSandbox" : "BkashLive");

    private async Task<(string Url, string PaymentId)> BkashStartAsync(Order o, PaymentMethodConfig m, string invoice, string baseUrl, CancellationToken ct)
    {
        var body = new
        {
            mode = "0011",
            payerReference = Phone.NormalizeBd(o.CustomerPhone) ?? o.CustomerPhone,
            callbackURL = $"{baseUrl}/api/pay/bkash/callback",
            amount = Amount(o.Total),
            currency = "BDT",
            intent = "sale",
            merchantInvoiceNumber = invoice,
        };
        var reply = await BkashCallAsync(m, "/tokenized/checkout/create", body, ct);
        var url = reply.Str("bkashURL");
        var paymentId = reply.Str("paymentID");
        if (reply.Str("statusCode") == "0000" && url is not null && paymentId is not null) return (url, paymentId);
        throw new AppException("bKash couldn't start the payment: " + BkashError(reply), 502);
    }

    // ───────────── finish ─────────────

    /// <summary>SSLCommerz success redirect or IPN: confirms with the validation API, then records the payment.</summary>
    public async Task<Order?> CompleteSslCommerzAsync(string? tranId, string? valId, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(tranId)) return null;
        var order = await db.Orders.FirstOrDefaultAsync(o => o.GatewaySessionId == tranId, ct);
        if (order is null || string.IsNullOrWhiteSpace(valId)) return order;
        var method = await MethodAsync(order, ct);
        var url = $"{SslBase(method)}/validator/api/validationserverAPI.php?val_id={Uri.EscapeDataString(valId)}" +
                  $"&store_id={Uri.EscapeDataString(method.MerchantId.Trim())}&store_passwd={Uri.EscapeDataString(settings.Unprotect(method.MerchantSecret))}&format=json";
        var reply = await CallAsync("SSLCommerz", () => ProviderHttp.Json(HttpMethod.Get, url), ct);
        await ApplySslValidationAsync(order, method, reply, ct);
        return order;
    }

    private async Task<bool> ApplySslValidationAsync(Order order, PaymentMethodConfig method, ProviderReply reply, CancellationToken ct)
    {
        var status = reply.Str("status");
        if (status is not ("VALID" or "VALIDATED") || reply.Str("tran_id") != order.GatewaySessionId)
        {
            log.LogWarning("SSLCommerz validation rejected for {Order}: {Reply}", order.OrderNumber, reply.Snippet);
            return false;
        }
        var amount = reply.Num("amount") ?? 0;
        var currencyOk = string.Equals(reply.Str("currency") ?? reply.Str("currency_type") ?? "BDT", "BDT", StringComparison.OrdinalIgnoreCase);
        var risky = reply.Str("risk_level") == "1";
        var detail = string.Join(", ", new[] { reply.Str("card_type"), reply.Str("card_no") }.Where(x => !string.IsNullOrWhiteSpace(x)));
        var review = risky ? "SSLCommerz flagged this payment as risky — confirm it in your SSLCommerz panel before shipping."
            : !currencyOk || amount + 0.5m < order.Total ? $"The amount paid ({Amount(amount)}) is less than the order total — check before shipping." : null;
        await RecordPaidAsync(order, method, amount, reply.Str("bank_tran_id") ?? reply.Str("val_id") ?? order.GatewaySessionId!, detail, review, ct);
        return true;
    }

    /// <summary>bKash callback: executes the payment (or reads its status if execution already happened).</summary>
    public async Task<(Order? Order, string Result)> CompleteBkashAsync(string? paymentId, string? status, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(paymentId)) return (null, "failed");
        var order = await db.Orders.FirstOrDefaultAsync(o => o.GatewaySessionId == paymentId, ct);
        if (order is null) return (null, "failed");
        if (!string.Equals(status, "success", StringComparison.OrdinalIgnoreCase))
        {
            var result = string.Equals(status, "cancel", StringComparison.OrdinalIgnoreCase) ? "cancelled" : "failed";
            await NoteAsync(order, result == "cancelled" ? "bKash payment was cancelled by the customer." : "bKash payment didn't go through.", ct);
            return (order, result);
        }
        var method = await MethodAsync(order, ct);
        var reply = await BkashCallAsync(method, "/tokenized/checkout/execute", new { paymentID = paymentId }, ct);
        if (reply.Str("transactionStatus") is null)
        {
            // Execute can time out or report "already executed"; the status query is the source of truth.
            reply = await BkashCallAsync(method, "/tokenized/checkout/payment/status", new { paymentID = paymentId }, ct);
        }
        return (order, await ApplyBkashAsync(order, method, reply, ct) ? "success" : "failed");
    }

    private async Task<bool> ApplyBkashAsync(Order order, PaymentMethodConfig method, ProviderReply reply, CancellationToken ct)
    {
        if (reply.Str("transactionStatus") != "Completed" || reply.Str("trxID") is not { Length: > 0 } trx)
        {
            log.LogWarning("bKash payment not completed for {Order}: {Reply}", order.OrderNumber, reply.Snippet);
            await NoteAsync(order, $"bKash payment didn't complete ({BkashError(reply)}).", ct);
            return false;
        }
        var amount = reply.Num("amount") ?? 0;
        var review = amount + 0.5m < order.Total ? $"The amount paid ({Amount(amount)}) is less than the order total — check before shipping." : null;
        await RecordPaidAsync(order, method, amount, trx, reply.Str("customerMsisdn") is { } from ? $"from {from}" : "", review, ct);
        return true;
    }

    /// <summary>
    /// Asks the gateway whether an unfinished payment actually went through (lost callback, closed tab).
    /// Returns true when the order turned out to be paid.
    /// </summary>
    public async Task<bool> ReconcileAsync(Order order, CancellationToken ct = default)
    {
        if (order.PaymentStatus == PaymentStatus.Paid) return true;
        if (string.IsNullOrEmpty(order.GatewaySessionId)) return false;
        var method = await MethodAsync(order, ct);
        if (method.Provider == "bkash")
        {
            var reply = await BkashCallAsync(method, "/tokenized/checkout/payment/status", new { paymentID = order.GatewaySessionId }, ct);
            return reply.Str("transactionStatus") == "Completed" && await ApplyBkashAsync(order, method, reply, ct);
        }
        var url = $"{SslBase(method)}/validator/api/merchantTransIDvalidationAPI.php?tran_id={Uri.EscapeDataString(order.GatewaySessionId)}" +
                  $"&store_id={Uri.EscapeDataString(method.MerchantId.Trim())}&store_passwd={Uri.EscapeDataString(settings.Unprotect(method.MerchantSecret))}&format=json";
        var list = await CallAsync("SSLCommerz", () => ProviderHttp.Json(HttpMethod.Get, url), ct);
        if (list.Node("element") is { ValueKind: System.Text.Json.JsonValueKind.Array } rows)
        {
            foreach (var row in rows.EnumerateArray())
            {
                if (J.Str(row, "status") is not ("VALID" or "VALIDATED")) continue;
                var single = new ProviderReply(200, row.GetRawText(), row);
                if (await ApplySslValidationAsync(order, method, single, ct)) return true;
            }
        }
        return false;
    }

    /// <summary>Records a confirmed payment exactly once, even when the redirect and the IPN arrive together.</summary>
    private async Task RecordPaidAsync(Order order, PaymentMethodConfig method, decimal amount, string trxId, string detail, string? review, CancellationToken ct)
    {
        var status = review is null ? PaymentStatus.Paid : PaymentStatus.Pending;
        var now = DateTime.UtcNow;
        var trx = Text.Truncate(trxId, 80);
        var affected = await db.Orders
            .Where(o => o.Id == order.Id && o.PaymentStatus != PaymentStatus.Paid && o.PaymentStatus != PaymentStatus.Refunded &&
                        (o.PaymentStatus != PaymentStatus.Pending || o.PaymentTrxId != trx))
            .ExecuteUpdateAsync(s => s
                .SetProperty(o => o.PaymentStatus, status)
                .SetProperty(o => o.PaidAmount, amount)
                .SetProperty(o => o.PaymentTrxId, trx)
                .SetProperty(o => o.UpdatedAt, now), ct);
        if (affected == 0) return;

        order.PaymentStatus = status;
        order.PaidAmount = amount;
        order.PaymentTrxId = trx;
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        db.OrderEvents.Add(new OrderEvent
        {
            OrderId = order.Id,
            Message = $"Paid {Notifier.Money(amount, commerce)} online with {method.Title} — TrxID {trx}{(string.IsNullOrWhiteSpace(detail) ? "" : $" ({detail})")}.",
            Actor = ProviderTitle(method.Provider),
            IsPublic = true,
        });
        if (review is not null) db.OrderEvents.Add(new OrderEvent { OrderId = order.Id, Message = review, Actor = "system", IsPublic = false });
        if (OrderStatus.IsReleased(order.Status))
            db.OrderEvents.Add(new OrderEvent { OrderId = order.Id, Message = "This payment arrived after the order was cancelled. Reopen the order or refund the customer.", Actor = "system", IsPublic = false });
        await db.SaveChangesAsync(ct);

        try
        {
            var full = await db.Orders.AsNoTracking().Include(o => o.Items).FirstAsync(o => o.Id == order.Id, ct);
            if (status == PaymentStatus.Paid) await sms.PaymentAsync(full, received: true, ct);
            await sms.OrderPlacedAsync(full, customer: false, ct);
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Payment notifications failed for {Order}", order.OrderNumber);
        }
    }

    public async Task NoteAsync(Order order, string message, CancellationToken ct = default)
    {
        db.OrderEvents.Add(new OrderEvent { OrderId = order.Id, Message = message, Actor = "system", IsPublic = false });
        await db.SaveChangesAsync(ct);
    }

    // ───────────── admin test ─────────────

    /// <summary>Checks the credentials without charging anyone: bKash grants a token, SSLCommerz opens a session.</summary>
    public async Task<string> TestAsync(PaymentMethodConfig m, CancellationToken ct = default)
    {
        if (!IsConfigured(m)) throw new AppException("Fill in all the gateway details and save first.");
        if (m.Provider == "bkash")
        {
            await BkashTokenAsync(m, fresh: true, ct);
            return $"Connected to bKash{(m.Sandbox ? " (sandbox)" : "")}. Customers can pay with bKash at checkout.";
        }
        var baseUrl = await BaseUrlAsync(ct);
        var fields = new Dictionary<string, string>
        {
            ["store_id"] = m.MerchantId.Trim(), ["store_passwd"] = settings.Unprotect(m.MerchantSecret), ["total_amount"] = "10.00", ["currency"] = "BDT",
            ["tran_id"] = "TEST-" + Text.RandomToken(6), ["success_url"] = baseUrl + "/", ["fail_url"] = baseUrl + "/", ["cancel_url"] = baseUrl + "/",
            ["cus_name"] = "Test", ["cus_email"] = "test@example.com", ["cus_add1"] = "Dhaka", ["cus_city"] = "Dhaka", ["cus_country"] = "Bangladesh",
            ["cus_phone"] = "01700000000", ["shipping_method"] = "NO", ["num_of_item"] = "1", ["product_name"] = "Connection test",
            ["product_category"] = "Test", ["product_profile"] = "general",
        };
        var reply = await CallAsync("SSLCommerz", () => ProviderHttp.Form($"{SslBase(m)}/gwprocess/v4/api.php", fields), ct);
        if (reply.Str("status") == "SUCCESS") return $"Connected to SSLCommerz{(m.Sandbox ? " (sandbox)" : "")}. Customers can pay by card or mobile banking.";
        throw new AppException("SSLCommerz: " + (reply.Str("failedreason") is { Length: > 0 } r ? r : reply.Snippet));
    }

    // ───────────── bKash plumbing ─────────────

    private async Task<string> BkashTokenAsync(PaymentMethodConfig m, bool fresh, CancellationToken ct)
    {
        var key = $"bkash-token:{m.Sandbox}:{m.MerchantId}";
        if (!fresh && cache.TryGetValue(key, out string? token) && token is not null) return token;
        var reply = await CallAsync("bKash", () =>
        {
            var request = ProviderHttp.Json(HttpMethod.Post, $"{BkashBase(m)}/tokenized/checkout/token/grant",
                new { app_key = m.MerchantId.Trim(), app_secret = settings.Unprotect(m.MerchantSecret) });
            request.Headers.Add("username", m.MerchantUsername.Trim());
            request.Headers.Add("password", settings.Unprotect(m.MerchantPassword));
            return request;
        }, ct);
        var idToken = reply.Str("id_token");
        if (string.IsNullOrEmpty(idToken)) throw new AppException("bKash sign-in failed: " + BkashError(reply));
        var lifetime = TimeSpan.FromSeconds(Math.Clamp((double)(reply.Num("expires_in") ?? 3600), 120, 3600) * 0.9);
        cache.Set(key, idToken, lifetime);
        return idToken;
    }

    private async Task<ProviderReply> BkashCallAsync(PaymentMethodConfig m, string path, object body, CancellationToken ct)
    {
        for (var attempt = 0; ; attempt++)
        {
            var token = await BkashTokenAsync(m, fresh: attempt > 0, ct);
            var reply = await CallAsync("bKash", () =>
            {
                var request = ProviderHttp.Json(HttpMethod.Post, BkashBase(m) + path, body);
                request.Headers.TryAddWithoutValidation("Authorization", token);
                request.Headers.Add("X-APP-Key", m.MerchantId.Trim());
                return request;
            }, ct);
            if (reply.Status != 401 || attempt > 0) return reply;
        }
    }

    private static string BkashError(ProviderReply r) =>
        r.Str("statusMessage") ?? r.Str("errorMessage") ?? r.Str("message") ?? (r.Body.Length == 0 ? $"HTTP {r.Status}" : r.Snippet);

    private async Task<ProviderReply> CallAsync(string provider, Func<HttpRequestMessage> build, CancellationToken ct)
    {
        try
        {
            using var request = build();
            return await ProviderHttp.SendAsync(http.CreateClient(ProviderHttp.ClientName), request, ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            log.LogWarning(ex, "{Provider} request failed", provider);
            throw new AppException(ProviderHttp.Describe(ex, provider), 502);
        }
    }

    private static string Amount(decimal value) => value.ToString("0.00", CultureInfo.InvariantCulture);
}
