using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Text.RegularExpressions;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Services;

public sealed class CartItemInput
{
    [Range(1, int.MaxValue)] public int VariantId { get; set; }
    [Range(1, 1000)] public int Quantity { get; set; } = 1;
}

public sealed class CartLine
{
    public int VariantId { get; set; }
    public int ProductId { get; set; }
    public string Name { get; set; } = "";
    public string Slug { get; set; } = "";
    public string? Image { get; set; }
    public string? Size { get; set; }
    public string? Color { get; set; }
    public string? Sku { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal? CompareAtPrice { get; set; }
    public int Quantity { get; set; }
    public int RequestedQuantity { get; set; }
    public int MaxQuantity { get; set; }
    public bool Available { get; set; }
    public string? Message { get; set; }
    public decimal LineTotal => Available ? UnitPrice * Quantity : 0;
    internal decimal CostPrice { get; set; }
    internal bool TracksStock { get; set; }
    internal bool Backorder { get; set; }
}

public sealed class QuoteRequest
{
    public List<CartItemInput> Items { get; set; } = [];
    public int? ZoneId { get; set; }
    [MaxLength(40)] public string? CouponCode { get; set; }
    [MaxLength(30)] public string? Phone { get; set; }
    [MaxLength(30)] public string? PaymentMethod { get; set; }
}

public sealed class Quote
{
    public List<CartLine> Lines { get; set; } = [];
    public decimal Subtotal { get; set; }
    public decimal Discount { get; set; }
    public decimal ShippingFee { get; set; }
    public decimal PaymentFee { get; set; }
    public decimal PaymentFeePercent { get; set; }
    public decimal Total { get; set; }
    public int? ZoneId { get; set; }
    public string? ZoneName { get; set; }
    public decimal? FreeShippingThreshold { get; set; }
    public string? CouponCode { get; set; }
    public string? CouponMessage { get; set; }
    public bool CouponValid { get; set; }
    public bool FreeShipping { get; set; }
    public bool HasIssues => Lines.Any(l => !l.Available || l.Quantity != l.RequestedQuantity);
}

public sealed class PricingService(AppDbContext db, SettingsService settings)
{
    public async Task<List<CartLine>> ResolveAsync(IReadOnlyList<CartItemInput> items, CancellationToken ct = default)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        // Merge duplicate lines for the same variant.
        var merged = items.Where(i => i.VariantId > 0 && i.Quantity > 0)
            .GroupBy(i => i.VariantId).Select(g => new CartItemInput { VariantId = g.Key, Quantity = g.Sum(x => x.Quantity) })
            .Take(50).ToList();
        var ids = merged.Select(i => i.VariantId).ToList();

        var rows = await db.ProductVariants.AsNoTracking()
            .Where(v => ids.Contains(v.Id))
            .Select(v => new
            {
                v.Id, v.ProductId, v.Stock, v.Price, v.IsActive, v.Sku,
                Size = v.Size != null ? v.Size.Name : null,
                Color = v.Color != null ? v.Color.Name : null,
                v.Product.Name, v.Product.Slug, v.Product.Status, ProductPrice = v.Product.Price, v.Product.FinalPrice, v.Product.CostPrice,
                v.Product.ManualStockOut, v.Product.TrackInventory, v.Product.AllowBackorder, ProductSku = v.Product.Sku,
                Image = v.Product.Images.OrderBy(i => i.ColorId == v.ColorId && v.ColorId != null ? 0 : 1).ThenBy(i => i.SortOrder)
                    .Select(i => i.ThumbUrl ?? i.Url).FirstOrDefault(),
            })
            .ToListAsync(ct);

        var lines = new List<CartLine>();
        foreach (var item in merged)
        {
            var r = rows.FirstOrDefault(x => x.Id == item.VariantId);
            if (r is null)
            {
                lines.Add(new CartLine { VariantId = item.VariantId, Name = "Unavailable item", RequestedQuantity = item.Quantity, Available = false, Message = "This item no longer exists." });
                continue;
            }

            var unit = r.Price ?? r.FinalPrice;
            var limitByStock = r.TrackInventory && !r.AllowBackorder;
            var max = Math.Max(0, Math.Min(commerce.MaxQuantityPerItem, limitByStock ? r.Stock : int.MaxValue));
            var available = r.Status == ProductStatus.Active && r.IsActive && !r.ManualStockOut && max > 0;
            var qty = available ? Math.Min(item.Quantity, max) : item.Quantity;
            string? message = null;
            if (!available) message = r.Status != ProductStatus.Active || !r.IsActive ? "This item is no longer available." : "Sold out.";
            else if (qty < item.Quantity) message = limitByStock && r.Stock < commerce.MaxQuantityPerItem ? $"Only {max} left — quantity updated." : $"Maximum {max} per order.";

            lines.Add(new CartLine
            {
                VariantId = r.Id, ProductId = r.ProductId, Name = r.Name, Slug = r.Slug, Image = r.Image, Size = r.Size, Color = r.Color,
                Sku = r.Sku ?? r.ProductSku, UnitPrice = unit, CompareAtPrice = r.ProductPrice > unit ? r.ProductPrice : null,
                Quantity = qty, RequestedQuantity = item.Quantity, MaxQuantity = max, Available = available, Message = message,
                CostPrice = r.CostPrice ?? 0, TracksStock = r.TrackInventory, Backorder = r.AllowBackorder,
            });
        }
        return lines;
    }

    public async Task<Quote> QuoteAsync(QuoteRequest req, int? userId, CancellationToken ct = default)
    {
        var quote = new Quote { Lines = await ResolveAsync(req.Items, ct) };
        quote.Subtotal = quote.Lines.Sum(l => l.LineTotal);

        ShippingZone? zone = null;
        if (req.ZoneId is int zid) zone = await db.ShippingZones.AsNoTracking().FirstOrDefaultAsync(z => z.Id == zid && z.IsActive, ct);
        quote.ZoneId = zone?.Id;
        quote.ZoneName = zone?.Name;
        quote.FreeShippingThreshold = zone?.FreeShippingThreshold;

        if (!string.IsNullOrWhiteSpace(req.CouponCode))
        {
            var result = await EvaluateCouponAsync(req.CouponCode, quote.Subtotal, userId, req.Phone, ct);
            quote.CouponCode = result.Coupon?.Code ?? req.CouponCode.Trim().ToUpperInvariant();
            quote.CouponValid = result.Error is null;
            quote.CouponMessage = result.Error ?? result.Message;
            if (result.Error is null)
            {
                quote.Discount = result.Discount;
                quote.FreeShipping = result.FreeShipping;
            }
        }

        if (zone is not null && quote.Subtotal > 0)
        {
            var free = quote.FreeShipping || (zone.FreeShippingThreshold is decimal t && quote.Subtotal >= t);
            quote.ShippingFee = free ? 0 : zone.Rate;
            quote.FreeShipping = free;
        }

        quote.Discount = Math.Min(quote.Discount, quote.Subtotal);
        var beforeFee = Math.Max(0, quote.Subtotal - quote.Discount + quote.ShippingFee);

        if (!string.IsNullOrWhiteSpace(req.PaymentMethod) && quote.Subtotal > 0)
        {
            var payments = await settings.GetAsync<PaymentSettings>(ct);
            if (payments.Methods.FirstOrDefault(m => m.Key == req.PaymentMethod) is { FeePercent: > 0 } method)
            {
                var commerce = await settings.GetAsync<CommerceSettings>(ct);
                quote.PaymentFeePercent = method.FeePercent;
                quote.PaymentFee = FeeFor(beforeFee, method.FeePercent, commerce.Decimals);
            }
        }

        quote.Total = beforeFee + quote.PaymentFee;
        return quote;
    }

    /// <summary>Percentage charge rounded up to the currency's precision, so the store never comes up short.</summary>
    public static decimal FeeFor(decimal amount, decimal percent, int decimals)
    {
        if (amount <= 0 || percent <= 0) return 0;
        var factor = decimals switch { <= 0 => 1m, 1 => 10m, _ => 100m };
        return Math.Ceiling(amount * Math.Min(percent, 100) / 100m * factor) / factor;
    }

    public sealed record CouponResult(Coupon? Coupon, decimal Discount, bool FreeShipping, string? Error, string? Message);

    public async Task<CouponResult> EvaluateCouponAsync(string code, decimal subtotal, int? userId, string? phone, CancellationToken ct = default)
    {
        var normalized = code.Trim().ToUpperInvariant();
        var c = await db.Coupons.AsNoTracking().FirstOrDefaultAsync(x => x.Code == normalized, ct);
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var now = DateTime.UtcNow;
        if (c is null || !c.IsActive) return new(null, 0, false, "This coupon code isn't valid.", null);
        if (c.StartsAt is DateTime s && s > now) return new(c, 0, false, "This coupon isn't active yet.", null);
        if (c.EndsAt is DateTime e && e < now) return new(c, 0, false, "This coupon has expired.", null);
        if (c.UsageLimit is int limit && c.UsedCount >= limit) return new(c, 0, false, "This coupon has reached its usage limit.", null);
        if (c.MinOrderAmount is decimal minOrder && subtotal < minOrder)
            return new(c, 0, false, $"Add {Notifier.Money(minOrder - subtotal, commerce)} more to use this coupon (minimum {Notifier.Money(minOrder, commerce)}).", null);

        if (c.PerCustomerLimit is int perCustomer)
        {
            var normalizedPhone = commerce.Country == "BD" ? Phone.NormalizeBd(phone) : Phone.NormalizeAny(phone);
            if (userId is not null || normalizedPhone is not null)
            {
                var used = await db.Orders.CountAsync(o => o.CouponCode == c.Code && o.Status != OrderStatus.Cancelled &&
                                                           ((userId != null && o.UserId == userId) || (normalizedPhone != null && o.CustomerPhone == normalizedPhone)), ct);
                if (used >= perCustomer) return new(c, 0, false, "You've already used this coupon.", null);
            }
        }

        switch (c.Type)
        {
            case CouponType.FreeShipping:
                return new(c, 0, true, null, "Free delivery applied!");
            case CouponType.Fixed:
                return new(c, Math.Min(c.Value, subtotal), false, null, $"You saved {Notifier.Money(Math.Min(c.Value, subtotal), commerce)}!");
            default:
                var discount = Math.Round(subtotal * Math.Clamp(c.Value, 0, 100) / 100m, Math.Clamp(commerce.Decimals, 0, 2), MidpointRounding.AwayFromZero);
                if (c.MaxDiscount is decimal cap) discount = Math.Min(discount, cap);
                return new(c, discount, false, null, $"{c.Value:0.##}% off applied — you saved {Notifier.Money(discount, commerce)}!");
        }
    }
}

public sealed class CheckoutRequest
{
    [Required, MaxLength(120)] public string Name { get; set; } = "";
    [Required, MaxLength(30)] public string Phone { get; set; } = "";
    [MaxLength(200), EmailAddress] public string? Email { get; set; }
    [Required, MaxLength(500)] public string Address { get; set; } = "";
    [MaxLength(120)] public string? Area { get; set; }
    [MaxLength(120)] public string? City { get; set; }
    public int? ZoneId { get; set; }
    [MaxLength(1000)] public string? Notes { get; set; }
    [Required, MaxLength(30)] public string PaymentMethod { get; set; } = "cod";
    [MaxLength(30)] public string? PaymentSender { get; set; }
    [MaxLength(80)] public string? PaymentTrxId { get; set; }
    [MaxLength(40)] public string? CouponCode { get; set; }
    /// <summary>SMS code that confirms the phone for cash-on-delivery orders, when that check is on.</summary>
    [MaxLength(10)] public string? OtpCode { get; set; }
    public bool SaveAddress { get; set; }
    [MinLength(1)] public List<CartItemInput> Items { get; set; } = [];
}

public sealed class OrderService(
    AppDbContext db, SettingsService settings, PricingService pricing, Notifier notifier, SmsNotifier sms, OtpService otp, ILogger<OrderService> log)
{
    public async Task<Order> PlaceAsync(CheckoutRequest req, ClaimsPrincipal principal, HttpContext http, string source = "website", string? actor = null, CancellationToken ct = default)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var payments = await settings.GetAsync<PaymentSettings>(ct);
        var isManual = source == "manual";
        int? userId = isManual ? null : principal.UserId();

        if (!isManual && userId is null && !commerce.GuestCheckout)
            throw new AppException("Please sign in to place an order.", 401);

        var phone = commerce.Country == "BD" ? Phone.NormalizeBd(req.Phone) : Phone.NormalizeAny(req.Phone);
        if (phone is null)
            throw new AppException(commerce.Country == "BD" ? "Please enter a valid Bangladeshi mobile number (01XXXXXXXXX)." : "Please enter a valid phone number.");
        if (!isManual && commerce.RequireEmail && string.IsNullOrWhiteSpace(req.Email))
            throw new AppException("Please enter your email address.");

        var hasZones = await db.ShippingZones.AnyAsync(z => z.IsActive, ct);
        if (hasZones && req.ZoneId is null) throw new AppException("Please choose your delivery area.");

        var method = payments.Methods.FirstOrDefault(m => m.Key == req.PaymentMethod && (m.Enabled || isManual))
                     ?? throw new AppException("Please choose a payment method.");
        string? trx = null, sender = null;
        if (method.Type == "manual")
        {
            if (method.RequireTransactionId && !isManual && (string.IsNullOrWhiteSpace(req.PaymentTrxId) || string.IsNullOrWhiteSpace(req.PaymentSender)))
                throw new AppException($"Please enter the {method.Title} number you paid from and the Transaction ID.");
            (sender, trx) = await CleanPaymentAsync(method, commerce, req.PaymentSender, req.PaymentTrxId, null, strict: !isManual, ct);
        }
        if (method.Type == "gateway" && !PaymentGateways.IsConfigured(method))
            throw new AppException($"{method.Title} isn't available right now. Please choose another payment method.");

        var quote = await pricing.QuoteAsync(new QuoteRequest { Items = req.Items, ZoneId = req.ZoneId, CouponCode = req.CouponCode, Phone = phone, PaymentMethod = method.Key }, userId, ct);
        if (hasZones && quote.ZoneId is null) throw new AppException("The selected delivery area is no longer available.");
        if (quote.Lines.Count == 0) throw new AppException("Your cart is empty.");
        if (quote.HasIssues)
            throw new AppException("Some items in your cart changed. Please review your cart and try again.", 409, quote.Lines);
        if (!string.IsNullOrWhiteSpace(req.CouponCode) && !quote.CouponValid)
            throw new AppException(quote.CouponMessage ?? "This coupon can't be applied.");
        if (!isManual && commerce.MinOrderAmount > 0 && quote.Subtotal < commerce.MinOrderAmount)
            throw new AppException($"The minimum order amount is {Notifier.Money(commerce.MinOrderAmount, commerce)}.");
        var phoneNote = !isManual && method.Type == "cod" ? await CheckPhoneCodeAsync(phone, req.OtpCode, commerce, ct) : null;

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        foreach (var line in quote.Lines.Where(l => l.TracksStock))
        {
            var qty = line.Quantity;
            var affected = line.Backorder
                ? await db.ProductVariants.Where(v => v.Id == line.VariantId)
                    .ExecuteUpdateAsync(s => s.SetProperty(v => v.Stock, v => v.Stock - qty), ct)
                : await db.ProductVariants.Where(v => v.Id == line.VariantId && v.Stock >= qty)
                    .ExecuteUpdateAsync(s => s.SetProperty(v => v.Stock, v => v.Stock - qty), ct);
            if (affected == 0)
                throw new AppException($"Sorry, \"{line.Name}\"{(line.Size is null ? "" : $" ({line.Size})")} just sold out. Please update your cart.", 409);
        }

        if (quote.CouponValid && quote.CouponCode is string couponCode)
        {
            var ok = await db.Coupons.Where(c => c.Code == couponCode && (c.UsageLimit == null || c.UsedCount < c.UsageLimit))
                .ExecuteUpdateAsync(s => s.SetProperty(c => c.UsedCount, c => c.UsedCount + 1), ct);
            if (ok == 0) throw new AppException("This coupon has just reached its usage limit.");
        }

        var seq = await db.NextOrderSequenceAsync(ct);
        var prefix = string.IsNullOrWhiteSpace(commerce.OrderPrefix) ? "" : commerce.OrderPrefix.Trim().ToUpperInvariant() + "-";
        var isPaidManual = method.Type == "manual" && !string.IsNullOrWhiteSpace(trx);
        var order = new Order
        {
            OrderNumber = prefix + seq,
            AccessKey = Text.RandomToken(24),
            UserId = userId,
            CustomerName = req.Name.Trim(),
            CustomerEmail = string.IsNullOrWhiteSpace(req.Email) ? null : req.Email.Trim(),
            CustomerPhone = phone,
            ShippingAddress = req.Address.Trim(),
            ShippingArea = req.Area?.Trim(),
            ShippingCity = string.IsNullOrWhiteSpace(req.City) ? quote.ZoneName ?? "" : req.City.Trim(),
            ShippingZoneId = quote.ZoneId,
            ShippingZoneName = quote.ZoneName,
            Notes = req.Notes?.Trim(),
            Subtotal = quote.Subtotal,
            Discount = quote.Discount,
            ShippingFee = quote.ShippingFee,
            PaymentFee = quote.PaymentFee,
            Total = quote.Total,
            CouponCode = quote.CouponValid ? quote.CouponCode : null,
            PaymentMethod = method.Key,
            PaymentMethodTitle = method.Title,
            PaymentStatus = isPaidManual ? PaymentStatus.Pending : PaymentStatus.Unpaid,
            PaymentTrxId = trx,
            PaymentSender = sender,
            Source = source,
            Ip = http.Connection.RemoteIpAddress?.ToString(),
            UserAgent = Text.Truncate(http.Request.Headers.UserAgent.ToString(), 400),
            Items = quote.Lines.Select(l => new OrderItem
            {
                ProductId = l.ProductId, VariantId = l.VariantId, ProductName = l.Name, ProductSlug = l.Slug, Sku = l.Sku,
                ColorName = l.Color, SizeName = l.Size, ImageUrl = l.Image, UnitPrice = l.UnitPrice, CostPrice = l.CostPrice,
                Quantity = l.Quantity, LineTotal = l.LineTotal,
            }).ToList(),
        };
        order.Events.Add(new OrderEvent
        {
            Status = OrderStatus.Pending,
            Message = isManual ? $"Order created manually by {actor}." : "Order placed.",
            Actor = isManual ? actor : "customer",
        });
        if (isPaidManual)
            order.Events.Add(new OrderEvent { Message = $"{method.Title} payment submitted — TrxID {trx}{(sender is null ? "" : $" from {sender}")}. Awaiting verification.", Actor = isManual ? actor : "customer" });
        if (phoneNote is not null) order.Events.Add(new OrderEvent { Message = phoneNote, Actor = "system", IsPublic = false });
        db.Orders.Add(order);

        if (userId is not null && req.SaveAddress)
        {
            var exists = await db.Addresses.AnyAsync(a => a.UserId == userId && a.Line == order.ShippingAddress && a.Phone == phone, ct);
            if (!exists)
            {
                var first = !await db.Addresses.AnyAsync(a => a.UserId == userId, ct);
                db.Addresses.Add(new Address
                {
                    UserId = userId.Value, Name = order.CustomerName, Phone = phone, Line = order.ShippingAddress,
                    Area = order.ShippingArea, City = order.ShippingCity, ZoneId = order.ShippingZoneId, IsDefault = first, Label = "Home",
                });
            }
        }
        await db.SaveChangesAsync(ct);

        await RecordMovementsAsync(order.Items, -1, "order", order.OrderNumber, actor ?? "customer", ct);
        await AdjustSalesAsync(order.Items, +1, ct);
        await tx.CommitAsync(ct);

        try
        {
            await notifier.OrderPlacedAsync(order);
            // Online-payment orders are texted once they're paid, so abandoned payments don't spam anyone.
            if (method.Type != "gateway") await sms.OrderPlacedAsync(order, customer: true, ct);
            await AlertLowStockAsync(order.Items, commerce, ct);
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Post-order notifications failed for {Order}", order.OrderNumber);
        }
        return order;
    }

    /// <summary>
    /// When "verify cash-on-delivery phones" is on, the customer must enter the SMS code before the order is placed.
    /// Returns an internal note when the check was skipped, or throws 428 (code sent) / 422 (wrong code).
    /// </summary>
    private async Task<string?> CheckPhoneCodeAsync(string phone, string? code, CommerceSettings commerce, CancellationToken ct)
    {
        if (!commerce.VerifyCodPhone || otp.IsVerified(phone) || !await sms.IsReadyAsync(ct)) return null;
        if (commerce.TrustReturningCustomers && await db.Orders.AnyAsync(o => o.CustomerPhone == phone && o.Status == OrderStatus.Delivered, ct)) return null;

        if (!string.IsNullOrWhiteSpace(code))
        {
            if (otp.Verify(phone, code)) return null;
            throw new AppException("That code isn't right. Check the SMS and try again, or send a new code.", 422, new { otpRequired = true, phone, cooldown = otp.Cooldown(phone) });
        }
        var sent = await SendPhoneCodeAsync(phone, ct);
        if (sent.Status == "sent")
            throw new AppException($"We've sent a 4-digit code to {phone}. Enter it to place your order.", 428, new { otpRequired = true, phone, cooldown = otp.Cooldown(phone) });
        if (sent.Status == "limited")
            throw new AppException(sent.Error!, 429, new { otpRequired = true, phone, cooldown = otp.Cooldown(phone) });
        // The SMS gateway is down: don't lose the sale, but flag the order for a confirmation call.
        log.LogWarning("Phone code for {Phone} could not be sent: {Error}", phone, sent.Error);
        return "Phone not verified by SMS (the code couldn't be sent). Call the customer to confirm before shipping.";
    }

    /// <summary>Sends a checkout code unless one went out moments ago. Status "limited" means too many requests.</summary>
    public async Task<SendResult> SendPhoneCodeAsync(string phone, CancellationToken ct = default)
    {
        if (otp.Cooldown(phone) > 0) return new SendResult("sent", null);
        var code = otp.Issue(phone);
        if (code is null) return new SendResult("limited", "Too many codes were sent to this number. Please try again in an hour, or call us to order.");
        return await sms.SendCodeAsync(phone, code, ct);
    }

    private static readonly Regex TrxPattern = new("^[A-Z0-9]{6,20}$", RegexOptions.Compiled);

    public static string? NormalizeTrx(string? value)
    {
        var cleaned = new string((value ?? "").Where(char.IsLetterOrDigit).ToArray()).ToUpperInvariant();
        return cleaned.Length == 0 ? null : cleaned;
    }

    /// <summary>
    /// Normalises the wallet number and Transaction ID. <paramref name="strict"/> (customer input) also checks the
    /// TrxID format and refuses one that is already attached to another live order.
    /// </summary>
    private async Task<(string? Sender, string? Trx)> CleanPaymentAsync(PaymentMethodConfig method, CommerceSettings commerce, string? senderInput, string? trxInput, int? orderId, bool strict, CancellationToken ct)
    {
        var trx = NormalizeTrx(trxInput);
        string? sender = null;
        if (!string.IsNullOrWhiteSpace(senderInput))
        {
            sender = commerce.Country == "BD" ? Phone.NormalizeBd(senderInput) : Phone.NormalizeAny(senderInput);
            if (sender is null)
            {
                if (strict) throw new AppException($"Enter the {method.Title} number you paid from, e.g. 01712345678.");
                sender = Text.Truncate(senderInput.Trim(), 30);
            }
        }
        if (trx is null || !strict) return (sender, trx);

        if (!TrxPattern.IsMatch(trx))
            throw new AppException("That Transaction ID doesn't look right. It's the 8–10 letters and numbers in your payment SMS, e.g. 9BG7XK2L1M.");
        if (await db.Orders.AnyAsync(o => o.PaymentTrxId == trx && o.Id != (orderId ?? 0) && o.Status != OrderStatus.Cancelled, ct))
            throw new AppException("This Transaction ID is already linked to another order. Please check it, or contact us if you think this is a mistake.");
        return (sender, trx);
    }

    /// <summary>A customer adds (or corrects) their wallet payment details after placing the order.</summary>
    public async Task SubmitPaymentAsync(Order order, string senderInput, string trxInput, CancellationToken ct = default)
    {
        var payments = await settings.GetAsync<PaymentSettings>(ct);
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var method = payments.Methods.FirstOrDefault(m => m.Key == order.PaymentMethod);
        if (method is not { Type: "manual" }) throw new AppException("This order isn't paid by mobile wallet.");
        if (OrderStatus.IsReleased(order.Status)) throw new AppException("This order is closed, so a payment can't be added.");
        if (order.PaymentStatus is PaymentStatus.Paid or PaymentStatus.Refunded) throw new AppException("This order is already paid. Thank you!");

        var (sender, trx) = await CleanPaymentAsync(method, commerce, senderInput, trxInput, order.Id, strict: true, ct);
        if (sender is null || trx is null) throw new AppException($"Please enter the {method.Title} number you paid from and the Transaction ID.");

        var corrected = order.PaymentStatus == PaymentStatus.Pending;
        order.PaymentSender = sender;
        order.PaymentTrxId = trx;
        order.PaymentStatus = PaymentStatus.Pending;
        order.UpdatedAt = DateTime.UtcNow;
        order.Events.Add(new OrderEvent
        {
            Message = $"{method.Title} payment {(corrected ? "details updated" : "submitted")} — TrxID {trx} from {sender}. Awaiting verification.",
            Actor = "customer",
        });
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Changes status, keeping stock and sales counters consistent with cancellations/returns.</summary>
    public async Task UpdateStatusAsync(Order order, string status, string? note, bool notify, string actor, CancellationToken ct = default)
    {
        if (!OrderStatus.All.Contains(status)) throw new AppException("Unknown order status.");
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var previous = order.Status;
        if (previous == status && string.IsNullOrWhiteSpace(note)) return;

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (previous != status)
        {
            var wasReleased = OrderStatus.IsReleased(previous);
            var nowReleased = OrderStatus.IsReleased(status);
            if (nowReleased && !wasReleased && !order.StockRestored)
            {
                await RestockAsync(order.Items, +1, ct);
                await RecordMovementsAsync(order.Items, +1, status == OrderStatus.Returned ? "return" : "cancel", order.OrderNumber, actor, ct);
                await AdjustSalesAsync(order.Items, -1, ct);
                order.StockRestored = true;
            }
            else if (!nowReleased && wasReleased && order.StockRestored)
            {
                await RestockAsync(order.Items, -1, ct);
                await RecordMovementsAsync(order.Items, -1, "reopen", order.OrderNumber, actor, ct);
                await AdjustSalesAsync(order.Items, +1, ct);
                order.StockRestored = false;
            }

            order.Status = status;
            var now = DateTime.UtcNow;
            switch (status)
            {
                case OrderStatus.Confirmed: order.ConfirmedAt ??= now; break;
                case OrderStatus.Shipped: order.ShippedAt ??= now; break;
                case OrderStatus.Delivered:
                    order.DeliveredAt ??= now;
                    if (commerce.AutoMarkCodPaidOnDelivery && order.PaymentMethod == "cod" && order.PaymentStatus != PaymentStatus.Paid)
                    {
                        order.PaymentStatus = PaymentStatus.Paid;
                        order.PaidAmount = order.Total;
                        order.Events.Add(new OrderEvent { Message = "Cash collected on delivery — marked as paid.", Actor = actor, IsPublic = false });
                    }
                    break;
                case OrderStatus.Cancelled: order.CancelledAt ??= now; break;
            }
        }

        order.UpdatedAt = DateTime.UtcNow;
        order.Events.Add(new OrderEvent
        {
            Status = previous != status ? status : null,
            Message = previous != status ? StatusMessage(status) + (string.IsNullOrWhiteSpace(note) ? "" : $" — {note.Trim()}") : note!.Trim(),
            Actor = actor,
            IsPublic = true,
        });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        if (notify && previous != status)
        {
            try
            {
                await notifier.OrderStatusChangedAsync(order, note);
                await sms.OrderStatusChangedAsync(order, ct);
            }
            catch (Exception ex) { log.LogWarning(ex, "Status notifications failed for {Order}", order.OrderNumber); }
        }
    }

    public static string StatusMessage(string status) => status switch
    {
        OrderStatus.Pending => "Order is pending confirmation.",
        OrderStatus.Confirmed => "Order confirmed.",
        OrderStatus.Processing => "Order is being packed.",
        OrderStatus.Shipped => "Order handed to the courier.",
        OrderStatus.Delivered => "Order delivered.",
        OrderStatus.Cancelled => "Order cancelled.",
        OrderStatus.Returned => "Order returned.",
        _ => "Status updated.",
    };

    private async Task RestockAsync(IEnumerable<OrderItem> items, int direction, CancellationToken ct)
    {
        foreach (var item in items.Where(i => i.VariantId is not null))
        {
            var change = item.Quantity * direction;
            await db.ProductVariants.Where(v => v.Id == item.VariantId && v.Product.TrackInventory)
                .ExecuteUpdateAsync(s => s.SetProperty(v => v.Stock, v => v.Stock + change), ct);
        }
    }

    private async Task RecordMovementsAsync(IEnumerable<OrderItem> items, int direction, string reason, string reference, string actor, CancellationToken ct)
    {
        var list = items.Where(i => i.VariantId is not null).ToList();
        if (list.Count == 0) return;
        var ids = list.Select(i => i.VariantId!.Value).Distinct().ToList();
        var variants = await db.ProductVariants.AsNoTracking().Where(v => ids.Contains(v.Id) && v.Product.TrackInventory)
            .Select(v => new { v.Id, v.ProductId, v.Stock }).ToListAsync(ct);
        foreach (var v in variants)
        {
            var qty = list.Where(i => i.VariantId == v.Id).Sum(i => i.Quantity);
            db.StockMovements.Add(new StockMovement
            {
                VariantId = v.Id, ProductId = v.ProductId, Change = qty * direction, StockAfter = v.Stock,
                Reason = reason, Reference = reference, ActorName = actor,
            });
        }
        var productIds = variants.Select(v => v.ProductId).Distinct().ToList();
        await db.SaveChangesAsync(ct);
        await StockTools.RecomputeTotalsAsync(db, productIds, ct);
    }

    private async Task AdjustSalesAsync(IEnumerable<OrderItem> items, int direction, CancellationToken ct)
    {
        foreach (var group in items.Where(i => i.ProductId is not null).GroupBy(i => i.ProductId!.Value))
        {
            var qty = group.Sum(i => i.Quantity) * direction;
            await db.Products.Where(p => p.Id == group.Key)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.SalesCount, p => p.SalesCount + qty < 0 ? 0 : p.SalesCount + qty), ct);
        }
    }

    private async Task AlertLowStockAsync(IEnumerable<OrderItem> items, CommerceSettings commerce, CancellationToken ct)
    {
        var ids = items.Where(i => i.VariantId is not null).Select(i => i.VariantId!.Value).Distinct().ToList();
        var low = await db.ProductVariants.AsNoTracking()
            .Where(v => ids.Contains(v.Id) && v.Product.TrackInventory && v.Stock <= commerce.LowStockThreshold)
            .Select(v => new
            {
                v.Product.Name, v.Stock,
                Variant = (v.Color != null ? v.Color.Name : "") + (v.Color != null && v.Size != null ? " / " : "") + (v.Size != null ? v.Size.Name : ""),
            })
            .ToListAsync(ct);
        await notifier.LowStockAsync(low.Select(l => (l.Name, l.Variant, l.Stock)));
    }
}

public static class StockTools
{
    public static Task RecomputeTotalsAsync(AppDbContext db, IReadOnlyCollection<int> productIds, CancellationToken ct = default) =>
        productIds.Count == 0
            ? Task.CompletedTask
            : db.Products.Where(p => productIds.Contains(p.Id))
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.TotalStock,
                    p => p.Variants.Where(v => v.IsActive && v.Stock > 0).Sum(v => (int?)v.Stock) ?? 0), ct);

    public static async Task RecomputeRatingAsync(AppDbContext db, int productId, CancellationToken ct = default)
    {
        var stats = await db.Reviews.Where(r => r.ProductId == productId && r.Status == ReviewStatus.Approved)
            .GroupBy(r => 1).Select(g => new { Avg = g.Average(r => (double)r.Rating), Count = g.Count() }).FirstOrDefaultAsync(ct);
        await db.Products.Where(p => p.Id == productId).ExecuteUpdateAsync(s => s
            .SetProperty(p => p.RatingAverage, stats == null ? 0 : stats.Avg)
            .SetProperty(p => p.RatingCount, stats == null ? 0 : stats.Count), ct);
    }
}
