using System.Text.Json;
using System.Text.RegularExpressions;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;

namespace CoreX.Api.Data;

/// <summary>
/// First-run setup: an admin account plus (optionally) a starter catalog built from the Core X
/// product list, so the store works end-to-end immediately. Safe to run on every start-up.
/// </summary>
public static partial class DbSeeder
{
    private sealed record SeedSize(string Size, int Stock);
    private sealed record SeedProduct(int LegacyId, string Name, string Category, decimal Price, decimal SalePrice, decimal CostPrice,
        string Gender, bool ManualStockOut, List<SeedSize> Sizes, string Description);
    private sealed record SeedCatalog(List<string> Categories, List<SeedProduct> Products);

    public static async Task SeedAsync(IServiceProvider sp, IConfiguration config, ILogger logger)
    {
        var db = sp.GetRequiredService<AppDbContext>();
        await SeedAdminAsync(db, config, logger);

        if (!config.GetValue("Seed:SampleCatalog", true)) return;
        if (await db.Products.AnyAsync() || await db.Categories.AnyAsync()) return;

        logger.LogInformation("Seeding the Core X starter catalog…");
        var media = sp.GetRequiredService<MediaService>();
        var settings = sp.GetRequiredService<SettingsService>();
        var env = sp.GetRequiredService<IWebHostEnvironment>();

        // Sizes & size charts
        var sizes = new[] { "S", "M", "L", "XL", "XXL" }.Select((n, i) => new Size { Name = n, SortOrder = i + 1 }).ToList();
        db.Sizes.AddRange(sizes);
        var panjabiChart = new SizeChart
        {
            Name = "Panjabi size chart", Unit = "inch",
            Columns = ["Size", "Chest", "Length", "Sleeve", "Shoulder"],
            Rows = [["M", "40", "42", "24", "17.5"], ["L", "42", "43", "24.5", "18"], ["XL", "44", "44", "25", "18.5"], ["XXL", "46", "45", "25.5", "19"]],
            Note = "Garment measurements in inches (±0.5\"). Between sizes? Choose the larger size for a relaxed fit.",
        };
        var teeChart = new SizeChart
        {
            Name = "T-Shirt size chart", Unit = "inch",
            Columns = ["Size", "Chest", "Length", "Sleeve"],
            Rows = [["S", "36", "26", "7.5"], ["M", "38", "27", "8"], ["L", "40", "28", "8.5"], ["XL", "42", "29", "9"], ["XXL", "44", "30", "9.5"]],
            Note = "Garment measurements in inches (±0.5\").",
        };
        db.SizeCharts.AddRange(panjabiChart, teeChart);
        await db.SaveChangesAsync();

        // Categories
        var panjabiArt = await media.SaveBytesAsync(PlaceholderArt.Category(SKColor.Parse("#D1173D"), SKColor.Parse("#F9D6DF"), PlaceholderArt.Garment.Panjabi, 1), "panjabi.webp", "categories");
        var teeArt = await media.SaveBytesAsync(PlaceholderArt.Category(SKColor.Parse("#1D1517"), SKColor.Parse("#F2C9D4"), PlaceholderArt.Garment.TShirt, 2), "t-shirt.webp", "categories");
        var panjabi = new Category
        {
            Name = "Panjabi", Slug = "panjabi", SortOrder = 0, ImageUrl = panjabiArt.Url, SizeChartId = panjabiChart.Id,
            Description = "Premium Panjabi in breathable bamboo viscose and flex cotton — crafted for Jummah, Eid and every celebration.",
        };
        var tee = new Category
        {
            Name = "T-Shirt", Slug = "t-shirt", SortOrder = 1, ImageUrl = teeArt.Url, SizeChartId = teeChart.Id,
            Description = "Everyday essentials with a clean, modern fit.",
        };
        db.Categories.AddRange(panjabi, tee);
        await db.SaveChangesAsync();

        // Products from the existing Core X catalogue
        var catalogPath = Path.Combine(env.ContentRootPath, "Data", "Seed", "catalog.json");
        if (File.Exists(catalogPath))
        {
            var catalog = JsonSerializer.Deserialize<SeedCatalog>(await File.ReadAllTextAsync(catalogPath), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
            var colors = new Dictionary<string, Color>(StringComparer.OrdinalIgnoreCase);
            var order = 0;
            foreach (var sp2 in catalog.Products.OrderBy(p => p.LegacyId))
            {
                var (title, sku) = SplitName(sp2.Name);
                var (colorName, hex) = ColorFor(title);
                if (!colors.TryGetValue(colorName, out var color))
                {
                    color = new Color { Name = colorName, Hex = hex, SortOrder = colors.Count };
                    colors[colorName] = color;
                    db.Colors.Add(color);
                    await db.SaveChangesAsync();
                }

                var (specs, body) = ParseDescription(sp2.Description);
                var fabric = specs.FirstOrDefault(s => s.Label == "Fabric")?.Value ?? "Premium fabric";
                specs.Add(new ProductSpec { Label = "Fit", Value = "Regular fit" });
                specs.Add(new ProductSpec { Label = "Closure", Value = "Premium snap buttons" });

                var garment = SKColor.Parse(hex);
                var full = await media.SaveBytesAsync(PlaceholderArt.Product(garment, PlaceholderArt.Garment.Panjabi, 0, sp2.LegacyId), $"{Text.Slugify(title)}-1.webp", "products");
                var detail = await media.SaveBytesAsync(PlaceholderArt.Product(garment, PlaceholderArt.Garment.Panjabi, 1, sp2.LegacyId), $"{Text.Slugify(title)}-2.webp", "products");

                var name = sp2.Category.Equals("Panjabi", StringComparison.OrdinalIgnoreCase) ? $"{title} Panjabi" : title;
                var product = new Product
                {
                    Name = name,
                    Slug = Text.Slugify(name),
                    Sku = sku,
                    ShortDescription = $"{fabric} Panjabi with premium snap buttons — soft, breathable and made for Bangladeshi weather.",
                    Description = Text.PlainToHtml(body),
                    Price = sp2.Price,
                    SalePrice = sp2.SalePrice > 0 && sp2.SalePrice < sp2.Price ? sp2.SalePrice : null,
                    CostPrice = sp2.CostPrice,
                    CategoryId = sp2.Category.Equals("T-Shirt", StringComparison.OrdinalIgnoreCase) ? tee.Id : panjabi.Id,
                    Gender = "men",
                    Tags = string.Join(",", new[] { "panjabi", fabric.ToLowerInvariant(), colorName.ToLowerInvariant(), "men" }.Distinct()),
                    Status = ProductStatus.Active,
                    IsFeatured = sp2.LegacyId >= 14,
                    ManualStockOut = sp2.ManualStockOut,
                    Specs = specs,
                    CreatedAt = DateTime.UtcNow.AddDays(-((16 - sp2.LegacyId) * 6 + 2)),
                    Images =
                    [
                        new ProductImage { Url = full.Url, ThumbUrl = full.ThumbUrl, Alt = name, ColorId = color.Id, SortOrder = 0 },
                        new ProductImage { Url = detail.Url, ThumbUrl = detail.ThumbUrl, Alt = $"{name} — collar detail", ColorId = color.Id, SortOrder = 1 },
                    ],
                    Variants = sp2.Sizes.Select(s => new ProductVariant
                    {
                        ColorId = color.Id,
                        SizeId = sizes.First(z => z.Name == s.Size).Id,
                        Sku = sku is null ? null : $"{sku}-{s.Size}",
                        Stock = s.Stock,
                    }).ToList(),
                };
                product.UpdatedAt = product.CreatedAt;
                db.Products.Add(product);
                await db.SaveChangesAsync();
                foreach (var v in product.Variants.Where(v => v.Stock > 0))
                    db.StockMovements.Add(new StockMovement { VariantId = v.Id, ProductId = product.Id, Change = v.Stock, StockAfter = v.Stock, Reason = "restock", Note = "Opening stock", ActorName = "system" });
                order++;
            }
            await db.SaveChangesAsync();
            await StockTools.RecomputeTotalsAsync(db, await db.Products.Select(p => p.Id).ToListAsync());
            logger.LogInformation("Seeded {Count} products.", order);
        }

        // Delivery areas (same as the original site)
        db.ShippingZones.AddRange(
            new ShippingZone { Name = "Inside Dhaka", Description = "Dhaka city", Rate = 70, EstimatedDays = "1–2 days", SortOrder = 0 },
            new ShippingZone { Name = "Dhaka Sub Area", Description = "Ashulia, Dhamrai, Dohar, Hemayetpur, Keraniganj, Nawabganj, Savar", Rate = 110, EstimatedDays = "2–3 days", SortOrder = 1 },
            new ShippingZone { Name = "Outside Dhaka", Description = "All other districts", Rate = 130, EstimatedDays = "3–5 days", SortOrder = 2 });

        // Banners
        var hero1 = await media.SaveBytesAsync(PlaceholderArt.Hero(0), "hero-sakura.webp", "banners");
        var hero2 = await media.SaveBytesAsync(PlaceholderArt.Hero(1), "hero-festive.webp", "banners");
        var promo = await media.SaveBytesAsync(PlaceholderArt.Promo(), "promo-sale.webp", "banners");
        db.Banners.AddRange(
            new Banner
            {
                Eyebrow = "New season · 2026", Title = "Elegance, woven with tradition",
                Subtitle = "Premium Panjabi in breathable bamboo viscose and flex cotton — made for every celebration.",
                CtaLabel = "Explore collection", CtaLink = "/shop", ImageUrl = hero1.Url, Align = "left", Theme = "dark", Placement = "hero", SortOrder = 0,
            },
            new Banner
            {
                Eyebrow = "The festive edit", Title = "Dressed for the moments that matter",
                Subtitle = "Clean cuts, rich colours and premium snap buttons.",
                CtaLabel = "Shop Panjabi", CtaLink = "/category/panjabi", ImageUrl = hero2.Url, Align = "center", Theme = "light", Placement = "hero", SortOrder = 1,
            },
            new Banner
            {
                Eyebrow = "Limited offer", Title = "Up to 16% off premium Panjabi",
                Subtitle = "Selected styles, while stocks last.",
                CtaLabel = "Shop the sale", CtaLink = "/shop?onSale=true", ImageUrl = promo.Url, Align = "left", Theme = "light", Placement = "promo", SortOrder = 0,
            });

        db.Pages.AddRange(DefaultPages());
        db.Coupons.Add(new Coupon
        {
            Code = "WELCOME10", Description = "10% off your first order (max ৳300). Switched off until you enable it.",
            Type = CouponType.Percent, Value = 10, MinOrderAmount = 1500, MaxDiscount = 300, PerCustomerLimit = 1, IsActive = false,
        });
        await db.SaveChangesAsync();

        // Branding assets
        var favicon = await media.SaveRawAsync(PlaceholderArt.Favicon(), "png", "image/png", "favicon.png", "branding", 256, 256);
        var social = await media.SaveRawAsync(PlaceholderArt.SocialCard("Core X", "Premium Panjabi & menswear · Bangladesh"), "jpg", "image/jpeg", "social-card.jpg", "branding", 1200, 630);
        var story = await media.SaveBytesAsync(PlaceholderArt.Story(), "story.webp", "content");

        var general = await settings.GetAsync<GeneralSettings>();
        general.FaviconUrl = favicon.Url;
        await settings.SaveAsync(general);
        var seo = await settings.GetAsync<SeoSettings>();
        seo.OgImageUrl = social.Url;
        await settings.SaveAsync(seo);
        var home = await settings.GetAsync<HomepageSettings>();
        foreach (var s in home.Sections.Where(s => s.Type == "story")) s.ImageUrl = story.Url;
        await settings.SaveAsync(home);

        logger.LogInformation("Starter catalog ready.");
    }

    private static async Task SeedAdminAsync(AppDbContext db, IConfiguration config, ILogger logger)
    {
        if (await db.Users.AnyAsync(u => u.Role == Roles.Admin)) return;
        var email = (config["Seed:AdminEmail"] is { Length: > 0 } e ? e : "admin@corex.local").Trim().ToLowerInvariant();
        var password = config["Seed:AdminPassword"];
        var generated = string.IsNullOrWhiteSpace(password);
        if (generated) password = Text.RandomToken(12);

        var admin = await db.Users.FirstOrDefaultAsync(u => u.Email == email);
        if (admin is null)
        {
            admin = new User { Email = email, Name = config["Seed:AdminName"] is { Length: > 0 } n ? n : "Store Admin" };
            db.Users.Add(admin);
        }
        admin.Role = Roles.Admin;
        admin.IsActive = true;
        admin.PasswordHash = AuthService.Hash(admin, password!);
        await db.SaveChangesAsync();

        if (generated)
            logger.LogWarning("Created admin account {Email} with generated password: {Password} — sign in at /admin and change it.", email, password);
        else
            logger.LogInformation("Created admin account {Email} (password from configuration).", email);
    }

    internal static (string Title, string? Sku) SplitName(string name)
    {
        var m = NameWithCode().Match(name);
        return m.Success ? (m.Groups[1].Value.Trim(), m.Groups[2].Value.Trim().ToUpperInvariant()) : (name.Trim(), null);
    }

    internal static (string Name, string Hex) ColorFor(string title) => title.ToLowerInvariant() switch
    {
        var t when t.Contains("off-white") => ("Off-White", "#F3EEE3"),
        var t when t.Contains("solid white") || t == "white" => ("White", "#FAFAF7"),
        var t when t.Contains("maroon") => ("Maroon", "#6E1A26"),
        var t when t.Contains("ivory") => ("Ivory", "#EFE6D2"),
        var t when t.Contains("black") => ("Black", "#1F1F22"),
        var t when t.Contains("mauve") => ("Dusty Mauve", "#B38B91"),
        var t when t.Contains("olive") => ("Dusky Olive", "#6B6A45"),
        var t when t.Contains("cool grey") => ("Cool Grey", "#7D8A96"),
        var t when t.Contains("grey") || t.Contains("gray") => ("Grey", "#8E9196"),
        _ => (title, "#9A8F8A"),
    };

    /// <summary>Pulls "Fabric : X" / "Color : Y" lines out of the legacy description into specs.</summary>
    internal static (List<ProductSpec> Specs, string Body) ParseDescription(string description)
    {
        var specs = new List<ProductSpec>();
        var body = new List<string>();
        foreach (var raw in description.Replace("\r\n", "\n").Split('\n'))
        {
            var m = SpecLine().Match(raw.Trim());
            if (m.Success && specs.Count < 4)
            {
                var label = m.Groups[1].Value.Equals("colour", StringComparison.OrdinalIgnoreCase) ? "Color" : Capitalize(m.Groups[1].Value);
                specs.Add(new ProductSpec { Label = label, Value = m.Groups[2].Value.Trim().TrimEnd(',') });
            }
            else body.Add(raw.TrimEnd());
        }
        return (specs, string.Join("\n", body).Trim());
    }

    private static string Capitalize(string s) => s.Length == 0 ? s : char.ToUpperInvariant(s[0]) + s[1..].ToLowerInvariant();

    [GeneratedRegex(@"^(.*?)\s*\(\s*([A-Za-z0-9-]+)\s*\)\s*$")] private static partial Regex NameWithCode();
    [GeneratedRegex(@"^(Fabric|Color|Colour)\s*:\s*(.+)$", RegexOptions.IgnoreCase)] private static partial Regex SpecLine();

    private static IEnumerable<Page> DefaultPages() =>
    [
        new()
        {
            Title = "About Core X", Slug = "about", SeoDescription = "The story behind Core X Apparels — premium Panjabi and menswear crafted in Bangladesh.",
            Content = """
                <h2>Redefining everyday elegance</h2>
                <p>Core X Apparels began in Dhaka with a simple belief: the clothes you wear to life's moments — Jummah, Eid, weddings, a quiet family dinner — should feel as special as the moments themselves.</p>
                <p>We source premium fabrics such as bamboo viscose and flex cotton, cut them for a clean, modern fit and finish every piece with details you can feel, from premium snap buttons to neat, durable seams.</p>
                <h3>What we stand for</h3>
                <ul><li><strong>Comfort first</strong> — breathable fabrics chosen for Bangladeshi weather.</li><li><strong>Honest prices</strong> — premium quality without the premium mark-up.</li><li><strong>Care in every detail</strong> — every order is checked and packed by hand.</li></ul>
                <p>Thank you for being part of the Core X story. 🌸</p>
                """,
        },
        new()
        {
            Title = "Shipping Information", Slug = "shipping", SeoDescription = "Delivery areas, charges and timelines for Core X orders across Bangladesh.",
            Content = """
                <h2>Delivery across Bangladesh</h2>
                <p>We deliver to all 64 districts through trusted courier partners. The exact delivery charge for your area is shown at checkout.</p>
                <table><thead><tr><th>Area</th><th>Charge</th><th>Estimated time</th></tr></thead><tbody>
                <tr><td>Inside Dhaka</td><td>৳70</td><td>1–2 working days</td></tr>
                <tr><td>Dhaka Sub Area (Ashulia, Dhamrai, Dohar, Hemayetpur, Keraniganj, Nawabganj, Savar)</td><td>৳110</td><td>2–3 working days</td></tr>
                <tr><td>Outside Dhaka</td><td>৳130</td><td>3–5 working days</td></tr>
                </tbody></table>
                <h3>Cash on delivery</h3>
                <p>Pay in cash when your parcel arrives. Please check your parcel in front of the delivery person.</p>
                <h3>Order confirmation</h3>
                <p>After you order, our team calls to confirm the details before dispatch. You can follow every step on the <a href="/track-order">Track Order</a> page.</p>
                """,
        },
        new()
        {
            Title = "Returns & Exchanges", Slug = "returns", SeoDescription = "Easy 7-day exchange policy for Core X orders.",
            Content = """
                <h2>Easy 7-day exchange</h2>
                <p>Need a different size? You can request an exchange within <strong>7 days</strong> of delivery.</p>
                <h3>Eligibility</h3>
                <ul><li>The item is unused, unwashed and in its original condition.</li><li>Tags and packaging are intact.</li><li>You have your order number.</li></ul>
                <h3>How to request an exchange</h3>
                <ol><li>Message us on WhatsApp or Facebook with your order number.</li><li>We confirm availability of the size you need.</li><li>Our courier collects the item and delivers the replacement.</li></ol>
                <p>A delivery charge may apply to exchanges unless the item was faulty or we sent the wrong product.</p>
                """,
        },
        new()
        {
            Title = "Size Guide", Slug = "size-guide", SeoDescription = "Find your perfect Panjabi size with the Core X size chart.",
            Content = """
                <h2>Find your perfect fit</h2>
                <p>All measurements are of the garment laid flat, in inches (±0.5").</p>
                <table><thead><tr><th>Size</th><th>Chest</th><th>Length</th><th>Sleeve</th><th>Shoulder</th></tr></thead><tbody>
                <tr><td>M</td><td>40</td><td>42</td><td>24</td><td>17.5</td></tr>
                <tr><td>L</td><td>42</td><td>43</td><td>24.5</td><td>18</td></tr>
                <tr><td>XL</td><td>44</td><td>44</td><td>25</td><td>18.5</td></tr>
                <tr><td>XXL</td><td>46</td><td>45</td><td>25.5</td><td>19</td></tr>
                </tbody></table>
                <h3>How to measure</h3>
                <ul><li><strong>Chest:</strong> around the fullest part of your chest, under the arms.</li><li><strong>Length:</strong> from the highest point of the shoulder down to where you want the hem.</li><li><strong>Sleeve:</strong> from the shoulder seam to the wrist.</li></ul>
                <p>Between two sizes? Choose the larger one for a relaxed, comfortable fit.</p>
                """,
        },
        new()
        {
            Title = "Frequently Asked Questions", Slug = "faq", SeoDescription = "Answers to common questions about ordering from Core X.",
            Content = """
                <h3>How do I place an order?</h3><p>Choose your size, add the item to your cart and check out. You don't need an account — just your name, phone number and address.</p>
                <h3>Which payment methods do you accept?</h3><p>Cash on delivery everywhere in Bangladesh. Where enabled, you can also pay in advance with bKash, Nagad or Rocket.</p>
                <h3>How long does delivery take?</h3><p>Usually 1–2 working days inside Dhaka and 3–5 working days elsewhere.</p>
                <h3>Can I change or cancel my order?</h3><p>Yes — while it's still pending you can cancel it from your account or contact us and we'll help.</p>
                <h3>Do the colours look exactly like the photos?</h3><p>We photograph every product carefully, but lighting and screen settings can make colours look slightly different.</p>
                """,
        },
        new()
        {
            Title = "Privacy Policy", Slug = "privacy-policy", SeoDescription = "How Core X collects and protects your personal information.",
            Content = """
                <h2>Your privacy matters</h2>
                <p>We collect only the information needed to process your orders and improve your shopping experience: your name, phone number, delivery address and (optionally) your email.</p>
                <h3>How we use your information</h3>
                <ul><li>To confirm, deliver and support your orders.</li><li>To send order updates and, if you subscribe, news about new collections.</li><li>To understand how our website is used so we can improve it.</li></ul>
                <h3>Sharing</h3><p>We share delivery details only with our courier partners to deliver your parcel. We never sell your personal data.</p>
                <h3>Your choices</h3><p>You can update your details from your account or ask us to delete them at any time by contacting us.</p>
                """,
        },
        new()
        {
            Title = "Terms & Conditions", Slug = "terms", SeoDescription = "Terms and conditions for shopping with Core X.",
            Content = """
                <h2>Terms & conditions</h2>
                <p>By placing an order on this website you agree to the following terms.</p>
                <ul><li>All prices are in Bangladeshi Taka (BDT) and include applicable taxes.</li><li>Orders are confirmed by phone before dispatch; we may cancel orders we cannot verify.</li><li>Product availability and prices may change without notice.</li><li>Exchanges follow our <a href="/pages/returns">Returns &amp; Exchanges</a> policy.</li></ul>
                <p>If you have any questions, please <a href="/contact">contact us</a>.</p>
                """,
        },
    ];
}
