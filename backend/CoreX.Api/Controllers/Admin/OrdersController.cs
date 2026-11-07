using System.ComponentModel.DataAnnotations;
using System.Text;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers.Admin;

[ApiController]
[Authorize(Policy = Policies.Staff)]
[Route("api/admin/orders")]
public class OrdersController(AppDbContext db, OrderService orders, Notifier notifier, SmsNotifier sms, SettingsService settings, ActivityLogger activity, ILogger<OrdersController> log) : ControllerBase
{
    public sealed class OrderQuery
    {
        public string? Q { get; set; }
        public string? Status { get; set; }
        public string? PaymentStatus { get; set; }
        public string? PaymentMethod { get; set; }
        public DateTime? From { get; set; }
        public DateTime? To { get; set; }
        public int Page { get; set; } = 1;
        public int PageSize { get; set; } = 20;
    }

    private IQueryable<Order> Filter(OrderQuery f)
    {
        var query = db.Orders.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(f.Q))
        {
            var term = f.Q.Trim().TrimStart('#');
            query = query.Where(o => o.OrderNumber.Contains(term) || o.CustomerPhone.Contains(term) || o.CustomerName.Contains(term) ||
                                     (o.CustomerEmail != null && o.CustomerEmail.Contains(term)) || (o.TrackingNumber != null && o.TrackingNumber.Contains(term)) ||
                                     (o.PaymentTrxId != null && o.PaymentTrxId.Contains(term)) || (o.PaymentSender != null && o.PaymentSender.Contains(term)));
        }
        if (!string.IsNullOrWhiteSpace(f.Status) && f.Status != "all") query = query.Where(o => o.Status == f.Status);
        if (!string.IsNullOrWhiteSpace(f.PaymentStatus) && f.PaymentStatus != "all") query = query.Where(o => o.PaymentStatus == f.PaymentStatus);
        if (!string.IsNullOrWhiteSpace(f.PaymentMethod) && f.PaymentMethod != "all") query = query.Where(o => o.PaymentMethod == f.PaymentMethod);
        if (f.From is DateTime from) query = query.Where(o => o.CreatedAt >= from.ToUniversalTime());
        if (f.To is DateTime to) query = query.Where(o => o.CreatedAt <= to.ToUniversalTime());
        return query;
    }

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] OrderQuery f, CancellationToken ct)
    {
        var result = await Filter(f).OrderByDescending(o => o.CreatedAt)
            .Select(o => new
            {
                o.Id, o.OrderNumber, o.CreatedAt, o.CustomerName, o.CustomerPhone, o.Total, o.Status, o.PaymentStatus, o.PaymentMethod,
                o.PaymentMethodTitle, o.PaymentTrxId, o.Source, o.ShippingZoneName, o.ShippingCity, o.CourierName, o.TrackingNumber,
                o.CourierProvider, o.CourierStatus,
                itemCount = o.Items.Sum(i => i.Quantity),
                firstItem = o.Items.Select(i => i.ProductName).FirstOrDefault(),
                image = o.Items.Select(i => i.ImageUrl).FirstOrDefault(),
            })
            .ToPagedAsync(f.Page, f.PageSize, ct);
        var counts = await db.Orders.GroupBy(o => o.Status).Select(g => new { status = g.Key, count = g.Count() }).ToListAsync(ct);
        return Ok(new { result.Items, result.Total, result.Page, result.PageSize, result.TotalPages, counts });
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Get(int id, CancellationToken ct)
    {
        var o = await db.Orders.AsNoTracking().Include(x => x.Items).Include(x => x.Events).Include(x => x.User).AsSplitQuery()
            .FirstOrDefaultAsync(x => x.Id == id, ct);
        if (o is null) return NotFound(new { error = "Order not found." });
        var history = await db.Orders.AsNoTracking()
            .Where(x => x.Id != id && (x.CustomerPhone == o.CustomerPhone || (o.UserId != null && x.UserId == o.UserId)))
            .OrderByDescending(x => x.CreatedAt).Take(10)
            .Select(x => new { x.Id, x.OrderNumber, x.Status, x.Total, x.CreatedAt }).ToListAsync(ct);
        var cancelledBefore = await db.Orders.CountAsync(x => x.Id != id && x.CustomerPhone == o.CustomerPhone && (x.Status == OrderStatus.Cancelled || x.Status == OrderStatus.Returned), ct);
        var sameTrx = string.IsNullOrEmpty(o.PaymentTrxId) ? [] : await db.Orders.AsNoTracking()
            .Where(x => x.Id != id && x.PaymentTrxId == o.PaymentTrxId)
            .Select(x => new { x.Id, x.OrderNumber, x.Status, x.CustomerName }).ToListAsync(ct);
        var method = (await settings.GetAsync<PaymentSettings>(ct)).Methods.FirstOrDefault(m => m.Key == o.PaymentMethod);
        return Ok(new
        {
            paymentType = method?.Type ?? (o.PaymentMethod == "cod" ? "cod" : "manual"),
            paymentProvider = method?.Provider,
            onlineStarted = !string.IsNullOrEmpty(o.GatewaySessionId),
            o.CourierProvider, o.ConsignmentId, o.CourierStatus, o.CourierCheckedAt,
            courierStatusLabel = o.CourierProvider is null ? null : CourierService.MapStatus(o.CourierProvider, o.CourierStatus).Label,
            cashToCollect = CourierService.CashToCollect(o),
            o.Id, o.OrderNumber, o.AccessKey, o.Status, o.PaymentStatus, o.PaymentMethod, o.PaymentMethodTitle, o.PaymentTrxId, o.PaymentSender,
            o.PaidAmount, o.CustomerName, o.CustomerPhone, o.CustomerEmail, o.ShippingAddress, o.ShippingArea, o.ShippingCity,
            o.ShippingZoneId, o.ShippingZoneName, o.Notes, o.Subtotal, o.Discount, o.ShippingFee, o.PaymentFee, o.Total, o.CouponCode,
            duplicateTrx = sameTrx,
            o.CourierName, o.TrackingNumber, o.TrackingUrl, o.AdminNote, o.Source, o.Ip, o.UserAgent, o.StockRestored,
            o.CreatedAt, o.UpdatedAt, o.ConfirmedAt, o.ShippedAt, o.DeliveredAt, o.CancelledAt,
            user = o.User is null ? null : new { o.User.Id, o.User.Name, o.User.Email },
            items = o.Items.Select(i => new { i.Id, i.ProductId, i.VariantId, i.ProductName, i.ProductSlug, i.Sku, i.ColorName, i.SizeName, i.ImageUrl, i.UnitPrice, i.CostPrice, i.Quantity, i.LineTotal }),
            events = o.Events.OrderByDescending(e => e.CreatedAt).Select(e => new { e.Id, e.Status, e.Message, e.Actor, e.IsPublic, e.CreatedAt }),
            profit = o.Items.Sum(i => i.LineTotal - i.CostPrice * i.Quantity) - o.Discount,
            customerHistory = new { orders = history, cancelledOrReturned = cancelledBefore },
        });
    }

    private async Task<Order> LoadTracked(int id, CancellationToken ct) =>
        await db.Orders.Include(o => o.Items).Include(o => o.Events).AsSplitQuery().FirstOrDefaultAsync(o => o.Id == id, ct)
        ?? throw new AppException("Order not found.", 404);

    public sealed class StatusInput
    {
        [Required] public string Status { get; set; } = "";
        [MaxLength(500)] public string? Note { get; set; }
        public bool Notify { get; set; } = true;
    }

    [HttpPut("{id:int}/status")]
    public async Task<IActionResult> UpdateStatus(int id, StatusInput input, CancellationToken ct)
    {
        var order = await LoadTracked(id, ct);
        var previous = order.Status;
        await orders.UpdateStatusAsync(order, input.Status, input.Note, input.Notify, User.DisplayName(), ct);
        await activity.LogAsync("order.status", "order", id, $"{order.OrderNumber}: {previous} → {input.Status}");
        return Ok(new { order.Status });
    }

    public sealed class PaymentInput
    {
        [Required] public string PaymentStatus { get; set; } = "";
        [Range(0, 100000000)] public decimal? PaidAmount { get; set; }
        [MaxLength(80)] public string? TrxId { get; set; }
        [MaxLength(30)] public string? Sender { get; set; }
        [MaxLength(500)] public string? Note { get; set; }
        /// <summary>Show the note on the customer's order page (e.g. why a payment couldn't be verified).</summary>
        public bool Public { get; set; }
    }

    [HttpPut("{id:int}/payment")]
    public async Task<IActionResult> UpdatePayment(int id, PaymentInput input, CancellationToken ct)
    {
        if (!Data.PaymentStatus.All.Contains(input.PaymentStatus)) throw new AppException("Unknown payment status.");
        var order = await LoadTracked(id, ct);
        var previous = order.PaymentStatus;
        order.PaymentStatus = input.PaymentStatus;
        order.PaidAmount = input.PaidAmount ?? (input.PaymentStatus == Data.PaymentStatus.Paid ? order.Total : input.PaymentStatus is Data.PaymentStatus.Refunded or Data.PaymentStatus.Unpaid ? 0 : order.PaidAmount);
        if (input.TrxId is not null) order.PaymentTrxId = OrderService.NormalizeTrx(input.TrxId);
        if (input.Sender is not null) order.PaymentSender = string.IsNullOrWhiteSpace(input.Sender) ? null : input.Sender.Trim();
        order.UpdatedAt = DateTime.UtcNow;
        var note = string.IsNullOrWhiteSpace(input.Note) ? "" : $" — {input.Note.Trim()}";
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var message = (previous, input.PaymentStatus) switch
        {
            (Data.PaymentStatus.Pending, Data.PaymentStatus.Paid) => $"{order.PaymentMethodTitle ?? "Payment"} verified — {Notifier.Money(order.PaidAmount, commerce)} received{note}.",
            (Data.PaymentStatus.Pending, Data.PaymentStatus.Unpaid) => $"We couldn't verify the {order.PaymentMethodTitle ?? "payment"} Transaction ID{note}.",
            _ => $"Payment marked as {input.PaymentStatus}{(order.PaidAmount > 0 ? $" ({order.PaidAmount:0.##})" : "")}{note}.",
        };
        order.Events.Add(new OrderEvent
        {
            Message = message, Actor = User.DisplayName(),
            IsPublic = input.Public || input.PaymentStatus == Data.PaymentStatus.Paid,
        });
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("order.payment", "order", id, $"{order.OrderNumber}: {previous} → {input.PaymentStatus}");
        if (previous == Data.PaymentStatus.Pending && input.PaymentStatus is Data.PaymentStatus.Paid or Data.PaymentStatus.Unpaid)
        {
            try { await sms.PaymentAsync(order, received: input.PaymentStatus == Data.PaymentStatus.Paid, ct); }
            catch (Exception ex) { log.LogWarning(ex, "Payment SMS failed for {Order}", order.OrderNumber); }
        }
        return Ok(new { order.PaymentStatus, order.PaidAmount });
    }

    /// <summary>Wallet payments (bKash, Nagad…) for the verification queue.</summary>
    [HttpGet("payments")]
    public async Task<IActionResult> Payments([FromQuery] string state = "pending", [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var payments = await settings.GetAsync<PaymentSettings>(ct);
        var walletKeys = payments.Methods.Where(m => m.Type == "manual").Select(m => m.Key).ToList();
        var wallet = db.Orders.AsNoTracking().Where(o => walletKeys.Contains(o.PaymentMethod) || o.PaymentTrxId != null);
        var open = wallet.Where(o => o.Status != OrderStatus.Cancelled && o.Status != OrderStatus.Returned);
        var query = state switch
        {
            "unpaid" => open.Where(o => o.PaymentStatus == Data.PaymentStatus.Unpaid),
            "paid" => wallet.Where(o => o.PaymentStatus == Data.PaymentStatus.Paid),
            "all" => wallet,
            _ => wallet.Where(o => o.PaymentStatus == Data.PaymentStatus.Pending),
        };
        var result = await query.OrderByDescending(o => o.CreatedAt)
            .Select(o => new
            {
                o.Id, o.OrderNumber, o.CreatedAt, o.CustomerName, o.CustomerPhone, o.Total, o.PaymentFee, o.PaidAmount,
                o.PaymentMethod, o.PaymentMethodTitle, o.PaymentTrxId, o.PaymentSender, o.PaymentStatus, o.Status,
            })
            .ToPagedAsync(page, 30, ct);
        var trxs = result.Items.Where(i => i.PaymentTrxId != null).Select(i => i.PaymentTrxId!).Distinct().ToList();
        var duplicates = trxs.Count == 0 ? [] : await db.Orders.AsNoTracking()
            .Where(o => o.PaymentTrxId != null && trxs.Contains(o.PaymentTrxId))
            .GroupBy(o => o.PaymentTrxId!).Where(g => g.Count() > 1).Select(g => g.Key).ToListAsync(ct);
        var counts = new
        {
            pending = await wallet.CountAsync(o => o.PaymentStatus == Data.PaymentStatus.Pending, ct),
            unpaid = await open.CountAsync(o => o.PaymentStatus == Data.PaymentStatus.Unpaid, ct),
            paid = await wallet.CountAsync(o => o.PaymentStatus == Data.PaymentStatus.Paid, ct),
        };
        return Ok(new { result.Items, result.Total, result.Page, result.PageSize, result.TotalPages, duplicates, counts });
    }

    public sealed class BulkStatusInput
    {
        [MinLength(1), MaxLength(200)] public List<int> Ids { get; set; } = [];
        [Required] public string Status { get; set; } = "";
        public bool Notify { get; set; } = true;
    }

    /// <summary>Moves several orders to one status — e.g. confirm the morning's orders or mark a courier batch shipped.</summary>
    [HttpPost("bulk-status")]
    public async Task<IActionResult> BulkStatus(BulkStatusInput input, CancellationToken ct)
    {
        if (!OrderStatus.All.Contains(input.Status)) throw new AppException("Unknown order status.");
        var updated = 0;
        var skipped = new List<string>();
        foreach (var id in input.Ids.Distinct())
        {
            var order = await db.Orders.Include(o => o.Items).Include(o => o.Events).AsSplitQuery().FirstOrDefaultAsync(o => o.Id == id, ct);
            if (order is null) continue;
            if (order.Status == input.Status) { skipped.Add(order.OrderNumber); continue; }
            var previous = order.Status;
            await orders.UpdateStatusAsync(order, input.Status, null, input.Notify, User.DisplayName(), ct);
            await activity.LogAsync("order.status", "order", id, $"{order.OrderNumber}: {previous} → {input.Status} (bulk)");
            updated++;
        }
        return Ok(new { updated, skipped });
    }

    public sealed class ShippingInput
    {
        [MaxLength(80)] public string? CourierName { get; set; }
        [MaxLength(80)] public string? TrackingNumber { get; set; }
        [MaxLength(500)] public string? TrackingUrl { get; set; }
    }

    [HttpPut("{id:int}/shipping")]
    public async Task<IActionResult> UpdateShipping(int id, ShippingInput input, CancellationToken ct)
    {
        var order = await LoadTracked(id, ct);
        order.CourierName = input.CourierName?.Trim();
        order.TrackingNumber = input.TrackingNumber?.Trim();
        order.TrackingUrl = input.TrackingUrl?.Trim();
        order.UpdatedAt = DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(order.TrackingNumber))
            order.Events.Add(new OrderEvent { Message = $"Courier: {order.CourierName ?? "—"}, tracking number {order.TrackingNumber}.", Actor = User.DisplayName() });
        await db.SaveChangesAsync(ct);
        return Ok(new { ok = true });
    }

    public sealed class DetailsInput
    {
        [Required, MaxLength(120)] public string CustomerName { get; set; } = "";
        [Required, MaxLength(30)] public string CustomerPhone { get; set; } = "";
        [EmailAddress, MaxLength(200)] public string? CustomerEmail { get; set; }
        [Required, MaxLength(500)] public string ShippingAddress { get; set; } = "";
        [MaxLength(120)] public string? ShippingArea { get; set; }
        [MaxLength(120)] public string? ShippingCity { get; set; }
        [MaxLength(1000)] public string? Notes { get; set; }
        [MaxLength(2000)] public string? AdminNote { get; set; }
    }

    [HttpPut("{id:int}/details")]
    public async Task<IActionResult> UpdateDetails(int id, DetailsInput input, CancellationToken ct)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var order = await LoadTracked(id, ct);
        order.CustomerName = input.CustomerName.Trim();
        order.CustomerPhone = (commerce.Country == "BD" ? Phone.NormalizeBd(input.CustomerPhone) : Phone.NormalizeAny(input.CustomerPhone))
                              ?? throw new AppException("Please enter a valid phone number.");
        order.CustomerEmail = string.IsNullOrWhiteSpace(input.CustomerEmail) ? null : input.CustomerEmail.Trim();
        order.ShippingAddress = input.ShippingAddress.Trim();
        order.ShippingArea = input.ShippingArea?.Trim();
        order.ShippingCity = input.ShippingCity?.Trim() ?? order.ShippingCity;
        order.Notes = input.Notes?.Trim();
        order.AdminNote = input.AdminNote?.Trim();
        order.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("order.edited", "order", id, order.OrderNumber);
        return Ok(new { ok = true });
    }

    public sealed class NoteInput
    {
        [Required, MaxLength(1000)] public string Message { get; set; } = "";
        public bool IsPublic { get; set; }
    }

    [HttpPost("{id:int}/notes")]
    public async Task<IActionResult> AddNote(int id, NoteInput input, CancellationToken ct)
    {
        var order = await db.Orders.FirstOrDefaultAsync(o => o.Id == id, ct) ?? throw new AppException("Order not found.", 404);
        db.OrderEvents.Add(new OrderEvent { OrderId = order.Id, Message = input.Message.Trim(), Actor = User.DisplayName(), IsPublic = input.IsPublic });
        await db.SaveChangesAsync(ct);
        return Ok(new { ok = true });
    }

    [HttpPost("{id:int}/resend")]
    public async Task<IActionResult> Resend(int id, CancellationToken ct)
    {
        var order = await db.Orders.AsNoTracking().Include(o => o.Items).FirstOrDefaultAsync(o => o.Id == id, ct) ?? throw new AppException("Order not found.", 404);
        var smsReady = await sms.IsReadyAsync(ct);
        if (string.IsNullOrWhiteSpace(order.CustomerEmail) && !smsReady) throw new AppException("This order has no customer email, and SMS isn't set up.");
        if (order.Status == OrderStatus.Pending)
        {
            await notifier.OrderPlacedAsync(order);
            await sms.OrderPlacedAsync(order, customer: true, ct);
        }
        else
        {
            await notifier.OrderStatusChangedAsync(order, null);
            await sms.OrderStatusChangedAsync(order, ct);
        }
        var channels = string.Join(" and ", new[] { string.IsNullOrWhiteSpace(order.CustomerEmail) ? null : "Email", smsReady ? "SMS" : null }.Where(c => c is not null));
        return Ok(new { ok = true, message = $"{channels} sent to the customer." });
    }

    /// <summary>Manual orders for phone / Facebook / walk-in sales. Uses the same pricing and stock logic as checkout.</summary>
    [HttpPost]
    public async Task<IActionResult> Create(CheckoutRequest req, CancellationToken ct)
    {
        var order = await orders.PlaceAsync(req, User, HttpContext, source: "manual", actor: User.DisplayName(), ct: ct);
        await activity.LogAsync("order.created", "order", order.Id, order.OrderNumber);
        return Ok(new { order.Id, order.OrderNumber });
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var order = await LoadTracked(id, ct);
        // Return stock first unless it was already returned via cancel/return.
        if (!order.StockRestored && !OrderStatus.IsReleased(order.Status))
            await orders.UpdateStatusAsync(order, OrderStatus.Cancelled, "Deleted by admin", notify: false, User.DisplayName(), ct);
        db.Orders.Remove(order);
        await db.SaveChangesAsync(ct);
        await activity.LogAsync("order.deleted", "order", id, order.OrderNumber);
        return Ok(new { ok = true });
    }

    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] OrderQuery f, CancellationToken ct)
    {
        var rows = await Filter(f).OrderByDescending(o => o.CreatedAt).Take(20000)
            .Select(o => new
            {
                o.OrderNumber, o.CreatedAt, o.Status, o.PaymentStatus, o.PaymentMethodTitle, o.PaymentTrxId, o.PaymentSender, o.CustomerName, o.CustomerPhone, o.CustomerEmail,
                o.ShippingAddress, o.ShippingArea, o.ShippingCity, o.ShippingZoneName, o.Subtotal, o.Discount, o.ShippingFee, o.PaymentFee, o.Total, o.CouponCode,
                o.CourierName, o.TrackingNumber, o.Source, o.Notes,
                Items = string.Join(" | ", o.Items.Select(i => i.ProductName + (i.SizeName != null ? " (" + i.SizeName + ")" : "") + " x" + i.Quantity)),
            })
            .ToListAsync(ct);
        var csv = CsvWriter.Build(
            ["Order", "Date (UTC)", "Status", "Payment status", "Payment method", "TrxID", "Paid from", "Customer", "Phone", "Email", "Address", "Area", "City", "Zone",
             "Subtotal", "Discount", "Delivery", "Payment charge", "Total", "Coupon", "Courier", "Tracking", "Source", "Notes", "Items"],
            rows.Select(r => new object?[] { r.OrderNumber, r.CreatedAt, r.Status, r.PaymentStatus, r.PaymentMethodTitle, r.PaymentTrxId, r.PaymentSender, r.CustomerName, r.CustomerPhone,
                r.CustomerEmail, r.ShippingAddress, r.ShippingArea, r.ShippingCity, r.ShippingZoneName, r.Subtotal, r.Discount, r.ShippingFee, r.PaymentFee, r.Total, r.CouponCode,
                r.CourierName, r.TrackingNumber, r.Source, r.Notes, r.Items }));
        return File(Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(csv)).ToArray(), "text/csv", $"orders-{DateTime.UtcNow:yyyyMMdd}.csv");
    }
}
