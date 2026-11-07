using System.ComponentModel.DataAnnotations;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers;

[ApiController]
[Route("api")]
public class CheckoutController(AppDbContext db, PricingService pricing, OrderService orders, SettingsService settings, PaymentGateways gateways, ILogger<CheckoutController> log) : ControllerBase
{
    public sealed class CartRequest
    {
        public List<CartItemInput> Items { get; set; } = [];
    }

    [HttpPost("cart/validate")]
    public async Task<IActionResult> Validate(CartRequest req, CancellationToken ct) =>
        Ok(await pricing.ResolveAsync(req.Items, ct));

    [HttpPost("checkout/quote")]
    public async Task<IActionResult> Quote(QuoteRequest req, CancellationToken ct) =>
        Ok(await pricing.QuoteAsync(req, User.UserId(), ct));

    [HttpPost("checkout")]
    [EnableRateLimiting("orders")]
    public async Task<IActionResult> Place(CheckoutRequest req, CancellationToken ct)
    {
        var order = await orders.PlaceAsync(req, User, HttpContext, ct: ct);
        var methods = (await settings.GetAsync<PaymentSettings>(ct)).Methods;
        string? paymentUrl = null, paymentError = null;
        if (methods.FirstOrDefault(m => m.Key == order.PaymentMethod) is { Type: "gateway" })
        {
            // The order is saved either way; if the gateway is down the customer can retry from the order page.
            try { paymentUrl = await gateways.StartAsync(order, ct); }
            catch (Exception ex) when (ex is AppException or HttpRequestException)
            {
                log.LogWarning(ex, "Couldn't start online payment for {Order}", order.OrderNumber);
                paymentError = ex.Message;
            }
        }
        return Ok(new
        {
            order.OrderNumber, order.AccessKey, order.Total, paymentUrl, paymentError,
            items = order.Items.Select(i => new { i.ProductId, i.ProductName, i.UnitPrice, i.Quantity }),
        });
    }

    public sealed class CodeRequest
    {
        [Required, MaxLength(30)] public string Phone { get; set; } = "";
    }

    /// <summary>Re-sends the checkout SMS code (the first one goes out automatically when the order is submitted).</summary>
    [HttpPost("checkout/otp")]
    [EnableRateLimiting("forms")]
    public async Task<IActionResult> SendCode(CodeRequest req, CancellationToken ct)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        if (!commerce.VerifyCodPhone) return Ok(new { sent = false });
        var phone = Phone.NormalizeBd(req.Phone) ?? Phone.NormalizeAny(req.Phone) ?? throw new AppException("Enter a valid mobile number.");
        var result = await orders.SendPhoneCodeAsync(phone, ct);
        return result.Status switch
        {
            "sent" => Ok(new { sent = true, phone, cooldown = OtpService.ResendSeconds }),
            "limited" => throw new AppException(result.Error!, 429),
            _ => throw new AppException("We couldn't send the code right now. Please try again in a minute.", 502),
        };
    }

    public sealed class PayRequest
    {
        [Required, MaxLength(64)] public string Key { get; set; } = "";
    }

    /// <summary>Starts (or restarts) the online payment for an order from the customer's order page.</summary>
    [HttpPost("orders/{number}/pay")]
    [EnableRateLimiting("forms")]
    public async Task<IActionResult> Pay(string number, PayRequest req, CancellationToken ct)
    {
        var order = await db.Orders.AsNoTracking().Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.OrderNumber == number && o.AccessKey == req.Key, ct);
        if (order is null) return NotFound(new { error = "Order not found." });
        // A payment from an earlier attempt may have gone through without the customer seeing it.
        if (!string.IsNullOrEmpty(order.GatewaySessionId))
        {
            var tracked = await db.Orders.FirstAsync(o => o.Id == order.Id, ct);
            try
            {
                if (await gateways.ReconcileAsync(tracked, ct)) return Ok(new { paid = true, url = (string?)null });
            }
            catch (AppException) { }
        }
        return Ok(new { paid = false, url = await gateways.StartAsync(order, ct) });
    }

    [HttpGet("orders/{number}")]
    public async Task<IActionResult> GetOrder(string number, [FromQuery] string key, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(key)) return NotFound(new { error = "Order not found." });
        var order = await LoadAsync(o => o.OrderNumber == number && o.AccessKey == key, ct);
        if (order is null) return NotFound(new { error = "Order not found." });
        return Ok(await OrderViews.PublicAsync(order, settings, full: true));
    }

    public sealed class TrackRequest
    {
        [Required, MaxLength(30)] public string OrderNumber { get; set; } = "";
        [Required, MaxLength(30)] public string Phone { get; set; } = "";
    }

    [HttpPost("orders/track")]
    [EnableRateLimiting("forms")]
    public async Task<IActionResult> Track(TrackRequest req, CancellationToken ct)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var phone = (commerce.Country == "BD" ? Phone.NormalizeBd(req.Phone) : Phone.NormalizeAny(req.Phone)) ?? req.Phone.Trim();
        var number = req.OrderNumber.Trim().ToUpperInvariant().TrimStart('#');
        var order = await LoadAsync(o => o.OrderNumber == number && o.CustomerPhone == phone, ct);
        if (order is null) throw new AppException("We couldn't find an order with that number and phone. Please check and try again.", 404);
        return Ok(await OrderViews.PublicAsync(order, settings, full: false));
    }

    public sealed class SubmitPaymentRequest
    {
        [Required, MaxLength(64)] public string Key { get; set; } = "";
        [Required, MaxLength(30)] public string Sender { get; set; } = "";
        [Required, MaxLength(80)] public string TrxId { get; set; } = "";
    }

    /// <summary>Lets a customer add or correct their bKash/Nagad payment from the order page.</summary>
    [HttpPost("orders/{number}/payment")]
    [EnableRateLimiting("forms")]
    public async Task<IActionResult> SubmitPayment(string number, SubmitPaymentRequest req, CancellationToken ct)
    {
        var order = await db.Orders.Include(o => o.Items).Include(o => o.Events).AsSplitQuery()
            .FirstOrDefaultAsync(o => o.OrderNumber == number && o.AccessKey == req.Key, ct);
        if (order is null) return NotFound(new { error = "Order not found." });
        await orders.SubmitPaymentAsync(order, req.Sender, req.TrxId, ct);
        return Ok(await OrderViews.PublicAsync(order, settings, full: true));
    }

    private Task<Order?> LoadAsync(System.Linq.Expressions.Expression<Func<Order, bool>> predicate, CancellationToken ct) =>
        db.Orders.AsNoTracking().Include(o => o.Items).Include(o => o.Events).AsSplitQuery().FirstOrDefaultAsync(predicate, ct);
}

public static class OrderViews
{
    /// <summary>Customer-facing order view. <paramref name="full"/> = false masks contact details (tracking by phone).</summary>
    public static async Task<object> PublicAsync(Order o, SettingsService settings, bool full)
    {
        var payments = await settings.GetAsync<PaymentSettings>();
        var method = payments.Methods.FirstOrDefault(m => m.Key == o.PaymentMethod);
        var open = method is { Type: "manual" } && !OrderStatus.IsReleased(o.Status);
        var awaitingPayment = open && o.PaymentStatus == PaymentStatus.Unpaid;
        return new
        {
            o.OrderNumber, o.Status, o.PaymentStatus, o.PaymentMethod, o.PaymentMethodTitle, o.PaymentTrxId, o.CreatedAt,
            paymentSender = full ? o.PaymentSender : null,
            // The private view is only reached with the key (or as the signed-in owner), so it may carry it for follow-up actions.
            accessKey = full ? o.AccessKey : null,
            customerName = full ? o.CustomerName : Mask(o.CustomerName, 2),
            customerPhone = full ? o.CustomerPhone : Mask(o.CustomerPhone, 3, keepEnd: 3),
            customerEmail = full ? o.CustomerEmail : null,
            shippingAddress = full ? o.ShippingAddress : Mask(o.ShippingAddress, 6),
            o.ShippingArea, o.ShippingCity, o.ShippingZoneName,
            notes = full ? o.Notes : null,
            o.Subtotal, o.Discount, o.ShippingFee, o.PaymentFee, o.Total, o.CouponCode,
            o.CourierName, o.TrackingNumber, o.TrackingUrl,
            items = o.Items.Select(i => new { i.ProductName, i.ProductSlug, i.ColorName, i.SizeName, i.ImageUrl, i.UnitPrice, i.Quantity, i.LineTotal }),
            events = o.Events.Where(e => e.IsPublic).OrderBy(e => e.CreatedAt).Select(e => new { e.Status, e.Message, e.CreatedAt }),
            payment = method is { Type: "manual" }
                ? new
                {
                    method.Key, method.Title, method.AccountNumber, method.AccountType, method.Instructions, method.LogoUrl, method.QrImageUrl,
                    ussdCode = string.IsNullOrWhiteSpace(method.UssdCode) ? PaymentSettings.DefaultUssd(method.Key) : method.UssdCode,
                    awaitingPayment,
                    // Only the private (access-key) view may submit or correct payment details.
                    canSubmit = full && open && o.PaymentStatus is PaymentStatus.Unpaid or PaymentStatus.Pending,
                }
                : null,
            online = method is { Type: "gateway" }
                ? new
                {
                    method.Key, method.Title, method.Provider,
                    canPay = full && !OrderStatus.IsReleased(o.Status) && o.PaymentStatus == PaymentStatus.Unpaid && PaymentGateways.IsConfigured(method),
                }
                : null,
            canCancel = o.Status == OrderStatus.Pending,
        };
    }

    private static string Mask(string? value, int keepStart, int keepEnd = 0)
    {
        if (string.IsNullOrEmpty(value)) return "";
        if (value.Length <= keepStart + keepEnd) return value;
        return value[..keepStart] + new string('•', Math.Min(8, value.Length - keepStart - keepEnd)) + (keepEnd > 0 ? value[^keepEnd..] : "");
    }
}
