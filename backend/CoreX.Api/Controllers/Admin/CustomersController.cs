using System.ComponentModel.DataAnnotations;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Controllers.Admin;

[ApiController]
[Authorize(Policy = Policies.Manager)]
[Route("api/admin/customers")]
public class CustomersController(AppDbContext db, ActivityLogger activity) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? q, [FromQuery] string? sort, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var query = db.Users.AsNoTracking().Where(u => u.Role == Roles.Customer);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(u => u.Name.Contains(term) || u.Email.Contains(term) || (u.Phone != null && u.Phone.Contains(term)));
        }
        var projected = query.Select(u => new
        {
            u.Id, u.Name, u.Email, u.Phone, u.IsActive, u.CreatedAt, u.LastLoginAt,
            orders = u.Orders.Count(o => o.Status != OrderStatus.Cancelled),
            spent = u.Orders.Where(o => o.Status != OrderStatus.Cancelled && o.Status != OrderStatus.Returned).Sum(o => (decimal?)o.Total) ?? 0,
            lastOrderAt = u.Orders.Max(o => (DateTime?)o.CreatedAt),
        });
        projected = sort switch
        {
            "spent" => projected.OrderByDescending(u => u.spent),
            "orders" => projected.OrderByDescending(u => u.orders),
            "name" => projected.OrderBy(u => u.Name),
            _ => projected.OrderByDescending(u => u.CreatedAt),
        };
        return Ok(await projected.ToPagedAsync(page, 20, ct));
    }

    /// <summary>Guest buyers grouped by phone number — most orders in Bangladesh are placed without an account.</summary>
    [HttpGet("guests")]
    public async Task<IActionResult> Guests([FromQuery] string? q, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        var query = db.Orders.AsNoTracking().Where(o => o.UserId == null);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(o => o.CustomerName.Contains(term) || o.CustomerPhone.Contains(term) || (o.CustomerEmail != null && o.CustomerEmail.Contains(term)));
        }
        var grouped = query.GroupBy(o => o.CustomerPhone).Select(g => new
        {
            phone = g.Key,
            name = g.OrderByDescending(o => o.CreatedAt).Select(o => o.CustomerName).FirstOrDefault(),
            email = g.Where(o => o.CustomerEmail != null).OrderByDescending(o => o.CreatedAt).Select(o => o.CustomerEmail).FirstOrDefault(),
            city = g.OrderByDescending(o => o.CreatedAt).Select(o => o.ShippingCity).FirstOrDefault(),
            orders = g.Count(),
            cancelled = g.Count(o => o.Status == OrderStatus.Cancelled || o.Status == OrderStatus.Returned),
            spent = g.Where(o => o.Status != OrderStatus.Cancelled && o.Status != OrderStatus.Returned).Sum(o => o.Total),
            lastOrderAt = g.Max(o => o.CreatedAt),
        }).OrderByDescending(x => x.lastOrderAt);
        return Ok(await grouped.ToPagedAsync(page, 20, ct));
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Get(int id, CancellationToken ct)
    {
        var u = await db.Users.AsNoTracking().Where(x => x.Id == id && x.Role == Roles.Customer)
            .Select(x => new
            {
                x.Id, x.Name, x.Email, x.Phone, x.IsActive, x.CreatedAt, x.LastLoginAt,
                addresses = x.Addresses.Select(a => new { a.Id, a.Label, a.Name, a.Phone, a.Line, a.Area, a.City, a.IsDefault }).ToList(),
                orders = x.Orders.OrderByDescending(o => o.CreatedAt).Take(30)
                    .Select(o => new { o.Id, o.OrderNumber, o.Status, o.PaymentStatus, o.Total, o.CreatedAt }).ToList(),
                spent = x.Orders.Where(o => o.Status != OrderStatus.Cancelled && o.Status != OrderStatus.Returned).Sum(o => (decimal?)o.Total) ?? 0,
                wishlist = x.Wishlist.Count,
            })
            .FirstOrDefaultAsync(ct);
        return u is null ? NotFound(new { error = "Customer not found." }) : Ok(u);
    }

    public sealed class CustomerInput
    {
        [Required, MaxLength(120)] public string Name { get; set; } = "";
        [MaxLength(30)] public string? Phone { get; set; }
        public bool IsActive { get; set; } = true;
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, CustomerInput input, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id && u.Role == Roles.Customer, ct) ?? throw new AppException("Customer not found.", 404);
        user.Name = input.Name.Trim();
        user.Phone = string.IsNullOrWhiteSpace(input.Phone) ? null : input.Phone.Trim();
        if (user.IsActive != input.IsActive)
        {
            user.IsActive = input.IsActive;
            user.SecurityStamp = Guid.NewGuid().ToString("N"); // sign them out everywhere when blocked
        }
        user.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await activity.LogAsync(input.IsActive ? "customer.updated" : "customer.blocked", "user", id, user.Email);
        return Ok(new { ok = true });
    }
}
