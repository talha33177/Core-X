using System.ComponentModel.DataAnnotations;
using CoreX.Api.Infrastructure;

namespace CoreX.Api.Data;

// ───────────────────────── Users ─────────────────────────

public class User
{
    public int Id { get; set; }
    [MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(200)] public string Email { get; set; } = "";
    [MaxLength(30)] public string? Phone { get; set; }
    public string? PasswordHash { get; set; }
    [MaxLength(20)] public string Role { get; set; } = Roles.Customer;
    public bool IsActive { get; set; } = true;
    [MaxLength(64)] public string SecurityStamp { get; set; } = Guid.NewGuid().ToString("N");
    public DateTime? LastLoginAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public List<Address> Addresses { get; set; } = [];
    public List<Order> Orders { get; set; } = [];
    public List<WishlistItem> Wishlist { get; set; } = [];
}

public class PasswordResetToken
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    [MaxLength(128)] public string TokenHash { get; set; } = "";
    public DateTime ExpiresAt { get; set; }
    public DateTime? UsedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Address
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    [MaxLength(40)] public string? Label { get; set; }
    [MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(30)] public string Phone { get; set; } = "";
    [MaxLength(500)] public string Line { get; set; } = "";
    [MaxLength(120)] public string? Area { get; set; }
    [MaxLength(120)] public string City { get; set; } = "";
    public int? ZoneId { get; set; }
    public bool IsDefault { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

// ───────────────────────── Catalog ─────────────────────────

public class Category
{
    public int Id { get; set; }
    [MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(140)] public string Slug { get; set; } = "";
    [MaxLength(1000)] public string? Description { get; set; }
    [MaxLength(500)] public string? ImageUrl { get; set; }
    [MaxLength(500)] public string? BannerUrl { get; set; }
    public int? ParentId { get; set; }
    public Category? Parent { get; set; }
    public List<Category> Children { get; set; } = [];
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public bool ShowInMenu { get; set; } = true;
    public bool ShowOnHome { get; set; } = true;
    public int? SizeChartId { get; set; }
    public SizeChart? SizeChart { get; set; }
    [MaxLength(200)] public string? SeoTitle { get; set; }
    [MaxLength(400)] public string? SeoDescription { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public List<Product> Products { get; set; } = [];
}

public class ProductSpec
{
    public string Label { get; set; } = "";
    public string Value { get; set; } = "";
}

public class Product
{
    public int Id { get; set; }
    [MaxLength(200)] public string Name { get; set; } = "";
    [MaxLength(220)] public string Slug { get; set; } = "";
    [MaxLength(64)] public string? Sku { get; set; }
    [MaxLength(600)] public string? ShortDescription { get; set; }
    public string? Description { get; set; }
    public decimal Price { get; set; }
    public decimal? SalePrice { get; set; }
    public decimal? CostPrice { get; set; }
    /// <summary>Persisted computed column: COALESCE(SalePrice, Price). Used for sorting/filtering.</summary>
    public decimal FinalPrice { get; private set; }
    public int? CategoryId { get; set; }
    public Category? Category { get; set; }
    [MaxLength(20)] public string? Gender { get; set; }
    [MaxLength(500)] public string Tags { get; set; } = "";
    [MaxLength(20)] public string Status { get; set; } = ProductStatus.Active;
    public bool IsFeatured { get; set; }
    public bool ManualStockOut { get; set; }
    public bool TrackInventory { get; set; } = true;
    public bool AllowBackorder { get; set; }
    public int? SizeChartId { get; set; }
    public SizeChart? SizeChart { get; set; }
    [MaxLength(40)] public string? Badge { get; set; }
    public List<ProductSpec> Specs { get; set; } = [];
    [MaxLength(200)] public string? SeoTitle { get; set; }
    [MaxLength(400)] public string? SeoDescription { get; set; }
    public int SalesCount { get; set; }
    public int ViewCount { get; set; }
    public double RatingAverage { get; set; }
    public int RatingCount { get; set; }
    public int TotalStock { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public List<ProductImage> Images { get; set; } = [];
    public List<ProductVariant> Variants { get; set; } = [];
    public List<Review> Reviews { get; set; } = [];
}

public static class ProductStatus
{
    public const string Active = "active";
    public const string Draft = "draft";
    public const string Archived = "archived";
    public static readonly string[] All = [Active, Draft, Archived];
}

public class ProductImage
{
    public int Id { get; set; }
    public int ProductId { get; set; }
    public Product Product { get; set; } = null!;
    [MaxLength(500)] public string Url { get; set; } = "";
    [MaxLength(500)] public string? ThumbUrl { get; set; }
    [MaxLength(200)] public string? Alt { get; set; }
    public int? ColorId { get; set; }
    public Color? Color { get; set; }
    public int SortOrder { get; set; }
}

public class Color
{
    public int Id { get; set; }
    [MaxLength(60)] public string Name { get; set; } = "";
    [MaxLength(9)] public string Hex { get; set; } = "#000000";
    public int SortOrder { get; set; }
}

public class Size
{
    public int Id { get; set; }
    [MaxLength(30)] public string Name { get; set; } = "";
    public int SortOrder { get; set; }
}

public class ProductVariant
{
    public int Id { get; set; }
    public int ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public int? ColorId { get; set; }
    public Color? Color { get; set; }
    public int? SizeId { get; set; }
    public Size? Size { get; set; }
    [MaxLength(64)] public string? Sku { get; set; }
    public int Stock { get; set; }
    /// <summary>Optional price override for this variant (replaces the product's final price).</summary>
    public decimal? Price { get; set; }
    public bool IsActive { get; set; } = true;
}

public class SizeChart
{
    public int Id { get; set; }
    [MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(20)] public string Unit { get; set; } = "inch";
    public List<string> Columns { get; set; } = [];
    public List<List<string>> Rows { get; set; } = [];
    [MaxLength(1000)] public string? Note { get; set; }
    [MaxLength(500)] public string? ImageUrl { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class Review
{
    public int Id { get; set; }
    public int ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public int? UserId { get; set; }
    public User? User { get; set; }
    [MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(200)] public string? Email { get; set; }
    public int Rating { get; set; }
    [MaxLength(200)] public string? Title { get; set; }
    [MaxLength(4000)] public string Body { get; set; } = "";
    [MaxLength(20)] public string Status { get; set; } = ReviewStatus.Pending;
    public bool IsVerifiedPurchase { get; set; }
    [MaxLength(2000)] public string? AdminReply { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public static class ReviewStatus
{
    public const string Pending = "pending";
    public const string Approved = "approved";
    public const string Rejected = "rejected";
}

public class WishlistItem
{
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    public int ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

// ───────────────────────── Commerce ─────────────────────────

public class Coupon
{
    public int Id { get; set; }
    [MaxLength(40)] public string Code { get; set; } = "";
    [MaxLength(300)] public string? Description { get; set; }
    [MaxLength(20)] public string Type { get; set; } = CouponType.Percent;
    public decimal Value { get; set; }
    public decimal? MinOrderAmount { get; set; }
    public decimal? MaxDiscount { get; set; }
    public int? UsageLimit { get; set; }
    public int? PerCustomerLimit { get; set; }
    public int UsedCount { get; set; }
    public DateTime? StartsAt { get; set; }
    public DateTime? EndsAt { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public static class CouponType
{
    public const string Percent = "percent";
    public const string Fixed = "fixed";
    public const string FreeShipping = "free_shipping";
    public static readonly string[] All = [Percent, Fixed, FreeShipping];
}

public class ShippingZone
{
    public int Id { get; set; }
    [MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(300)] public string? Description { get; set; }
    public decimal Rate { get; set; }
    public decimal? FreeShippingThreshold { get; set; }
    [MaxLength(60)] public string? EstimatedDays { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

public class Order
{
    public int Id { get; set; }
    [MaxLength(30)] public string OrderNumber { get; set; } = "";
    [MaxLength(64)] public string AccessKey { get; set; } = "";
    public int? UserId { get; set; }
    public User? User { get; set; }

    [MaxLength(120)] public string CustomerName { get; set; } = "";
    [MaxLength(200)] public string? CustomerEmail { get; set; }
    [MaxLength(30)] public string CustomerPhone { get; set; } = "";
    [MaxLength(500)] public string ShippingAddress { get; set; } = "";
    [MaxLength(120)] public string? ShippingArea { get; set; }
    [MaxLength(120)] public string ShippingCity { get; set; } = "";
    public int? ShippingZoneId { get; set; }
    [MaxLength(120)] public string? ShippingZoneName { get; set; }
    [MaxLength(1000)] public string? Notes { get; set; }

    public decimal Subtotal { get; set; }
    public decimal Discount { get; set; }
    public decimal ShippingFee { get; set; }
    /// <summary>Wallet charge (e.g. bKash cash-out fee) passed on to the customer; included in <see cref="Total"/>.</summary>
    public decimal PaymentFee { get; set; }
    public decimal Total { get; set; }
    [MaxLength(40)] public string? CouponCode { get; set; }

    [MaxLength(30)] public string PaymentMethod { get; set; } = "cod";
    [MaxLength(80)] public string? PaymentMethodTitle { get; set; }
    [MaxLength(20)] public string PaymentStatus { get; set; } = Data.PaymentStatus.Unpaid;
    [MaxLength(80)] public string? PaymentTrxId { get; set; }
    [MaxLength(30)] public string? PaymentSender { get; set; }
    public decimal PaidAmount { get; set; }

    /// <summary>Online gateway attempt (SSLCommerz tran_id or bKash paymentID) used to match callbacks to the order.</summary>
    [MaxLength(100)] public string? GatewaySessionId { get; set; }

    [MaxLength(20)] public string Status { get; set; } = OrderStatus.Pending;
    [MaxLength(80)] public string? CourierName { get; set; }
    [MaxLength(80)] public string? TrackingNumber { get; set; }
    [MaxLength(500)] public string? TrackingUrl { get; set; }
    /// <summary>Courier booked through its API (steadfast | pathao); null when entered by hand.</summary>
    [MaxLength(20)] public string? CourierProvider { get; set; }
    [MaxLength(60)] public string? ConsignmentId { get; set; }
    /// <summary>Latest delivery status reported by the courier, e.g. "in_review" or "Delivered".</summary>
    [MaxLength(60)] public string? CourierStatus { get; set; }
    public DateTime? CourierCheckedAt { get; set; }
    [MaxLength(2000)] public string? AdminNote { get; set; }
    [MaxLength(20)] public string Source { get; set; } = "website";
    [MaxLength(60)] public string? Ip { get; set; }
    [MaxLength(400)] public string? UserAgent { get; set; }
    public bool StockRestored { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ConfirmedAt { get; set; }
    public DateTime? ShippedAt { get; set; }
    public DateTime? DeliveredAt { get; set; }
    public DateTime? CancelledAt { get; set; }

    public List<OrderItem> Items { get; set; } = [];
    public List<OrderEvent> Events { get; set; } = [];
}

public static class OrderStatus
{
    public const string Pending = "pending";
    public const string Confirmed = "confirmed";
    public const string Processing = "processing";
    public const string Shipped = "shipped";
    public const string Delivered = "delivered";
    public const string Cancelled = "cancelled";
    public const string Returned = "returned";
    public static readonly string[] All = [Pending, Confirmed, Processing, Shipped, Delivered, Cancelled, Returned];
    public static readonly string[] Released = [Cancelled, Returned];
    public static bool IsReleased(string s) => Released.Contains(s);
}

public static class PaymentStatus
{
    public const string Unpaid = "unpaid";
    public const string Pending = "pending";   // customer submitted a manual payment, awaiting verification
    public const string Paid = "paid";
    public const string Refunded = "refunded";
    public static readonly string[] All = [Unpaid, Pending, Paid, Refunded];
}

public class OrderItem
{
    public int Id { get; set; }
    public int OrderId { get; set; }
    public Order Order { get; set; } = null!;
    // Plain references (no FK) — order lines are snapshots and must survive product edits/deletes.
    public int? ProductId { get; set; }
    public int? VariantId { get; set; }
    [MaxLength(200)] public string ProductName { get; set; } = "";
    [MaxLength(220)] public string? ProductSlug { get; set; }
    [MaxLength(64)] public string? Sku { get; set; }
    [MaxLength(60)] public string? ColorName { get; set; }
    [MaxLength(30)] public string? SizeName { get; set; }
    [MaxLength(500)] public string? ImageUrl { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal CostPrice { get; set; }
    public int Quantity { get; set; }
    public decimal LineTotal { get; set; }
}

public class OrderEvent
{
    public int Id { get; set; }
    public int OrderId { get; set; }
    public Order Order { get; set; } = null!;
    [MaxLength(20)] public string? Status { get; set; }
    [MaxLength(1000)] public string Message { get; set; } = "";
    [MaxLength(120)] public string? Actor { get; set; }
    public bool IsPublic { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class StockMovement
{
    public int Id { get; set; }
    public int VariantId { get; set; }
    public int ProductId { get; set; }
    public int Change { get; set; }
    public int StockAfter { get; set; }
    [MaxLength(30)] public string Reason { get; set; } = "manual";
    [MaxLength(60)] public string? Reference { get; set; }
    [MaxLength(300)] public string? Note { get; set; }
    [MaxLength(120)] public string? ActorName { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

// ───────────────────────── Content ─────────────────────────

public class Banner
{
    public int Id { get; set; }
    [MaxLength(200)] public string? Title { get; set; }
    [MaxLength(400)] public string? Subtitle { get; set; }
    [MaxLength(80)] public string? Eyebrow { get; set; }
    [MaxLength(60)] public string? CtaLabel { get; set; }
    [MaxLength(500)] public string? CtaLink { get; set; }
    [MaxLength(500)] public string ImageUrl { get; set; } = "";
    [MaxLength(500)] public string? MobileImageUrl { get; set; }
    [MaxLength(10)] public string Align { get; set; } = "left";
    [MaxLength(10)] public string Theme { get; set; } = "dark";   // dark = dark text, light = light text
    public int Overlay { get; set; }
    [MaxLength(20)] public string Placement { get; set; } = "hero"; // hero | promo | details
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime? StartsAt { get; set; }
    public DateTime? EndsAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class Page
{
    public int Id { get; set; }
    [MaxLength(200)] public string Title { get; set; } = "";
    [MaxLength(140)] public string Slug { get; set; } = "";
    public string Content { get; set; } = "";
    public bool IsPublished { get; set; } = true;
    [MaxLength(200)] public string? SeoTitle { get; set; }
    [MaxLength(400)] public string? SeoDescription { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

public class MediaFile
{
    public int Id { get; set; }
    [MaxLength(500)] public string Url { get; set; } = "";
    [MaxLength(500)] public string? ThumbUrl { get; set; }
    [MaxLength(260)] public string FileName { get; set; } = "";
    [MaxLength(100)] public string ContentType { get; set; } = "";
    public long SizeBytes { get; set; }
    public int? Width { get; set; }
    public int? Height { get; set; }
    [MaxLength(200)] public string? Alt { get; set; }
    [MaxLength(40)] public string Folder { get; set; } = "general";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class ContactMessage
{
    public int Id { get; set; }
    [MaxLength(120)] public string Name { get; set; } = "";
    [MaxLength(200)] public string Email { get; set; } = "";
    [MaxLength(30)] public string? Phone { get; set; }
    [MaxLength(200)] public string? Subject { get; set; }
    [MaxLength(4000)] public string Message { get; set; } = "";
    public bool IsRead { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Subscriber
{
    public int Id { get; set; }
    [MaxLength(200)] public string Email { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class EmailLog
{
    public int Id { get; set; }
    [MaxLength(300)] public string To { get; set; } = "";
    [MaxLength(300)] public string Subject { get; set; } = "";
    [MaxLength(60)] public string? Template { get; set; }
    [MaxLength(20)] public string Status { get; set; } = "sent";
    [MaxLength(2000)] public string? Error { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class SmsLog
{
    public int Id { get; set; }
    [MaxLength(200)] public string To { get; set; } = "";
    [MaxLength(1000)] public string Message { get; set; } = "";
    [MaxLength(60)] public string? Template { get; set; }
    [MaxLength(30)] public string? Provider { get; set; }
    [MaxLength(20)] public string Status { get; set; } = "sent";
    [MaxLength(1000)] public string? Error { get; set; }
    public int Segments { get; set; } = 1;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class ActivityLog
{
    public int Id { get; set; }
    public int? UserId { get; set; }
    [MaxLength(120)] public string? UserName { get; set; }
    [MaxLength(60)] public string Action { get; set; } = "";
    [MaxLength(60)] public string? Entity { get; set; }
    [MaxLength(60)] public string? EntityId { get; set; }
    [MaxLength(1000)] public string? Details { get; set; }
    [MaxLength(60)] public string? Ip { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class Setting
{
    [MaxLength(100)] public string Key { get; set; } = "";
    public string Value { get; set; } = "{}";
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
