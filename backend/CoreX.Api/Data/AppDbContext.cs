using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace CoreX.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<Address> Addresses => Set<Address>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductImage> ProductImages => Set<ProductImage>();
    public DbSet<ProductVariant> ProductVariants => Set<ProductVariant>();
    public DbSet<Color> Colors => Set<Color>();
    public DbSet<Size> Sizes => Set<Size>();
    public DbSet<SizeChart> SizeCharts => Set<SizeChart>();
    public DbSet<Review> Reviews => Set<Review>();
    public DbSet<WishlistItem> WishlistItems => Set<WishlistItem>();
    public DbSet<Coupon> Coupons => Set<Coupon>();
    public DbSet<ShippingZone> ShippingZones => Set<ShippingZone>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<OrderEvent> OrderEvents => Set<OrderEvent>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();
    public DbSet<Banner> Banners => Set<Banner>();
    public DbSet<Page> Pages => Set<Page>();
    public DbSet<MediaFile> MediaFiles => Set<MediaFile>();
    public DbSet<ContactMessage> ContactMessages => Set<ContactMessage>();
    public DbSet<Subscriber> Subscribers => Set<Subscriber>();
    public DbSet<EmailLog> EmailLogs => Set<EmailLog>();
    public DbSet<SmsLog> SmsLogs => Set<SmsLog>();
    public DbSet<ActivityLog> ActivityLogs => Set<ActivityLog>();
    public DbSet<Setting> Settings => Set<Setting>();

    public const string OrderNumberSequence = "OrderNumbers";

    protected override void ConfigureConventions(ModelConfigurationBuilder b)
    {
        b.Properties<decimal>().HavePrecision(18, 2);
        b.Properties<DateTime>().HaveConversion<UtcConverter>();
        b.Properties<DateTime?>().HaveConversion<NullableUtcConverter>();
    }

    protected override void OnModelCreating(ModelBuilder m)
    {
        m.HasSequence<int>(OrderNumberSequence).StartsAt(1001).IncrementsBy(1);

        m.Entity<User>(e =>
        {
            e.HasIndex(x => x.Email).IsUnique();
            e.HasIndex(x => x.Role);
            e.HasIndex(x => x.Phone);
        });

        m.Entity<PasswordResetToken>(e =>
        {
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        m.Entity<Address>(e =>
            e.HasOne(x => x.User).WithMany(u => u.Addresses).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade));

        m.Entity<Category>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            // SQL Server forbids cascading self references; children are re-parented in code.
            e.HasOne(x => x.Parent).WithMany(x => x.Children).HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.SizeChart).WithMany().HasForeignKey(x => x.SizeChartId).OnDelete(DeleteBehavior.NoAction);
        });

        m.Entity<Product>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.HasIndex(x => new { x.Status, x.CategoryId });
            e.HasIndex(x => x.FinalPrice);
            e.HasIndex(x => x.CreatedAt);
            e.Property(x => x.FinalPrice).HasComputedColumnSql("COALESCE([SalePrice],[Price])", stored: true);
            e.HasOne(x => x.Category).WithMany(c => c.Products).HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.SizeChart).WithMany().HasForeignKey(x => x.SizeChartId).OnDelete(DeleteBehavior.NoAction);
            e.Property(x => x.Specs).HasConversion(new JsonConverter<List<ProductSpec>>(), new JsonComparer<List<ProductSpec>>());
        });

        m.Entity<ProductImage>(e =>
        {
            e.HasOne(x => x.Product).WithMany(p => p.Images).HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Color).WithMany().HasForeignKey(x => x.ColorId).OnDelete(DeleteBehavior.SetNull);
        });

        m.Entity<ProductVariant>(e =>
        {
            e.HasOne(x => x.Product).WithMany(p => p.Variants).HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Color).WithMany().HasForeignKey(x => x.ColorId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Size).WithMany().HasForeignKey(x => x.SizeId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => x.Sku);
        });

        m.Entity<Color>(e => e.HasIndex(x => x.Name).IsUnique());
        m.Entity<Size>(e => e.HasIndex(x => x.Name).IsUnique());

        m.Entity<SizeChart>(e =>
        {
            e.Property(x => x.Columns).HasConversion(new JsonConverter<List<string>>(), new JsonComparer<List<string>>());
            e.Property(x => x.Rows).HasConversion(new JsonConverter<List<List<string>>>(), new JsonComparer<List<List<string>>>());
        });

        m.Entity<Review>(e =>
        {
            e.HasIndex(x => new { x.ProductId, x.Status });
            e.HasOne(x => x.Product).WithMany(p => p.Reviews).HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.SetNull);
        });

        m.Entity<WishlistItem>(e =>
        {
            e.HasKey(x => new { x.UserId, x.ProductId });
            e.HasOne(x => x.User).WithMany(u => u.Wishlist).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
        });

        m.Entity<Coupon>(e => e.HasIndex(x => x.Code).IsUnique());

        m.Entity<Order>(e =>
        {
            e.HasIndex(x => x.OrderNumber).IsUnique();
            e.HasIndex(x => x.AccessKey).IsUnique();
            e.HasIndex(x => x.Status);
            e.HasIndex(x => x.CreatedAt);
            e.HasIndex(x => x.CustomerPhone);
            e.HasIndex(x => x.GatewaySessionId);
            e.HasIndex(x => new { x.CourierProvider, x.Status });
            e.HasOne(x => x.User).WithMany(u => u.Orders).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.SetNull);
        });

        m.Entity<OrderItem>(e =>
        {
            e.HasOne(x => x.Order).WithMany(o => o.Items).HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => x.ProductId);
        });

        m.Entity<OrderEvent>(e =>
            e.HasOne(x => x.Order).WithMany(o => o.Events).HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade));

        m.Entity<StockMovement>(e => { e.HasIndex(x => x.VariantId); e.HasIndex(x => x.CreatedAt); });
        m.Entity<Page>(e => e.HasIndex(x => x.Slug).IsUnique());
        m.Entity<Subscriber>(e => e.HasIndex(x => x.Email).IsUnique());
        m.Entity<MediaFile>(e => e.HasIndex(x => x.CreatedAt));
        m.Entity<EmailLog>(e => e.HasIndex(x => x.CreatedAt));
        m.Entity<SmsLog>(e => e.HasIndex(x => x.CreatedAt));
        m.Entity<ActivityLog>(e => e.HasIndex(x => x.CreatedAt));
        m.Entity<ContactMessage>(e => e.HasIndex(x => x.CreatedAt));
        m.Entity<Setting>(e => e.HasKey(x => x.Key));
    }

    /// <summary>Returns the next value of the order-number sequence.</summary>
    /// <remarks>Materialised with ToListAsync so EF doesn't wrap it in a subquery (NEXT VALUE FOR isn't allowed there).</remarks>
    public async Task<int> NextOrderSequenceAsync(CancellationToken ct = default) =>
        (await Database.SqlQueryRaw<int>($"SELECT NEXT VALUE FOR dbo.{OrderNumberSequence} AS [Value]").ToListAsync(ct)).Single();

    private sealed class UtcConverter() : ValueConverter<DateTime, DateTime>(
        v => v.Kind == DateTimeKind.Utc ? v : v.ToUniversalTime(),
        v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    private sealed class NullableUtcConverter() : ValueConverter<DateTime?, DateTime?>(
        v => v == null ? v : (v.Value.Kind == DateTimeKind.Utc ? v : v.Value.ToUniversalTime()),
        v => v == null ? v : DateTime.SpecifyKind(v.Value, DateTimeKind.Utc));

    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    private sealed class JsonConverter<T>() : ValueConverter<T, string>(
        v => JsonSerializer.Serialize(v, JsonOpts),
        v => string.IsNullOrEmpty(v) ? new T() : JsonSerializer.Deserialize<T>(v, JsonOpts) ?? new T())
        where T : class, new();

    private sealed class JsonComparer<T>() : ValueComparer<T>(
        (a, b) => JsonSerializer.Serialize(a, JsonOpts) == JsonSerializer.Serialize(b, JsonOpts),
        v => JsonSerializer.Serialize(v, JsonOpts).GetHashCode(),
        v => JsonSerializer.Deserialize<T>(JsonSerializer.Serialize(v, JsonOpts), JsonOpts)!)
        where T : class, new();
}
