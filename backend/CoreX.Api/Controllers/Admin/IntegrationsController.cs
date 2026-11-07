using System.ComponentModel.DataAnnotations;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers.Admin;

/// <summary>SMS, courier and online-payment tools used from the admin panel.</summary>
[ApiController]
[Authorize(Policy = Policies.Staff)]
[Route("api/admin")]
public class IntegrationsController(
    AppDbContext db, SettingsService settings, SmsNotifier sms, CourierService courier, PaymentGateways gateways, ActivityLogger activity) : ControllerBase
{
    // ───────────── SMS ─────────────

    public sealed class TestSmsRequest
    {
        [Required, MaxLength(30)] public string To { get; set; } = "";
    }

    [HttpPost("settings/sms/test")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> TestSms(TestSmsRequest req, CancellationToken ct)
    {
        if (SmsText.ToGateway(req.To) is null) throw new AppException("Enter a valid mobile number, e.g. 01712345678.");
        var result = await sms.SendTestAsync(req.To, ct);
        return result.Status == "sent"
            ? Ok(new { ok = true, message = $"Test SMS sent to {req.To}. It usually arrives within a minute." })
            : BadRequest(new { error = result.Error ?? "SMS isn't set up yet." });
    }

    [HttpGet("logs/sms")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> SmsLogs([FromQuery] string? status, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var query = db.SmsLogs.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(status) && status != "all") query = query.Where(l => l.Status == status);
        var since = DateTime.UtcNow.AddDays(-30);
        var month = await db.SmsLogs.Where(l => l.Status == "sent" && l.CreatedAt >= since).SumAsync(l => (int?)l.Segments, ct) ?? 0;
        var result = await query.OrderByDescending(l => l.CreatedAt).ThenByDescending(l => l.Id).ToPagedAsync(page, 30, ct);
        return Ok(new { result.Items, result.Total, result.Page, result.PageSize, result.TotalPages, smsLast30Days = month });
    }

    // ───────────── courier ─────────────

    /// <summary>Which couriers are connected — staff need this for the booking buttons, without seeing any keys.</summary>
    [HttpGet("courier")]
    public async Task<IActionResult> CourierInfo(CancellationToken ct)
    {
        var s = await settings.GetAsync<CourierSettings>(ct);
        return Ok(new
        {
            providers = CourierService.Providers.Select(p => new { key = p, title = CourierService.Title(p), ready = CourierService.IsConfigured(s, p) }),
            s.DefaultProvider, s.MarkShippedOnBooking, s.AutoSync,
            pathaoWeight = s.Pathao.ItemWeight,
        });
    }

    public sealed class ProviderRequest
    {
        [Required] public string Provider { get; set; } = "";
    }

    [HttpPost("courier/test")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> TestCourier(ProviderRequest req, CancellationToken ct) =>
        Ok(new { ok = true, message = await courier.TestAsync(req.Provider, ct) });

    [HttpGet("courier/pathao/stores")]
    public async Task<IActionResult> PathaoStores(CancellationToken ct) => Ok(await courier.PathaoStoresAsync(ct));

    [HttpGet("courier/pathao/cities")]
    public async Task<IActionResult> PathaoCities(CancellationToken ct) => Ok(await courier.PathaoCitiesAsync(ct));

    [HttpGet("courier/pathao/zones")]
    public async Task<IActionResult> PathaoZones([FromQuery] int cityId, CancellationToken ct) => Ok(await courier.PathaoZonesAsync(cityId, ct));

    [HttpGet("courier/pathao/areas")]
    public async Task<IActionResult> PathaoAreas([FromQuery] int zoneId, CancellationToken ct) => Ok(await courier.PathaoAreasAsync(zoneId, ct));

    public sealed class BookRequest
    {
        [Required] public string Provider { get; set; } = "";
        public int? CityId { get; set; }
        public int? ZoneId { get; set; }
        public int? AreaId { get; set; }
        [Range(0, 50)] public decimal? Weight { get; set; }
        [MaxLength(500)] public string? Note { get; set; }
        public bool? MarkShipped { get; set; }
        /// <summary>The admin confirmed a second parcel after the courier said this invoice number is taken.</summary>
        public bool NewInvoice { get; set; }
    }

    [HttpPost("orders/{id:int}/courier")]
    public async Task<IActionResult> Book(int id, BookRequest req, CancellationToken ct)
    {
        var order = await LoadAsync(id, ct);
        var booking = await courier.BookAsync(order, req.Provider,
            new PathaoDestination { CityId = req.CityId, ZoneId = req.ZoneId, AreaId = req.AreaId, Weight = req.Weight },
            req.Note, req.MarkShipped, User.DisplayName(), ct, newInvoice: req.NewInvoice);
        await activity.LogAsync("order.courier", "order", id, $"{order.OrderNumber} → {CourierService.Title(req.Provider)} {booking.ConsignmentId}");
        return Ok(new { booking.ConsignmentId, booking.TrackingCode, booking.TrackingUrl, order.Status });
    }

    public sealed class BulkBookRequest
    {
        [MinLength(1), MaxLength(100)] public List<int> Ids { get; set; } = [];
        [Required] public string Provider { get; set; } = "";
        public bool? MarkShipped { get; set; }
    }

    /// <summary>Books many parcels at once — e.g. the morning's confirmed orders. Each order succeeds or fails on its own.</summary>
    [HttpPost("orders/courier/bulk")]
    public async Task<IActionResult> BulkBook(BulkBookRequest req, CancellationToken ct)
    {
        var booked = new List<object>();
        var failed = new List<object>();
        foreach (var id in req.Ids.Distinct())
        {
            var order = await db.Orders.Include(o => o.Items).Include(o => o.Events).AsSplitQuery().FirstOrDefaultAsync(o => o.Id == id, ct);
            if (order is null) continue;
            try
            {
                var booking = await courier.BookAsync(order, req.Provider, null, null, req.MarkShipped, User.DisplayName(), ct);
                booked.Add(new { order.Id, order.OrderNumber, booking.TrackingCode });
                await activity.LogAsync("order.courier", "order", id, $"{order.OrderNumber} → {CourierService.Title(req.Provider)} {booking.ConsignmentId} (bulk)");
            }
            catch (AppException ex)
            {
                failed.Add(new { order.Id, order.OrderNumber, error = ex.Message });
                // A missing key or unreachable courier fails every order the same way; stop early.
                if (ex.Message.Contains("isn't connected") || ex.StatusCode == 502) break;
            }
        }
        return Ok(new { booked, failed });
    }

    [HttpPost("orders/{id:int}/courier/refresh")]
    public async Task<IActionResult> RefreshCourier(int id, CancellationToken ct)
    {
        var order = await LoadAsync(id, ct);
        var raw = await courier.SyncAsync(order, User.DisplayName(), ct);
        return Ok(new { status = raw, label = CourierService.MapStatus(order.CourierProvider!, raw).Label, orderStatus = order.Status });
    }

    // ───────────── online payments ─────────────

    public sealed class GatewayTestRequest
    {
        [Required] public string Key { get; set; } = "";
    }

    [HttpPost("settings/payments/test")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> TestGateway(GatewayTestRequest req, CancellationToken ct)
    {
        var method = (await settings.GetAsync<PaymentSettings>(ct)).Methods.FirstOrDefault(m => m.Key == req.Key && m.Type == "gateway")
                     ?? throw new AppException("Save this payment method first, then test it.");
        return Ok(new { ok = true, message = await gateways.TestAsync(method, ct) });
    }

    /// <summary>Asks the gateway whether an unpaid online order was actually paid (e.g. the customer closed the tab).</summary>
    [HttpPost("orders/{id:int}/payment/check")]
    public async Task<IActionResult> CheckPayment(int id, CancellationToken ct)
    {
        var order = await db.Orders.FirstOrDefaultAsync(o => o.Id == id, ct) ?? throw new AppException("Order not found.", 404);
        if (string.IsNullOrEmpty(order.GatewaySessionId)) throw new AppException("The customer hasn't started an online payment for this order yet.");
        var paid = await gateways.ReconcileAsync(order, ct);
        return Ok(new
        {
            paid, order.PaymentStatus,
            message = paid ? "Payment found and recorded." : "No completed payment found at the gateway yet.",
        });
    }

    private async Task<Order> LoadAsync(int id, CancellationToken ct) =>
        await db.Orders.Include(o => o.Items).Include(o => o.Events).AsSplitQuery().FirstOrDefaultAsync(o => o.Id == id, ct)
        ?? throw new AppException("Order not found.", 404);
}
