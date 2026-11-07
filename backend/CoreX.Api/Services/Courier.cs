using System.Globalization;
using System.Net.Http.Headers;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using Microsoft.Extensions.Caching.Memory;

namespace CoreX.Api.Services;

public sealed record CourierBooking(string ConsignmentId, string TrackingCode, string TrackingUrl, string? Status, decimal? Fee);

/// <summary>Where a Pathao parcel goes. City and zone come from Pathao's own lists.</summary>
public sealed class PathaoDestination
{
    public int? CityId { get; set; }
    public int? ZoneId { get; set; }
    public int? AreaId { get; set; }
    public decimal? Weight { get; set; }
}

public sealed record CourierOption(int Id, string Name);

/// <summary>
/// Books parcels with Bangladeshi couriers through their merchant APIs and reads delivery status back.
/// Steadfast needs only an API key and secret; Pathao uses OAuth tokens and its own city/zone IDs.
/// </summary>
public sealed class CourierService(SettingsService settings, IHttpClientFactory http, IMemoryCache cache, IConfiguration config, OrderService orders, AppDbContext db, ILogger<CourierService> log)
{
    public static readonly string[] Providers = ["steadfast", "pathao"];

    public static string Title(string? provider) => provider switch { "steadfast" => "Steadfast", "pathao" => "Pathao", _ => provider ?? "Courier" };

    public static bool IsConfigured(CourierSettings s, string provider) => provider switch
    {
        "steadfast" => s.Steadfast.Enabled && !string.IsNullOrWhiteSpace(s.Steadfast.ApiKey) && !string.IsNullOrWhiteSpace(s.Steadfast.SecretKey),
        "pathao" => s.Pathao.Enabled && !string.IsNullOrWhiteSpace(s.Pathao.ClientId) && !string.IsNullOrWhiteSpace(s.Pathao.ClientSecret) &&
                    !string.IsNullOrWhiteSpace(s.Pathao.Username) && !string.IsNullOrWhiteSpace(s.Pathao.Password) && s.Pathao.StoreId > 0,
        _ => false,
    };

    /// <summary>Cash the courier should collect: nothing if already paid online or verified.</summary>
    public static decimal CashToCollect(Order o) => o.PaymentStatus == PaymentStatus.Paid ? 0 : Math.Max(0, o.Total - o.PaidAmount);

    // ───────────── booking ─────────────

    /// <summary>Books the parcel and stores the consignment on the order. Optionally marks it shipped.</summary>
    public async Task<CourierBooking> BookAsync(Order order, string provider, PathaoDestination? destination, string? note, bool? markShipped, string actor,
        CancellationToken ct = default, bool newInvoice = false)
    {
        var s = await settings.GetAsync<CourierSettings>(ct);
        if (!Providers.Contains(provider)) throw new AppException("Choose Steadfast or Pathao.");
        if (!IsConfigured(s, provider)) throw new AppException($"{Title(provider)} isn't connected yet. Add your API keys in Settings → Courier.");
        if (OrderStatus.IsReleased(order.Status) || order.Status == OrderStatus.Delivered)
            throw new AppException($"Order {order.OrderNumber} is {order.Status}, so it can't be sent to the courier.");
        if (!string.IsNullOrEmpty(order.ConsignmentId) && order.CourierProvider is not null)
            throw new AppException($"Order {order.OrderNumber} is already booked with {Title(order.CourierProvider)} ({order.TrackingNumber}).");

        var noteText = string.Join(" · ", new[] { note, s.DefaultNote, order.Notes }.Where(n => !string.IsNullOrWhiteSpace(n)).Select(n => n!.Trim()).Distinct());
        var booking = provider == "steadfast"
            ? await SteadfastBookAsync(order, s, noteText, newInvoice, ct)
            : await PathaoBookAsync(order, s, destination ?? new PathaoDestination(), noteText, ct);

        order.CourierProvider = provider;
        order.CourierName = Title(provider);
        order.ConsignmentId = booking.ConsignmentId;
        order.TrackingNumber = booking.TrackingCode;
        order.TrackingUrl = booking.TrackingUrl;
        order.CourierStatus = booking.Status;
        order.CourierCheckedAt = DateTime.UtcNow;
        order.UpdatedAt = DateTime.UtcNow;
        var cod = CashToCollect(order);
        order.Events.Add(new OrderEvent
        {
            Message = $"Booked with {Title(provider)} — consignment {booking.ConsignmentId}, tracking {booking.TrackingCode}" +
                      $"{(cod > 0 ? $", cash to collect {cod.ToString("0.##", CultureInfo.InvariantCulture)}" : ", nothing to collect")}" +
                      $"{(booking.Fee is decimal fee ? $", delivery fee {fee.ToString("0.##", CultureInfo.InvariantCulture)}" : "")}.",
            Actor = actor,
            IsPublic = false,
        });
        await db.SaveChangesAsync(ct);

        if ((markShipped ?? s.MarkShippedOnBooking) && order.Status != OrderStatus.Shipped)
            await orders.UpdateStatusAsync(order, OrderStatus.Shipped, null, notify: true, actor, ct);
        return booking;
    }

    private HttpRequestMessage SteadfastRequest(HttpMethod method, string path, SteadfastConfig cfg, object? body = null)
    {
        var request = ProviderHttp.Json(method, ProviderUrls.Get(config, "Steadfast") + path, body);
        request.Headers.Add("Api-Key", cfg.ApiKey.Trim());
        request.Headers.Add("Secret-Key", settings.Unprotect(cfg.SecretKey));
        return request;
    }

    private async Task<CourierBooking> SteadfastBookAsync(Order o, CourierSettings s, string note, bool newInvoice, CancellationToken ct)
    {
        // Steadfast accepts each invoice number once, ever; a deliberate second parcel gets a suffix.
        var invoice = newInvoice || !string.IsNullOrEmpty(o.ConsignmentId) ? $"{o.OrderNumber}-{DateTime.UtcNow:HHmmss}" : o.OrderNumber;
        var body = new Dictionary<string, object?>
        {
            ["invoice"] = invoice,
            ["recipient_name"] = Text.Truncate(o.CustomerName, 100),
            ["recipient_phone"] = Phone.NormalizeBd(o.CustomerPhone) ?? o.CustomerPhone,
            ["recipient_address"] = Text.Truncate(FullAddress(o), 250),
            ["cod_amount"] = CashToCollect(o),
            ["note"] = Text.Truncate(note, 500),
            ["item_description"] = Text.Truncate(ItemsSummary(o, s), 500),
        };
        if (!string.IsNullOrWhiteSpace(o.CustomerEmail)) body["recipient_email"] = o.CustomerEmail;

        var reply = await CallAsync("Steadfast", () => SteadfastRequest(HttpMethod.Post, "/create_order", s.Steadfast, body), ct);
        var id = reply.Str("consignment", "consignment_id");
        var code = reply.Str("consignment", "tracking_code");
        if (reply.Ok && reply.Str("status") == "200" && id is not null && code is not null)
            return new CourierBooking(id, code, $"https://steadfast.com.bd/t/{code}", reply.Str("consignment", "status"), null);
        var error = J.Errors(reply.Node("errors")) ?? reply.Str("message") ?? reply.Snippet;
        // Never retry this silently: the earlier booking may be real (made in the Steadfast panel, or its reply got lost),
        // and a second one would send two parcels.
        if (error.Contains("invoice", StringComparison.OrdinalIgnoreCase) && error.Contains("taken", StringComparison.OrdinalIgnoreCase))
            throw new AppException($"Steadfast already has a parcel with invoice {invoice}. If it was booked in the Steadfast panel, enter its tracking number by hand instead. " +
                                   "Book again only if you really want a second parcel — it gets a new invoice number.", 409, new { invoiceTaken = true });
        throw new AppException("Steadfast: " + error);
    }

    private async Task<CourierBooking> PathaoBookAsync(Order o, CourierSettings s, PathaoDestination d, string note, CancellationToken ct)
    {
        var cfg = s.Pathao;
        var address = FullAddress(o);
        if (address.Length < 10) throw new AppException("Pathao needs a full delivery address (at least 10 characters). Edit the customer's address first.");
        var weight = Math.Clamp(d.Weight ?? (cfg.ItemWeight > 0 ? cfg.ItemWeight : 0.5m), 0.5m, 10m);
        var body = new Dictionary<string, object?>
        {
            ["store_id"] = cfg.StoreId,
            ["merchant_order_id"] = o.OrderNumber,
            ["recipient_name"] = Text.Truncate(o.CustomerName, 100),
            ["recipient_phone"] = Phone.NormalizeBd(o.CustomerPhone) ?? o.CustomerPhone,
            ["recipient_address"] = Text.Truncate(address, 220),
            ["delivery_type"] = 48,
            ["item_type"] = 2,
            ["special_instruction"] = Text.Truncate(note, 250),
            ["item_quantity"] = Math.Max(1, o.Items.Sum(i => i.Quantity)),
            ["item_weight"] = weight,
            ["amount_to_collect"] = (int)Math.Ceiling(CashToCollect(o)),
            ["item_description"] = Text.Truncate(ItemsSummary(o, s), 250),
        };
        if (d.CityId is > 0) body["recipient_city"] = d.CityId;
        if (d.ZoneId is > 0) body["recipient_zone"] = d.ZoneId;
        if (d.AreaId is > 0) body["recipient_area"] = d.AreaId;

        var reply = await PathaoCallAsync(cfg, HttpMethod.Post, "/aladdin/api/v1/orders", body, ct);
        var id = reply.Str("data", "consignment_id");
        if (reply.Ok && id is not null)
        {
            var phone = Phone.NormalizeBd(o.CustomerPhone) ?? o.CustomerPhone;
            return new CourierBooking(id, id, $"https://merchant.pathao.com/tracking?consignment_id={Uri.EscapeDataString(id)}&phone={Uri.EscapeDataString(phone)}",
                reply.Str("data", "order_status"), reply.Num("data", "delivery_fee"));
        }
        throw new AppException("Pathao: " + (J.Errors(reply.Node("errors")) ?? reply.Str("message") ?? reply.Snippet));
    }

    // ───────────── delivery status ─────────────

    /// <summary>Reads the courier's latest status and moves the order on: delivered, or returned (stock comes back).</summary>
    public async Task<string?> SyncAsync(Order order, string actor, CancellationToken ct = default)
    {
        if (order.CourierProvider is null || string.IsNullOrEmpty(order.ConsignmentId)) throw new AppException("This order wasn't booked through a courier API.");
        var s = await settings.GetAsync<CourierSettings>(ct);
        if (!IsConfigured(s, order.CourierProvider)) throw new AppException($"{Title(order.CourierProvider)} isn't connected any more. Check Settings → Courier.");

        var raw = order.CourierProvider == "steadfast" ? await SteadfastStatusAsync(order, s, ct) : await PathaoStatusAsync(order, s, ct);
        var previous = order.CourierStatus;
        order.CourierStatus = Text.Truncate(raw, 60);
        order.CourierCheckedAt = DateTime.UtcNow;
        var (target, label) = MapStatus(order.CourierProvider, raw);
        if (!string.Equals(previous, raw, StringComparison.OrdinalIgnoreCase))
            order.Events.Add(new OrderEvent { Message = $"{Title(order.CourierProvider)} status: {label}.", Actor = actor, IsPublic = false });
        await db.SaveChangesAsync(ct);

        if (target is not null && order.Status != target && !OrderStatus.IsReleased(order.Status))
        {
            var note = target == OrderStatus.Returned ? $"{Title(order.CourierProvider)} returned the parcel" : null;
            if (raw.Contains("partial", StringComparison.OrdinalIgnoreCase)) note = "Partly delivered — check what came back";
            await orders.UpdateStatusAsync(order, target, note, notify: true, actor, ct);
        }
        return raw;
    }

    /// <summary>Maps a courier status onto an order status (null = no change yet) plus a readable label.</summary>
    public static (string? OrderStatus, string Label) MapStatus(string provider, string? raw)
    {
        var key = (raw ?? "").Trim().ToLowerInvariant().Replace(' ', '_').Replace('-', '_');
        if (provider == "steadfast")
        {
            return key switch
            {
                "delivered" => (OrderStatus.Delivered, "Delivered"),
                "partial_delivered" => (OrderStatus.Delivered, "Partly delivered"),
                "cancelled" => (OrderStatus.Returned, "Cancelled — returned to you"),
                "in_review" => (null, "Waiting for pickup"),
                "pending" => (null, "Picked up, on the way"),
                "hold" => (null, "On hold"),
                "delivered_approval_pending" => (null, "Delivered (Steadfast is confirming)"),
                "partial_delivered_approval_pending" => (null, "Partly delivered (Steadfast is confirming)"),
                "cancelled_approval_pending" => (null, "Cancelled (Steadfast is confirming)"),
                "unknown_approval_pending" or "unknown" => (null, "Unknown — contact Steadfast"),
                _ => (null, string.IsNullOrWhiteSpace(raw) ? "Unknown" : raw!),
            };
        }
        return key switch
        {
            "delivered" => (OrderStatus.Delivered, "Delivered"),
            "partial_delivery" or "partial_delivered" => (OrderStatus.Delivered, "Partly delivered"),
            "return" or "returned" or "paid_return" => (OrderStatus.Returned, "Returned to you"),
            "pending" => (null, "Waiting for pickup"),
            "pickup_requested" or "assigned_for_pickup" => (null, "Pickup requested"),
            "picked" => (null, "Picked up"),
            "pickup_failed" => (null, "Pickup failed"),
            "pickup_cancelled" => (null, "Pickup cancelled"),
            "at_the_sorting_hub" or "in_transit" or "received_at_last_mile_hub" => (null, "On the way"),
            "assigned_for_delivery" => (null, "Out for delivery"),
            "delivery_failed" => (null, "Delivery failed — Pathao will retry"),
            "on_hold" or "hold" => (null, "On hold"),
            _ => (null, string.IsNullOrWhiteSpace(raw) ? "Unknown" : raw!.Replace('_', ' ')),
        };
    }

    private async Task<string> SteadfastStatusAsync(Order o, CourierSettings s, CancellationToken ct)
    {
        var reply = await CallAsync("Steadfast", () => SteadfastRequest(HttpMethod.Get, $"/status_by_cid/{Uri.EscapeDataString(o.ConsignmentId!)}", s.Steadfast), ct);
        return reply.Str("delivery_status") ?? throw new AppException("Steadfast: " + (reply.Str("message") ?? reply.Snippet));
    }

    private async Task<string> PathaoStatusAsync(Order o, CourierSettings s, CancellationToken ct)
    {
        var reply = await PathaoCallAsync(s.Pathao, HttpMethod.Get, $"/aladdin/api/v1/orders/{Uri.EscapeDataString(o.ConsignmentId!)}/info", null, ct);
        return reply.Str("data", "order_status_slug") ?? reply.Str("data", "order_status") ?? throw new AppException("Pathao: " + (reply.Str("message") ?? reply.Snippet));
    }

    // ───────────── connection test and Pathao lists ─────────────

    /// <summary>Checks the saved keys: Steadfast reports its balance, Pathao lists your stores.</summary>
    public async Task<string> TestAsync(string provider, CancellationToken ct = default)
    {
        var s = await settings.GetAsync<CourierSettings>(ct);
        if (provider == "steadfast")
        {
            if (string.IsNullOrWhiteSpace(s.Steadfast.ApiKey) || string.IsNullOrWhiteSpace(s.Steadfast.SecretKey)) throw new AppException("Save your Steadfast API key and secret key first.");
            var reply = await CallAsync("Steadfast", () => SteadfastRequest(HttpMethod.Get, "/get_balance", s.Steadfast), ct);
            if (reply.Ok && reply.Num("current_balance") is decimal balance)
                return $"Connected to Steadfast. Current balance: ৳{balance.ToString("N2", CultureInfo.InvariantCulture)}.";
            throw new AppException("Steadfast: " + (reply.Str("message") ?? (reply.Status == 401 ? "the API key or secret key is wrong." : reply.Snippet)));
        }
        if (provider == "pathao")
        {
            var stores = await PathaoStoresAsync(ct);
            var chosen = stores.FirstOrDefault(x => x.Id == s.Pathao.StoreId);
            return stores.Count == 0
                ? "Connected to Pathao, but your account has no stores yet. Create one in the Pathao merchant panel."
                : chosen is not null
                    ? $"Connected to Pathao. Parcels will be picked up from \"{chosen.Name}\"."
                    : $"Connected to Pathao. Now choose your pickup store: {string.Join(", ", stores.Select(x => $"{x.Name} (ID {x.Id})"))}.";
        }
        throw new AppException("Unknown courier.");
    }

    public Task<List<CourierOption>> PathaoStoresAsync(CancellationToken ct = default) =>
        PathaoListAsync("/aladdin/api/v1/stores", "store_id", "store_name", cacheFor: null, ct);

    public Task<List<CourierOption>> PathaoCitiesAsync(CancellationToken ct = default) =>
        PathaoListAsync("/aladdin/api/v1/city-list", "city_id", "city_name", TimeSpan.FromHours(12), ct);

    public Task<List<CourierOption>> PathaoZonesAsync(int cityId, CancellationToken ct = default) =>
        PathaoListAsync($"/aladdin/api/v1/cities/{cityId}/zone-list", "zone_id", "zone_name", TimeSpan.FromHours(12), ct);

    public Task<List<CourierOption>> PathaoAreasAsync(int zoneId, CancellationToken ct = default) =>
        PathaoListAsync($"/aladdin/api/v1/zones/{zoneId}/area-list", "area_id", "area_name", TimeSpan.FromHours(12), ct);

    private async Task<List<CourierOption>> PathaoListAsync(string path, string idField, string nameField, TimeSpan? cacheFor, CancellationToken ct)
    {
        var s = await settings.GetAsync<CourierSettings>(ct);
        var cfg = s.Pathao;
        if (string.IsNullOrWhiteSpace(cfg.ClientId) || string.IsNullOrWhiteSpace(cfg.ClientSecret)) throw new AppException("Save your Pathao API details in Settings → Courier first.");
        var cacheKey = $"pathao:{cfg.Sandbox}:{path}";
        if (cacheFor is not null && cache.TryGetValue(cacheKey, out List<CourierOption>? cached) && cached is not null) return cached;

        var reply = await PathaoCallAsync(cfg, HttpMethod.Get, path, null, ct);
        var list = new List<CourierOption>();
        if (reply.Node("data", "data") is { ValueKind: System.Text.Json.JsonValueKind.Array } rows)
        {
            foreach (var row in rows.EnumerateArray())
                if (J.Num(row, idField) is decimal id && J.Str(row, nameField) is { } name) list.Add(new CourierOption((int)id, name));
        }
        else if (!reply.Ok) throw new AppException("Pathao: " + (reply.Str("message") ?? reply.Snippet));
        list = list.OrderBy(o => o.Name, StringComparer.OrdinalIgnoreCase).ToList();
        if (cacheFor is not null) cache.Set(cacheKey, list, cacheFor.Value);
        return list;
    }

    // ───────────── HTTP plumbing ─────────────

    private string PathaoBase(PathaoConfig cfg) => ProviderUrls.Get(config, cfg.Sandbox ? "PathaoSandbox" : "PathaoLive");

    private async Task<string> PathaoTokenAsync(PathaoConfig cfg, bool fresh, CancellationToken ct)
    {
        var key = $"pathao-token:{cfg.Sandbox}:{cfg.ClientId}:{cfg.Username}";
        if (!fresh && cache.TryGetValue(key, out string? token) && token is not null) return token;
        var body = new
        {
            client_id = cfg.ClientId.Trim(),
            client_secret = settings.Unprotect(cfg.ClientSecret),
            grant_type = "password",
            username = cfg.Username.Trim(),
            password = settings.Unprotect(cfg.Password),
        };
        var reply = await CallAsync("Pathao", () => ProviderHttp.Json(HttpMethod.Post, PathaoBase(cfg) + "/aladdin/api/v1/issue-token", body), ct);
        var access = reply.Str("access_token");
        if (!reply.Ok || string.IsNullOrEmpty(access))
            throw new AppException("Pathao sign-in failed: " + (reply.Str("message") ?? "check the client ID, secret, email and password."));
        var lifetime = TimeSpan.FromSeconds(Math.Clamp((double)(reply.Num("expires_in") ?? 3600), 300, 86400 * 30) * 0.9);
        cache.Set(key, access, lifetime);
        return access;
    }

    private async Task<ProviderReply> PathaoCallAsync(PathaoConfig cfg, HttpMethod method, string path, object? body, CancellationToken ct)
    {
        for (var attempt = 0; ; attempt++)
        {
            var token = await PathaoTokenAsync(cfg, fresh: attempt > 0, ct);
            var reply = await CallAsync("Pathao", () =>
            {
                var request = ProviderHttp.Json(method, PathaoBase(cfg) + path, body);
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                return request;
            }, ct);
            if (reply.Status != 401 || attempt > 0) return reply;
        }
    }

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

    private static string FullAddress(Order o) =>
        string.Join(", ", new[] { o.ShippingAddress, o.ShippingArea, o.ShippingCity }.Where(p => !string.IsNullOrWhiteSpace(p)).Select(p => p!.Trim()).Distinct(StringComparer.OrdinalIgnoreCase));

    private static string ItemsSummary(Order o, CourierSettings s)
    {
        var items = string.Join(", ", o.Items.Select(i => $"{i.ProductName}{(i.SizeName is null ? "" : $" ({i.SizeName})")} x{i.Quantity}"));
        return string.IsNullOrWhiteSpace(s.ItemDescription) ? items : $"{s.ItemDescription.Trim()}: {items}";
    }
}
