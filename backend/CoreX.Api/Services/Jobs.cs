using CoreX.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Services;

/// <summary>
/// Housekeeping that keeps the store honest without anyone watching:
/// releases stock held by abandoned online payments and follows booked parcels until they're delivered or returned.
/// </summary>
public sealed class StoreJobsWorker(IServiceScopeFactory scopes, ILogger<StoreJobsWorker> log) : BackgroundService
{
    private static readonly TimeSpan Tick = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan CourierEvery = TimeSpan.FromMinutes(60);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(20), stoppingToken); }
        catch (OperationCanceledException) { return; }

        var lastCourierRun = DateTime.MinValue;
        using var timer = new PeriodicTimer(Tick);
        do
        {
            await RunAsync("release unpaid online orders", ReleaseUnpaidAsync, stoppingToken);
            if (DateTime.UtcNow - lastCourierRun >= CourierEvery)
            {
                await RunAsync("courier status sync", SyncCouriersAsync, stoppingToken);
                lastCourierRun = DateTime.UtcNow;
            }
        }
        while (await WaitAsync(timer, stoppingToken));
    }

    private static async Task<bool> WaitAsync(PeriodicTimer timer, CancellationToken ct)
    {
        try { return await timer.WaitForNextTickAsync(ct); }
        catch (OperationCanceledException) { return false; }
    }

    private async Task RunAsync(string name, Func<IServiceProvider, CancellationToken, Task> job, CancellationToken ct)
    {
        try
        {
            using var scope = scopes.CreateScope();
            await job(scope.ServiceProvider, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Background job \"{Job}\" failed", name);
        }
    }

    /// <summary>Cancels online-payment orders that were never paid, after checking with the gateway one last time.</summary>
    public static async Task ReleaseUnpaidAsync(IServiceProvider sp, CancellationToken ct)
    {
        var settings = sp.GetRequiredService<SettingsService>();
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        if (commerce.UnpaidOnlineOrderMinutes <= 0) return;
        var payments = await settings.GetAsync<PaymentSettings>(ct);
        var gatewayKeys = payments.Methods.Where(m => m.Type == "gateway").Select(m => m.Key).ToList();
        if (gatewayKeys.Count == 0) return;

        var db = sp.GetRequiredService<AppDbContext>();
        var cutoff = DateTime.UtcNow.AddMinutes(-commerce.UnpaidOnlineOrderMinutes);
        var ids = await db.Orders.AsNoTracking()
            .Where(o => gatewayKeys.Contains(o.PaymentMethod) && o.PaymentStatus == PaymentStatus.Unpaid && o.Status == OrderStatus.Pending && o.CreatedAt < cutoff)
            .OrderBy(o => o.CreatedAt).Select(o => o.Id).Take(50).ToListAsync(ct);
        if (ids.Count == 0) return;

        var gateways = sp.GetRequiredService<PaymentGateways>();
        var orders = sp.GetRequiredService<OrderService>();
        var log = sp.GetRequiredService<ILogger<StoreJobsWorker>>();
        foreach (var id in ids)
        {
            var order = await db.Orders.Include(o => o.Items).Include(o => o.Events).AsSplitQuery().FirstAsync(o => o.Id == id, ct);
            try
            {
                if (await gateways.ReconcileAsync(order, ct)) continue;
            }
            catch (Exception ex)
            {
                // If the gateway can't be reached we keep the order for the next round rather than risk cancelling a paid one.
                log.LogWarning(ex, "Couldn't check payment for {Order}; will retry", order.OrderNumber);
                continue;
            }
            await orders.UpdateStatusAsync(order, OrderStatus.Cancelled,
                $"Online payment wasn't completed within {commerce.UnpaidOnlineOrderMinutes} minutes, so the items were released", notify: false, "system", ct);
        }
    }

    /// <summary>Follows parcels booked through a courier API and marks them delivered or returned.</summary>
    public static async Task SyncCouriersAsync(IServiceProvider sp, CancellationToken ct)
    {
        var settings = sp.GetRequiredService<SettingsService>();
        var courierSettings = await settings.GetAsync<CourierSettings>(ct);
        if (!courierSettings.AutoSync) return;

        var db = sp.GetRequiredService<AppDbContext>();
        var since = DateTime.UtcNow.AddDays(-45);
        var recheck = DateTime.UtcNow.AddMinutes(-50);
        var ids = await db.Orders.AsNoTracking()
            .Where(o => o.CourierProvider != null && o.ConsignmentId != null && o.CreatedAt > since &&
                        (o.Status == OrderStatus.Confirmed || o.Status == OrderStatus.Processing || o.Status == OrderStatus.Shipped) &&
                        (o.CourierCheckedAt == null || o.CourierCheckedAt < recheck))
            .OrderBy(o => o.CourierCheckedAt).Select(o => o.Id).Take(150).ToListAsync(ct);

        var courier = sp.GetRequiredService<CourierService>();
        var log = sp.GetRequiredService<ILogger<StoreJobsWorker>>();
        foreach (var id in ids)
        {
            var order = await db.Orders.Include(o => o.Items).Include(o => o.Events).AsSplitQuery().FirstAsync(o => o.Id == id, ct);
            if (!CourierService.IsConfigured(courierSettings, order.CourierProvider!)) continue;
            try
            {
                await courier.SyncAsync(order, "courier sync", ct);
            }
            catch (Exception ex)
            {
                log.LogWarning(ex, "Courier status check failed for {Order}", order.OrderNumber);
                await db.Orders.Where(o => o.Id == id).ExecuteUpdateAsync(s => s.SetProperty(o => o.CourierCheckedAt, DateTime.UtcNow), ct);
            }
            await Task.Delay(250, ct);
        }
    }
}
