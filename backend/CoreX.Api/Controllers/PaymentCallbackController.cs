using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers;

/// <summary>
/// Where payment gateways send the customer (and their servers) after a payment. These are plain form posts and
/// redirects from outside sites, so they are exempt from the client-header check; nothing here is trusted until
/// the gateway confirms it server-to-server.
/// </summary>
[ApiController]
[Route("api/pay")]
public class PaymentCallbackController(PaymentGateways gateways, AppDbContext db, ILogger<PaymentCallbackController> log) : ControllerBase
{
    [HttpPost("sslcommerz/{result}")]
    public async Task<IActionResult> SslCommerzReturn(string result, CancellationToken ct)
    {
        var form = await Request.ReadFormAsync(ct);
        var tranId = form["tran_id"].ToString();
        if (result == "ipn")
        {
            await TryAsync(() => gateways.CompleteSslCommerzAsync(tranId, form["val_id"].ToString(), ct), tranId);
            return Ok(new { ok = true });
        }

        Order? order;
        if (result == "success")
            order = await TryAsync(() => gateways.CompleteSslCommerzAsync(tranId, form["val_id"].ToString(), ct), tranId);
        else
        {
            order = await db.Orders.FirstOrDefaultAsync(o => o.GatewaySessionId == tranId, ct);
            if (order is not null && order.PaymentStatus == PaymentStatus.Unpaid)
                await gateways.NoteAsync(order, result == "cancel" ? "Card/online payment was cancelled by the customer." : $"Online payment failed{(form["error"].ToString() is { Length: > 0 } e ? $": {e}" : "")}.", ct);
        }
        order ??= await db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.GatewaySessionId == tranId, ct);
        return BackToOrder(order, result == "cancel" ? "cancelled" : "failed");
    }

    [HttpGet("bkash/callback")]
    public async Task<IActionResult> BkashCallback([FromQuery] string? paymentID, [FromQuery] string? status, CancellationToken ct)
    {
        (Order? Order, string Result) outcome = (null, "failed");
        try
        {
            outcome = await gateways.CompleteBkashAsync(paymentID, status, ct);
        }
        catch (AppException ex)
        {
            log.LogWarning(ex, "bKash callback for {PaymentId} failed", paymentID);
        }
        var order = outcome.Order ?? await db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.GatewaySessionId == paymentID, ct);
        return BackToOrder(order, outcome.Result);
    }

    /// <summary>Sends the customer to their order page; a paid (or under-review) order always shows success.</summary>
    private IActionResult BackToOrder(Order? order, string fallback)
    {
        if (order is null) return Redirect("/track-order?payment=unknown");
        var result = order.PaymentStatus is PaymentStatus.Paid or PaymentStatus.Pending ? "success" : fallback;
        return Redirect($"/order/{Uri.EscapeDataString(order.OrderNumber)}?key={Uri.EscapeDataString(order.AccessKey)}&payment={result}");
    }

    private async Task<Order?> TryAsync(Func<Task<Order?>> action, string tranId)
    {
        try { return await action(); }
        catch (AppException ex)
        {
            log.LogWarning(ex, "SSLCommerz callback for {TranId} failed", tranId);
            return null;
        }
    }
}
