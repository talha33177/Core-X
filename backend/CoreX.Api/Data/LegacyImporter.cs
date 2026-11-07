using System.Data.Common;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using SkiaSharp;

// Table and database names used in raw SQL here are checked against SafeName first; they can't be SQL parameters.
#pragma warning disable EF1002

namespace CoreX.Api.Data;

/// <summary>
/// Moves the old bdcorex.com database and images into this store. The old database must be restored on the same SQL
/// Server under any name. Everything runs in one transaction and is checked against the source before it commits, so a
/// mismatch leaves the store untouched. Safe to repeat with a newer backup before go-live: products and stock are
/// refreshed, orders already imported are left alone and new ones are added.
///
/// Old product and variant ids are kept so old links such as /product/14 still work. An exact copy of every old table
/// is also kept in the "legacy" schema, so nothing depends on the original backup afterwards.
/// </summary>
public sealed partial class LegacyImporter(AppDbContext db, MediaService media, SettingsService settings, ILogger<LegacyImporter> log)
{
    private const string MovementRef = "legacy-import";
    private const string ImportActor = "import";
    private static readonly string[] PlaceholderBanners = ["hero-sakura.webp", "hero-festive.webp", "promo-sale.webp"];

    public async Task RunAsync(string sourceDb, string wwwroot, CancellationToken ct = default)
    {
        if (!SafeName().IsMatch(sourceDb)) throw new ArgumentException("Invalid source database name.");
        if (!Directory.Exists(Path.Combine(wwwroot, "images"))) throw new DirectoryNotFoundException($"No images folder in {wwwroot}.");

        // Placeholder artwork can only be removed once the import has committed.
        var placeholders = new List<string>();
        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            await CopyLegacyTablesAsync(sourceDb, ct);
            var old = await OldData.LoadAsync(db, ct);

            var images = await ImportImagesAsync(old, wwwroot, ct);
            await ImportCatalogAsync(old, images, placeholders, ct);
            var (added, skipped) = await ImportOrdersAsync(old, ct);
            await ImportContentAsync(old, images, wwwroot, placeholders, ct);
            await VerifyAsync(old, wwwroot, ct);

            await tx.CommitAsync(ct);
            log.LogInformation("Orders added: {Added}, already imported: {Skipped}.", added, skipped);
        }

        // Verification has already run, so this must never touch anything real: no imported photo, nothing a product uses.
        var removable = await db.MediaFiles
            .Where(m => placeholders.Contains(m.Url) && !m.Url.StartsWith(LegacyUploads) && !db.ProductImages.Any(i => i.Url == m.Url))
            .ToListAsync(ct);
        foreach (var row in removable) await media.DeleteAsync(row, ct);
        log.LogInformation("Import finished and verified. Removed {Count} placeholder images.", removable.Count);
    }

    private const string LegacyUploads = "/uploads/legacy/";

    /// <summary>Artwork the seeder generates for a new store. An image the owner chose themselves is never a placeholder.</summary>
    private static readonly string[] SeedArtwork = ["story.webp", "panjabi.webp", "t-shirt.webp"];

    private Task<bool> IsSeedArtworkAsync(string url, CancellationToken ct) =>
        db.MediaFiles.AnyAsync(m => m.Url == url && !m.Url.StartsWith(LegacyUploads) && SeedArtwork.Contains(m.FileName), ct);

    // ───────────── exact copy of the old tables ─────────────

    private async Task CopyLegacyTablesAsync(string sourceDb, CancellationToken ct)
    {
        await db.Database.ExecuteSqlRawAsync("IF SCHEMA_ID('legacy') IS NULL EXEC('CREATE SCHEMA legacy')", ct);
        var tables = await db.Database.SqlQueryRaw<string>($"SELECT name AS [Value] FROM [{sourceDb}].sys.tables").ToListAsync(ct);
        foreach (var table in tables)
        {
            if (!SafeName().IsMatch(table)) throw new InvalidOperationException($"Unexpected table name {table}.");
            await db.Database.ExecuteSqlRawAsync($"DROP TABLE IF EXISTS legacy.[{table}]; SELECT * INTO legacy.[{table}] FROM [{sourceDb}].dbo.[{table}];", ct);
        }
        log.LogInformation("Copied {Count} old tables into the legacy schema.", tables.Count);
    }

    // ───────────── images ─────────────

    private sealed record ImportedImages(Dictionary<string, MediaFile> ByOldUrl, Dictionary<string, MediaFile> Branding);

    private async Task<ImportedImages> ImportImagesAsync(OldData old, string wwwroot, CancellationToken ct)
    {
        var productImages = old.ProductImages.Select(i => i.Url).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var byUrl = new Dictionary<string, MediaFile>(StringComparer.OrdinalIgnoreCase);

        // Every picture the old site had, including ones nothing pointed to any more: they land in the media library.
        foreach (var dir in new[] { "images", "images/qr", "uploads/icons" })
        {
            var folder = dir switch { "images" => "products", "images/qr" => "branding", _ => "categories" };
            foreach (var path in Directory.GetFiles(Path.Combine(wwwroot, dir), "*.webp"))
            {
                var name = Path.GetFileName(path);
                var url = $"/{dir}/{name}";
                var effective = old.Covers.Any(c => c.Url.Equals(url, StringComparison.OrdinalIgnoreCase)) ? "banners" : folder;
                byUrl[url] = await media.ImportFileAsync(path, $"{dir}/{name}", effective, ct);
            }
        }
        var missing = productImages.Concat(old.Covers.Select(c => c.Url)).Concat(old.Categories.Select(c => c.ImageUrl ?? "")).Where(u => u != "" && !byUrl.ContainsKey(u)).ToList();
        if (missing.Count > 0) throw new InvalidOperationException($"The old database refers to {missing.Count} image files that are not in wwwroot, e.g. {missing[0]}.");

        var branding = new Dictionary<string, MediaFile>(StringComparer.OrdinalIgnoreCase);
        foreach (var path in Directory.GetFiles(wwwroot).Where(p => p.EndsWith(".png", StringComparison.OrdinalIgnoreCase) || p.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase)))
        {
            var name = Path.GetFileName(path);
            branding[name] = await media.ImportFileAsync(path, $"site/{name}", "branding", ct);
        }
        log.LogInformation("Imported {Images} images and {Branding} site images.", byUrl.Count, branding.Count);
        return new ImportedImages(byUrl, branding);
    }

    // ───────────── catalog ─────────────

    private async Task ImportCatalogAsync(OldData old, ImportedImages images, List<string> placeholders, CancellationToken ct)
    {
        // Starter products with the same code are replaced by the real ones, which keep their old ids.
        var codes = old.Products.ToDictionary(p => DbSeeder.SplitName(p.Name).Sku ?? "", p => p.Id);
        var codeList = codes.Keys.ToList();
        var starters = await db.Products.Include(p => p.Images)
            .Where(p => p.Sku != null && codeList.Contains(p.Sku)).ToListAsync(ct);
        foreach (var s in starters.Where(s => codes[s.Sku!] != s.Id))
        {
            placeholders.AddRange(s.Images.SelectMany(i => new[] { i.Url, i.ThumbUrl }).OfType<string>());
            db.Products.Remove(s);
            await db.StockMovements.Where(m => m.ProductId == s.Id).ExecuteDeleteAsync(ct);
        }
        await db.SaveChangesAsync(ct);

        var sizeByName = await db.Sizes.ToDictionaryAsync(s => s.Name, StringComparer.OrdinalIgnoreCase, ct);
        var nextOrder = sizeByName.Count == 0 ? 1 : sizeByName.Values.Max(s => s.SortOrder) + 1;
        foreach (var s in old.Sizes.Where(s => !sizeByName.ContainsKey(s.Name)))
        {
            var row = new Size { Name = s.Name, SortOrder = nextOrder++ };
            db.Sizes.Add(row);
            sizeByName[s.Name] = row;
        }
        await db.SaveChangesAsync(ct);
        var oldSizeName = old.Sizes.ToDictionary(s => s.Id, s => s.Name);

        var categories = await db.Categories.ToListAsync(ct);
        foreach (var c in old.Categories)
        {
            var target = categories.FirstOrDefault(x => x.Name.Equals(c.Name, StringComparison.OrdinalIgnoreCase));
            if (target is null)
            {
                target = new Category { Name = c.Name, Slug = Text.Slugify(c.Name), SortOrder = categories.Count };
                db.Categories.Add(target);
                categories.Add(target);
            }
            if (c.Description is { Length: > 0 }) target.Description = c.Description;
            if (c.ImageUrl is { Length: > 0 } && images.ByOldUrl.TryGetValue(c.ImageUrl, out var icon) && target.ImageUrl != icon.Url)
            {
                if (target.ImageUrl is { Length: > 0 } && await IsSeedArtworkAsync(target.ImageUrl, ct)) placeholders.Add(target.ImageUrl);
                target.ImageUrl = icon.Url;
                target.UpdatedAt = DateTime.UtcNow;
            }
        }
        await db.SaveChangesAsync(ct);

        var colors = await db.Colors.ToListAsync(ct);
        var firstOrder = old.Orders.Count > 0 ? old.Orders.Min(o => o.Date) : DateTime.UtcNow;
        var oldProductIds = old.Products.Select(o => o.Id).ToList();
        var existing = await db.Products.Where(p => oldProductIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);

        await IdentityInsertAsync("Products", true, ct);
        foreach (var o in old.Products)
        {
            var (title, sku) = DbSeeder.SplitName(o.Name);
            var (colorName, hex) = DbSeeder.ColorFor(title);
            var (specs, body) = DbSeeder.ParseDescription(o.Description);
            var fabric = specs.FirstOrDefault(s => s.Label == "Fabric")?.Value ?? "Premium fabric";
            var category = categories.FirstOrDefault(c => c.Name.Equals(o.Category, StringComparison.OrdinalIgnoreCase));
            var name = o.Category.Equals("Panjabi", StringComparison.OrdinalIgnoreCase) ? $"{title} Panjabi" : title;

            if (!existing.TryGetValue(o.Id, out var p))
            {
                // No creation date existed on the old site; they are spaced from the first sale so the original order is kept.
                p = new Product { Id = o.Id, Slug = Text.Slugify(name), CreatedAt = firstOrder.AddDays(-1).AddMinutes(o.Id), Status = ProductStatus.Active, IsFeatured = o.Id >= 14 };
                db.Products.Add(p);
            }
            p.Name = name;
            p.Sku = sku;
            p.ShortDescription = $"{fabric} Panjabi with premium snap buttons — soft, breathable and made for Bangladeshi weather.";
            p.Description = Text.PlainToHtml(body);
            p.Specs = specs;
            p.Price = o.Price;
            p.SalePrice = o.OfferPrice is > 0 && o.OfferPrice < o.Price ? o.OfferPrice : null;
            p.CostPrice = o.BuyingPrice;
            p.CategoryId = category?.Id;
            p.Gender = o.Gender.Equals("Man", StringComparison.OrdinalIgnoreCase) ? "men" : o.Gender.ToLowerInvariant();
            p.Tags = string.Join(",", new[] { "panjabi", fabric.ToLowerInvariant(), colorName.ToLowerInvariant(), "men" }.Distinct());
            p.ManualStockOut = o.ManualStockOut;
            // The old site sold any listed size past its stock as "make to order"; only the manual switch stopped sales.
            p.AllowBackorder = !o.ManualStockOut;
            p.TrackInventory = true;
            p.UpdatedAt = DateTime.UtcNow;
        }
        await db.SaveChangesAsync(ct);
        await IdentityInsertAsync("Products", false, ct);

        // Each product has one real colour (the old site's only colour was "Standard").
        var colorOf = new Dictionary<int, Color>();
        foreach (var o in old.Products)
        {
            var (colorName, hex) = DbSeeder.ColorFor(DbSeeder.SplitName(o.Name).Title);
            var color = colors.FirstOrDefault(c => c.Name.Equals(colorName, StringComparison.OrdinalIgnoreCase));
            if (color is null)
            {
                color = new Color { Name = colorName, Hex = hex, SortOrder = colors.Count };
                db.Colors.Add(color);
                colors.Add(color);
            }
            colorOf[o.Id] = color;
        }
        await db.SaveChangesAsync(ct);

        var productIds = old.Products.Select(p => p.Id).ToList();
        var variants = await db.ProductVariants.Where(v => productIds.Contains(v.ProductId)).ToListAsync(ct);
        string VariantSku(int productId, string? size) =>
            DbSeeder.SplitName(old.Products.First(p => p.Id == productId).Name).Sku is { } s ? (size is null ? s : $"{s}-{size}") : "";

        await IdentityInsertAsync("ProductVariants", true, ct);
        foreach (var v in old.Variants)
        {
            var size = v.SizeId is int sid ? oldSizeName[sid] : null;
            var row = variants.FirstOrDefault(x => x.Id == v.Id);
            if (row is null)
            {
                row = new ProductVariant { Id = v.Id, ProductId = v.ProductId };
                db.ProductVariants.Add(row);
                variants.Add(row);
            }
            row.ColorId = colorOf[v.ProductId].Id;
            row.SizeId = size is null ? null : sizeByName[size].Id;
            row.Sku = VariantSku(v.ProductId, size);
            row.Stock = v.Quantity;
            // Customers could only pick the sizes listed for the product; other rows keep their stock but stay hidden.
            row.IsActive = v.SizeId is int s && old.AvailableSizes.Contains((v.ProductId, s));
        }
        await db.SaveChangesAsync(ct);
        await IdentityInsertAsync("ProductVariants", false, ct);

        // Listed sizes with no stock row yet (two products had none at all).
        foreach (var (productId, sizeId) in old.AvailableSizes)
        {
            var size = sizeByName[oldSizeName[sizeId]];
            if (variants.Any(v => v.ProductId == productId && v.SizeId == size.Id)) continue;
            var row = new ProductVariant { ProductId = productId, ColorId = colorOf[productId].Id, SizeId = size.Id, Sku = VariantSku(productId, size.Name), Stock = 0 };
            db.ProductVariants.Add(row);
            variants.Add(row);
        }
        await db.SaveChangesAsync(ct);

        await db.ProductImages.Where(i => productIds.Contains(i.ProductId)).ExecuteDeleteAsync(ct);
        foreach (var group in old.ProductImages.GroupBy(i => i.ProductId))
        {
            var product = old.Products.First(p => p.Id == group.Key);
            var title = DbSeeder.SplitName(product.Name).Title;
            var sort = 0;
            foreach (var i in PhotoOrder(group, images))
            {
                var file = images.ByOldUrl[i.Url];
                db.ProductImages.Add(new ProductImage { ProductId = group.Key, Url = file.Url, ThumbUrl = file.ThumbUrl, Alt = $"{title} Panjabi", ColorId = colorOf[group.Key].Id, SortOrder = sort++ });
            }
        }

        await db.StockMovements.Where(m => m.Reference == MovementRef).ExecuteDeleteAsync(ct);
        foreach (var v in variants.Where(v => v.Stock != 0))
            db.StockMovements.Add(new StockMovement { VariantId = v.Id, ProductId = v.ProductId, Change = v.Stock, StockAfter = v.Stock, Reason = "restock", Reference = MovementRef, Note = "Stock carried over from the old website", ActorName = ImportActor });
        await db.SaveChangesAsync(ct);
        await StockTools.RecomputeTotalsAsync(db, productIds, ct);
    }

    /// <summary>Portrait photos show the garment being worn, so they lead; box and detail shots follow in their old order.</summary>
    private static IEnumerable<OldImage> PhotoOrder(IEnumerable<OldImage> photos, ImportedImages images) =>
        photos.OrderBy(i => images.ByOldUrl[i.Url] is { Width: int w, Height: int h } && h > w * 1.2 ? 0 : 1).ThenBy(i => i.Id);

    private Task IdentityInsertAsync(string table, bool on, CancellationToken ct) =>
        db.Database.ExecuteSqlRawAsync($"SET IDENTITY_INSERT [{table}] {(on ? "ON" : "OFF")}", ct);

    // ───────────── orders ─────────────

    private async Task<(int Added, int Skipped)> ImportOrdersAsync(OldData old, CancellationToken ct)
    {
        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var prefix = string.IsNullOrWhiteSpace(commerce.OrderPrefix) ? "" : commerce.OrderPrefix.Trim().ToUpperInvariant() + "-";
        var known = (await db.Orders.Select(o => o.OrderNumber).ToListAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var zones = await db.ShippingZones.AsNoTracking().ToListAsync(ct);
        var products = await db.Products.AsNoTracking().Include(p => p.Images).ToDictionaryAsync(p => p.Id, ct);
        var sizes = old.Sizes.ToDictionary(s => s.Id, s => s.Name);
        var colorByProduct = old.Products.ToDictionary(p => p.Id, p => DbSeeder.ColorFor(DbSeeder.SplitName(p.Name).Title).Name);

        int added = 0, skipped = 0;
        foreach (var o in old.Orders)
        {
            var number = prefix + o.Id;
            if (known.Contains(number)) { skipped++; continue; }

            var lines = old.OrderItems.Where(i => i.OrderId == o.Id).ToList();
            var zone = zones.FirstOrDefault(z => z.Rate == o.DeliveryFee);
            var phone = Phone.NormalizeBd(o.Phone) ?? Text.Truncate(o.Phone.Trim(), 30);
            var makeToOrder = o.OrderType.Equals("MakeToOrder", StringComparison.OrdinalIgnoreCase);
            var delivered = o.Status.Equals("Delivered", StringComparison.OrdinalIgnoreCase);
            var postponed = o.Status.Equals("Postponed", StringComparison.OrdinalIgnoreCase);
            var status = postponed ? OrderStatus.Cancelled : delivered ? OrderStatus.Delivered : OrderStatus.Pending;
            // Only orders the old site was still holding stock for may give it back. The rest never change stock here.
            var holdsStock = !postponed && !makeToOrder;

            var noteParts = new List<string> { $"Imported from the old website (order {o.Id}, status {o.Status})." };
            if (postponed) noteParts.Add(string.IsNullOrWhiteSpace(o.PostponedReason) ? "Postponed there with no reason given." : $"Postponed there: {o.PostponedReason.Trim()}.");
            if (makeToOrder) noteParts.Add("Make to order.");
            if (o.IsManual) noteParts.Add("Manual invoice.");
            var note = string.Join(" ", noteParts);

            var order = new Order
            {
                OrderNumber = number,
                AccessKey = Text.RandomToken(24),
                CustomerName = Text.Truncate(o.CustomerName.Trim(), 120),
                CustomerPhone = phone,
                ShippingAddress = Text.Truncate(o.Address.Trim(), 500),
                ShippingCity = zone?.Name ?? "",
                ShippingZoneId = zone?.Id,
                ShippingZoneName = zone?.Name,
                Subtotal = o.Total - o.DeliveryFee,
                ShippingFee = o.DeliveryFee,
                Total = o.Total,
                PaymentMethod = "cod",
                PaymentMethodTitle = o.PaymentMethod,
                PaymentStatus = delivered ? PaymentStatus.Paid : PaymentStatus.Unpaid,
                PaidAmount = delivered ? o.Total : 0,
                PaymentTrxId = string.IsNullOrWhiteSpace(o.TransactionId) ? null : Text.Truncate(o.TransactionId.Trim(), 80),
                Status = status,
                StockRestored = postponed,
                AdminNote = note,
                Source = o.IsManual ? "manual" : "website",
                CreatedAt = o.Date,
                UpdatedAt = o.DeliveredDate ?? o.ConfirmedDate ?? o.Date,
                ConfirmedAt = o.ConfirmedDate,
                DeliveredAt = o.DeliveredDate,
                Items = lines.Select(i =>
                {
                    products.TryGetValue(i.ProductId, out var p);
                    var size = i.SizeId is int sid && sizes.TryGetValue(sid, out var sn) ? sn : null;
                    return new OrderItem
                    {
                        ProductId = i.ProductId,
                        VariantId = holdsStock ? i.VariantId : null,
                        ProductName = p?.Name ?? $"Product {i.ProductId}",
                        ProductSlug = p?.Slug,
                        Sku = p?.Sku is { } sku ? (size is null ? sku : $"{sku}-{size}") : null,
                        ColorName = colorByProduct.GetValueOrDefault(i.ProductId),
                        SizeName = size,
                        ImageUrl = p?.Images.OrderBy(x => x.SortOrder).Select(x => x.ThumbUrl ?? x.Url).FirstOrDefault(),
                        UnitPrice = i.UnitPrice,
                        CostPrice = p?.CostPrice ?? 0,
                        Quantity = i.Quantity,
                        LineTotal = i.UnitPrice * i.Quantity,
                    };
                }).ToList(),
            };
            order.Events.Add(new OrderEvent { Status = OrderStatus.Pending, Message = "Order placed.", Actor = o.IsManual ? ImportActor : "customer", CreatedAt = o.Date });
            order.Events.Add(new OrderEvent { Message = note, Actor = ImportActor, IsPublic = false, CreatedAt = o.Date });
            if (o.ConfirmedDate is DateTime confirmed) order.Events.Add(new OrderEvent { Message = OrderService.StatusMessage(OrderStatus.Confirmed), Actor = ImportActor, CreatedAt = confirmed });
            if (o.DeliveredDate is DateTime deliveredAt) order.Events.Add(new OrderEvent { Status = OrderStatus.Delivered, Message = OrderService.StatusMessage(OrderStatus.Delivered), Actor = ImportActor, CreatedAt = deliveredAt });
            if (postponed) order.Events.Add(new OrderEvent { Status = OrderStatus.Cancelled, Message = OrderService.StatusMessage(OrderStatus.Cancelled), Actor = ImportActor, CreatedAt = o.Date });
            db.Orders.Add(order);
            added++;
        }
        await db.SaveChangesAsync(ct);

        var counted = await db.OrderItems.Where(i => i.ProductId != null && i.Order.Status != OrderStatus.Cancelled && i.Order.Status != OrderStatus.Returned)
            .GroupBy(i => i.ProductId!.Value).Select(g => new { Id = g.Key, Qty = g.Sum(i => i.Quantity) }).ToListAsync(ct);
        foreach (var p in await db.Products.ToListAsync(ct))
            p.SalesCount = counted.FirstOrDefault(c => c.Id == p.Id)?.Qty ?? 0;
        await db.SaveChangesAsync(ct);
        return (added, skipped);
    }

    // ───────────── store settings, banners, size chart ─────────────

    private async Task ImportContentAsync(OldData old, ImportedImages images, string wwwroot, List<string> placeholders, CancellationToken ct)
    {
        var general = await settings.GetAsync<GeneralSettings>(ct);
        if (images.Branding.TryGetValue("corex-logo.png", out var logo))
        {
            general.LogoUrl = logo.Url;
            var light = await SaveLightLogoAsync(Path.Combine(wwwroot, "corex-logo.png"), ct);
            if (light is not null) general.LogoLightUrl = light.Url;
        }
        if (images.Branding.TryGetValue("favicon.png", out var favicon))
        {
            if (general.FaviconUrl is { Length: > 0 } oldFavicon && oldFavicon != favicon.Url) placeholders.Add(oldFavicon);
            general.FaviconUrl = favicon.Url;
        }
        if (old.Settings.TryGetValue("NotificationEmail", out var email) && email.Contains('@')) general.Email = email.Trim();
        await settings.SaveAsync(general, ct);

        var notify = await settings.GetAsync<NotificationSettings>(ct);
        if (string.IsNullOrWhiteSpace(notify.AdminEmails) && email is { Length: > 0 }) notify.AdminEmails = email.Trim();
        await settings.SaveAsync(notify, ct);

        var payments = await settings.GetAsync<PaymentSettings>(ct);
        if (payments.Methods.FirstOrDefault(m => m.Key == "bkash") is { } bkash && old.Settings.TryGetValue("BkashNumber", out var bkashNumber))
        {
            bkash.AccountNumber = Phone.NormalizeBd(bkashNumber) ?? bkashNumber.Trim();
            bkash.Enabled = true; // The old checkout offered bKash.
            if (old.Settings.TryGetValue("BkashQRCodeUrl", out var qr) && images.ByOldUrl.TryGetValue(qr, out var qrFile)) bkash.QrImageUrl = qrFile.Url;
            if (images.Branding.TryGetValue("bkash-logo.jpg", out var bkashLogo)) bkash.LogoUrl = bkashLogo.Url;
        }
        if (payments.Methods.FirstOrDefault(m => m.Key == "nagad") is { } nagad && images.Branding.TryGetValue("nagad-logo.jpg", out var nagadLogo))
            nagad.LogoUrl = nagadLogo.Url;
        await settings.SaveAsync(payments, ct);

        // Tracking ids were hard-coded in the old site's index.html.
        var index = Path.Combine(wwwroot, "index.html");
        if (File.Exists(index))
        {
            var html = await File.ReadAllTextAsync(index, ct);
            var integrations = await settings.GetAsync<IntegrationSettings>(ct);
            if (string.IsNullOrWhiteSpace(integrations.FacebookPixelId) && PixelId().Match(html) is { Success: true } pixel) integrations.FacebookPixelId = pixel.Groups[1].Value;
            if (string.IsNullOrWhiteSpace(integrations.GtmContainerId) && GtmId().Match(html) is { Success: true } gtm) integrations.GtmContainerId = gtm.Value;
            await settings.SaveAsync(integrations, ct);
        }

        await ImportBannersAsync(old, images, placeholders, ct);
        await ImportHomepageAsync(placeholders, ct);
        await ImportSizeChartAsync(images, ct);
        await HomeDesign.ApplyAsync(db, settings, ct);
    }

    /// <summary>The old covers are only 1000×338, so they become promo tiles. <see cref="HomeDesign"/> sets the hero.</summary>
    private async Task ImportBannersAsync(OldData old, ImportedImages images, List<string> placeholders, CancellationToken ct)
    {
        var seedFiles = await db.MediaFiles.Where(m => PlaceholderBanners.Contains(m.FileName)).Select(m => m.Url).ToListAsync(ct);
        var starters = await db.Banners.Where(b => seedFiles.Contains(b.ImageUrl)).ToListAsync(ct);
        placeholders.AddRange(seedFiles);
        placeholders.AddRange(await db.MediaFiles.Where(m => PlaceholderBanners.Contains(m.FileName) && m.ThumbUrl != null).Select(m => m.ThumbUrl!).ToListAsync(ct));
        db.Banners.RemoveRange(starters);

        var existing = await db.Banners.Select(b => b.ImageUrl).ToListAsync(ct);
        void Add(Banner b) { if (!existing.Contains(b.ImageUrl)) db.Banners.Add(b); }

        var promos = new (string Eyebrow, string Title, string Cta, string Link)[]
        {
            ("Limited offer", "Up to 16% off premium Panjabi", "Shop the sale", "/shop?onSale=true"),
            ("Made for the moment", "Clean cuts, rich colours", "Shop Panjabi", "/category/panjabi"),
        };
        var covers = old.Covers.OrderBy(c => c.Id).ToList();
        for (var i = 0; i < covers.Count; i++)
        {
            var text = promos[Math.Min(i, promos.Length - 1)];
            Add(new Banner
            {
                Eyebrow = text.Eyebrow, Title = string.IsNullOrWhiteSpace(covers[i].Title) ? text.Title : covers[i].Title, CtaLabel = text.Cta, CtaLink = text.Link,
                ImageUrl = images.ByOldUrl[covers[i].Url].Url, Placement = "promo", Align = "left", Theme = "light", Overlay = 15, SortOrder = i, IsActive = covers[i].IsActive,
            });
        }
        await db.SaveChangesAsync(ct);
    }

    /// <summary><see cref="HomeDesign"/> picks the story photo; this only retires the starter artwork it replaces.</summary>
    private async Task ImportHomepageAsync(List<string> placeholders, CancellationToken ct)
    {
        var home = await settings.GetAsync<HomepageSettings>(ct);
        home.Sections.RemoveAll(s => s.Type == "marquee");
        foreach (var story in home.Sections.Where(s => s.Type == "story"))
        {
            if (story.ImageUrl is { Length: > 0 } && await IsSeedArtworkAsync(story.ImageUrl, ct)) placeholders.Add(story.ImageUrl);
        }
        await settings.SaveAsync(home, ct);
    }

    /// <summary>The old site's size chart image held the real measurements, so they replace the starter table.</summary>
    private async Task ImportSizeChartAsync(ImportedImages images, CancellationToken ct)
    {
        string[][] rows = [["M / 40", "39-40", "41-42"], ["L / 42", "41-42", "43-44"], ["XL / 44", "43-44", "45-46"]];
        var chart = await db.SizeCharts.FirstOrDefaultAsync(c => c.Name == "Panjabi size chart", ct);
        if (chart is not null)
        {
            chart.Columns = ["Size", "Length", "Width"];
            chart.Rows = rows.Select(r => r.ToList()).ToList();
            chart.Unit = "inch";
            chart.Note = "Size may vary by about an inch.";
            chart.ImageUrl = images.Branding.GetValueOrDefault("size-chart.jpg")?.Url;
            chart.UpdatedAt = DateTime.UtcNow;
        }
        var page = await db.Pages.FirstOrDefaultAsync(p => p.Slug == "size-guide", ct);
        if (page is not null)
        {
            var body = string.Concat(rows.Select(r => $"<tr><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td></tr>"));
            page.Content = $"""
                <h2>Find your perfect fit</h2>
                <p>Panjabi measurements in inches. Size may vary by about an inch.</p>
                <table><thead><tr><th>Size</th><th>Length</th><th>Width</th></tr></thead><tbody>{body}</tbody></table>
                <p>Between two sizes? Choose the larger one for a relaxed, comfortable fit.</p>
                """;
            page.UpdatedAt = DateTime.UtcNow;
        }
        await db.SaveChangesAsync(ct);
    }

    /// <summary>A copy of the logo for the dark footer: black lettering turns white, the red mark stays.</summary>
    private async Task<MediaFile?> SaveLightLogoAsync(string logoPath, CancellationToken ct)
    {
        var temp = Path.Combine(Path.GetTempPath(), $"corex-logo-light-{Guid.NewGuid():N}.png");
        try
        {
            using var bitmap = SKBitmap.Decode(logoPath);
            if (bitmap is null) return null;
            for (var y = 0; y < bitmap.Height; y++)
            for (var x = 0; x < bitmap.Width; x++)
            {
                var c = bitmap.GetPixel(x, y);
                if (c.Alpha > 0 && c.Red < 110 && c.Green < 110 && c.Blue < 110)
                    bitmap.SetPixel(x, y, new SKColor(255, 255, 255, c.Alpha));
            }
            await File.WriteAllBytesAsync(temp, MediaService.EncodeImage(bitmap, SKEncodedImageFormat.Png, 100), ct);
            return await media.ImportFileAsync(temp, "site/corex-logo-light.png", "branding", ct);
        }
        finally
        {
            if (File.Exists(temp)) File.Delete(temp);
        }
    }

    // ───────────── verification ─────────────

    /// <summary>Compares the result with the source row by row. Any difference throws, which rolls the whole import back.</summary>
    private async Task VerifyAsync(OldData old, string wwwroot, CancellationToken ct)
    {
        var problems = new List<string>();
        void Check(bool ok, string message) { if (!ok) problems.Add(message); }

        var commerce = await settings.GetAsync<CommerceSettings>(ct);
        var prefix = string.IsNullOrWhiteSpace(commerce.OrderPrefix) ? "" : commerce.OrderPrefix.Trim().ToUpperInvariant() + "-";

        var products = await db.Products.AsNoTracking().Include(p => p.Images).Include(p => p.Variants).ToDictionaryAsync(p => p.Id, ct);
        foreach (var o in old.Products)
        {
            if (!products.TryGetValue(o.Id, out var p)) { problems.Add($"Product {o.Id} is missing."); continue; }
            Check(p.Price == o.Price, $"Product {o.Id}: price differs.");
            Check(p.CostPrice == o.BuyingPrice, $"Product {o.Id}: cost differs.");
            Check(p.ManualStockOut == o.ManualStockOut, $"Product {o.Id}: stock-out switch differs.");
            var body = Squash(DbSeeder.ParseDescription(o.Description).Body);
            Check(Squash(Text.StripHtml(p.Description)) == body, $"Product {o.Id}: description text differs.");
            var expected = old.ProductImages.Where(i => i.ProductId == o.Id).Select(i => Path.GetFileName(i.Url)).Order().ToList();
            var actual = p.Images.Select(i => Path.GetFileName(i.Url)).Order().ToList();
            Check(expected.SequenceEqual(actual), $"Product {o.Id}: images differ.");
        }
        foreach (var v in old.Variants)
        {
            var row = products.Values.SelectMany(p => p.Variants).FirstOrDefault(x => x.Id == v.Id);
            Check(row is not null && row.ProductId == v.ProductId && row.Stock == v.Quantity, $"Variant {v.Id}: stock differs.");
        }

        var orders = await db.Orders.AsNoTracking().Include(o => o.Items).ToDictionaryAsync(o => o.OrderNumber, StringComparer.OrdinalIgnoreCase, ct);
        foreach (var o in old.Orders)
        {
            if (!orders.TryGetValue(prefix + o.Id, out var n)) { problems.Add($"Order {o.Id} is missing."); continue; }
            var lines = old.OrderItems.Where(i => i.OrderId == o.Id).ToList();
            Check(n.Total == o.Total && n.ShippingFee == o.DeliveryFee, $"Order {o.Id}: amounts differ.");
            Check(n.Subtotal == lines.Sum(l => l.UnitPrice * l.Quantity), $"Order {o.Id}: lines don't add up to the subtotal.");
            Check(n.Items.Count == lines.Count, $"Order {o.Id}: line count differs.");
            Check(n.CustomerName == Text.Truncate(o.CustomerName.Trim(), 120), $"Order {o.Id}: customer name differs.");
            Check(n.ShippingAddress == Text.Truncate(o.Address.Trim(), 500), $"Order {o.Id}: address differs.");
        }

        var legacyFiles = await db.MediaFiles.AsNoTracking().Where(m => m.Url.StartsWith("/uploads/legacy/")).Select(m => m.Url).ToListAsync(ct);
        foreach (var dir in new[] { "images", "images/qr", "uploads/icons" })
        foreach (var path in Directory.GetFiles(Path.Combine(wwwroot, dir), "*.webp"))
        {
            var url = $"/uploads/legacy/{dir}/{Path.GetFileName(path)}";
            var stored = media.ResolveLocal(url);
            Check(legacyFiles.Contains(url), $"{url} has no media record.");
            var same = stored is not null && File.Exists(stored) &&
                       Convert.ToHexString(SHA256.HashData(await File.ReadAllBytesAsync(path, ct))) == Convert.ToHexString(SHA256.HashData(await File.ReadAllBytesAsync(stored, ct)));
            Check(same, $"{url} differs from the original file.");
        }

        var legacyTotal = old.Orders.Sum(o => o.Total);
        var newTotal = old.Orders.Sum(o => orders.GetValueOrDefault(prefix + o.Id)?.Total ?? 0);
        Check(legacyTotal == newTotal, $"Order total differs: {legacyTotal} vs {newTotal}.");

        if (problems.Count > 0)
            throw new InvalidOperationException("Import rolled back. " + string.Join(" ", problems.Take(20)));

        log.LogInformation("Verified: {Products} products, {Variants} old variants, {Images} product images, {Orders} orders, {Lines} order lines, total {Total}; every image matches its original byte for byte.",
            old.Products.Count, old.Variants.Count, old.ProductImages.Count, old.Orders.Count, old.OrderItems.Count, legacyTotal);
    }

    private static string Squash(string? text) => WhiteSpace().Replace(text ?? "", "");

    [GeneratedRegex("^[A-Za-z0-9_]+$")] private static partial Regex SafeName();
    [GeneratedRegex(@"fbq\('init',\s*'(\d{5,20})'\)")] private static partial Regex PixelId();
    [GeneratedRegex("GTM-[A-Z0-9]+")] private static partial Regex GtmId();
    [GeneratedRegex(@"\s+")] private static partial Regex WhiteSpace();

    // ───────────── the old database, read from the legacy schema ─────────────

    private sealed record OldProduct(int Id, string Name, string Description, decimal Price, decimal? OfferPrice, decimal BuyingPrice, string Gender, string Category, bool ManualStockOut);
    private sealed record OldVariant(int Id, int ProductId, int? SizeId, int Quantity, int PreOrder);
    private sealed record OldImage(int Id, int ProductId, string Url);
    private sealed record OldSize(int Id, string Name);
    private sealed record OldCategory(int Id, string Name, string? Description, string? ImageUrl);
    private sealed record OldCover(int Id, string Url, string Title, bool IsActive);
    private sealed record OldOrder(int Id, string CustomerName, string Phone, string Address, DateTime Date, decimal Total, decimal DeliveryFee, string Status, string OrderType,
        string? PostponedReason, DateTime? ConfirmedDate, DateTime? DeliveredDate, string PaymentMethod, string? TransactionId, bool IsManual);
    private sealed record OldOrderItem(int Id, int OrderId, int ProductId, int? SizeId, int? VariantId, int Quantity, decimal UnitPrice);

    private sealed class OldData
    {
        public List<OldProduct> Products = [];
        public List<OldVariant> Variants = [];
        public List<OldImage> ProductImages = [];
        public List<OldSize> Sizes = [];
        public List<OldCategory> Categories = [];
        public List<OldCover> Covers = [];
        public List<OldOrder> Orders = [];
        public List<OldOrderItem> OrderItems = [];
        public HashSet<(int ProductId, int SizeId)> AvailableSizes = [];
        public Dictionary<string, string> Settings = new(StringComparer.OrdinalIgnoreCase);

        public static async Task<OldData> LoadAsync(AppDbContext db, CancellationToken ct)
        {
            var d = new OldData();
            var cn = db.Database.GetDbConnection();
            var tx = db.Database.CurrentTransaction?.GetDbTransaction();

            async Task Read(string sql, Action<DbDataReader> row)
            {
                await using var cmd = cn.CreateCommand();
                cmd.CommandText = sql;
                cmd.Transaction = tx;
                await using var r = await cmd.ExecuteReaderAsync(ct);
                while (await r.ReadAsync(ct)) row(r);
            }
            static string? S(DbDataReader r, int i) => r.IsDBNull(i) ? null : r.GetString(i);
            static int? I(DbDataReader r, int i) => r.IsDBNull(i) ? null : r.GetInt32(i);
            static decimal? M(DbDataReader r, int i) => r.IsDBNull(i) ? null : r.GetDecimal(i);
            static DateTime? D(DbDataReader r, int i) => r.IsDBNull(i) ? null : DateTime.SpecifyKind(r.GetDateTime(i), DateTimeKind.Utc);

            await Read("SELECT Id,Name,Description,Price,OfferPrice,BuyingPrice,Gender,Category,ManualStockOut FROM legacy.Products ORDER BY Id",
                r => d.Products.Add(new OldProduct(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetDecimal(3), M(r, 4), r.GetDecimal(5), r.GetString(6), r.GetString(7), r.GetBoolean(8))));
            await Read("SELECT Id,ProductId,SizeId,Quantity,PreOrder FROM legacy.ProductVariants ORDER BY Id",
                r => d.Variants.Add(new OldVariant(r.GetInt32(0), r.GetInt32(1), I(r, 2), r.GetInt32(3), r.GetInt32(4))));
            await Read("SELECT Id,ProductId,ImageUrl FROM legacy.ProductImages WHERE ImageUrl IS NOT NULL ORDER BY Id",
                r => d.ProductImages.Add(new OldImage(r.GetInt32(0), r.GetInt32(1), r.GetString(2))));
            await Read("SELECT Id,Name FROM legacy.Sizes ORDER BY Id", r => d.Sizes.Add(new OldSize(r.GetInt32(0), r.GetString(1))));
            await Read("SELECT Id,Name,Description,ImageUrl FROM legacy.Categories ORDER BY Id",
                r => d.Categories.Add(new OldCategory(r.GetInt32(0), r.GetString(1), S(r, 2), S(r, 3))));
            await Read("SELECT Id,ImageUrl,Title,IsActive FROM legacy.HomeCovers ORDER BY Id",
                r => d.Covers.Add(new OldCover(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetBoolean(3))));
            await Read("SELECT Id,CustomerName,PhoneNumber,Address,OrderDate,TotalAmount,DeliveryFee,Status,OrderType,PostponedReason,ConfirmedDate,DeliveredDate,PaymentMethod,TransactionId,IsManual FROM legacy.Orders ORDER BY Id",
                r => d.Orders.Add(new OldOrder(r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetString(3), D(r, 4)!.Value, r.GetDecimal(5), r.GetDecimal(6), r.GetString(7), r.GetString(8),
                    S(r, 9), D(r, 10), D(r, 11), r.GetString(12), S(r, 13), r.GetBoolean(14))));
            await Read("SELECT Id,OrderId,ProductId,SizeId,ProductVariantId,Quantity,UnitPrice FROM legacy.OrderItems ORDER BY Id",
                r => d.OrderItems.Add(new OldOrderItem(r.GetInt32(0), r.GetInt32(1), r.GetInt32(2), I(r, 3), I(r, 4), r.GetInt32(5), r.GetDecimal(6))));
            await Read("SELECT ProductId,SizeId FROM legacy.ProductAvailableSizes", r => d.AvailableSizes.Add((r.GetInt32(0), r.GetInt32(1))));
            await Read("SELECT [Key],[Value] FROM legacy.AppSettings", r => d.Settings[r.GetString(0)] = r.GetString(1));
            return d;
        }
    }
}
