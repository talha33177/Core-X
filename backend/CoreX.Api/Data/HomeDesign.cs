using CoreX.Api.Services;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Data;

/// <summary>
/// Dresses the homepage with the store's real photos: theme, hero collage, close-up tiles and section order.
/// Runs at the end of the legacy import, or on its own with: dotnet run -- apply-home-design
/// It replaces the hero and details banners, so it is for setting up a store rather than for routine use.
/// </summary>
public static class HomeDesign
{
    private const string Folder = "/uploads/legacy/images/";

    /// <summary>
    /// The first two are the tall hero photos and the third is the small close-up, which carries the words.
    /// All are products the old site had in stock: the homepage shouldn't open on something nobody can buy.
    /// </summary>
    private static readonly string[] HeroPhotos =
    [
        "b9050ae0-3715-486f-b242-e99b3ea7ef94", // Dusty Mauve, worn
        "5211cf9a-31ff-45ac-ad1b-588694fe02ee", // Cool Grey, worn
        "c3a2c2dd-8333-4297-ac84-8d4e444f3699", // Dusky Olive, close-up of a metal button
    ];

    private static readonly (string File, string Caption)[] DetailPhotos =
    [
        ("8ae27490-001f-4f07-a73d-ab0109f92aa1", "Braided placket"),     // Dusty Mauve
        ("1fdd5102-3eb3-409b-9722-b6b25f4c1bfe", "Embroidered cuff"),    // Grey
        ("e5ef5c8d-7b03-4b45-a8a7-15e9f0956e2f", "Leaf-pattern weave"),  // Dusky Olive
        ("06540ef3-03c8-4548-8038-ffbf48e61fa5", "Engraved button"),     // Cool Grey
    ];

    private const string StoryPhoto = "8549aef7-f767-4437-860b-7c3403d646b6"; // Ivory, embroidered cuff

    /// <summary>Boxed product shots stay in the gallery but last, so a card's hover photo shows the fabric instead.</summary>
    private static readonly string[] BoxShots =
    [
        "0b74b6bb-ea91-4195-a8e2-5331a47638c4",
        "046d0188-6c42-4397-ba01-c343e7f72892",
        "8516836f-ada9-4471-8c47-906ff8dc657b",
        "ae7ad1d8-3ced-40e9-b2da-d21aeec31c6f",
        "dcb07314-cba4-4f51-8750-fca30d58452f",
    ];

    private static string Url(string file) => $"{Folder}{file}.webp";

    public static async Task ApplyAsync(AppDbContext db, SettingsService settings, CancellationToken ct = default)
    {
        var theme = await settings.GetAsync<ThemeSettings>(ct);
        theme.ProductImageRatio = "3:4";
        theme.Radius = "soft";
        theme.HeadingFont = "Instrument Serif";
        theme.BodyFont = "Instrument Sans";
        theme.Petals = "light";
        await settings.SaveAsync(theme, ct);

        // Each photo's link opens the product it belongs to.
        var wanted = HeroPhotos.Concat(DetailPhotos.Select(d => d.File)).Select(Url).ToList();
        var owners = await db.ProductImages.AsNoTracking()
            .Where(i => wanted.Contains(i.Url))
            .Select(i => new { i.Url, i.Product.Slug })
            .ToDictionaryAsync(i => i.Url, i => i.Slug, ct);
        string LinkFor(string file) => owners.TryGetValue(Url(file), out var slug)
            ? $"/product/{slug}"
            : throw new InvalidOperationException($"Homepage photo {file} is not attached to a product.");

        db.Banners.RemoveRange(await db.Banners.Where(b => b.Placement == "hero" || b.Placement == "details").ToListAsync(ct));

        db.Banners.Add(new Banner { ImageUrl = Url(HeroPhotos[0]), CtaLink = LinkFor(HeroPhotos[0]), Placement = "hero", SortOrder = 0 });
        db.Banners.Add(new Banner { ImageUrl = Url(HeroPhotos[1]), CtaLink = LinkFor(HeroPhotos[1]), Placement = "hero", SortOrder = 1 });
        db.Banners.Add(new Banner
        {
            ImageUrl = Url(HeroPhotos[2]), Placement = "hero", SortOrder = 2,
            Eyebrow = "New season 2026",
            Title = "Elegance, woven with tradition",
            Subtitle = "Premium Panjabi in breathable bamboo viscose and flex cotton, made for every celebration.",
            CtaLabel = "Explore the collection",
            CtaLink = "/shop",
        });
        for (var i = 0; i < DetailPhotos.Length; i++)
        {
            db.Banners.Add(new Banner { ImageUrl = Url(DetailPhotos[i].File), Title = DetailPhotos[i].Caption, CtaLink = LinkFor(DetailPhotos[i].File), Placement = "details", SortOrder = i });
        }

        var boxes = BoxShots.Select(Url).ToList();
        var boxPhotos = await db.ProductImages.Where(i => boxes.Contains(i.Url)).ToListAsync(ct);
        foreach (var photo in boxPhotos)
        {
            var last = await db.ProductImages.Where(i => i.ProductId == photo.ProductId && i.Id != photo.Id).MaxAsync(i => (int?)i.SortOrder, ct) ?? 0;
            photo.SortOrder = Math.Max(photo.SortOrder, last + 1);
        }

        await db.SaveChangesAsync(ct);

        var home = await settings.GetAsync<HomepageSettings>(ct);
        foreach (var story in home.Sections.Where(s => s.Type == "story")) story.ImageUrl = Url(StoryPhoto);
        // The old covers are only 338px tall, too soft for this layout. They stay in Banners, ready to switch back on.
        foreach (var promo in home.Sections.Where(s => s.Type == "promo")) promo.Enabled = false;
        if (home.Sections.All(s => s.Type != "details")) home.Sections.Add(HomepageSettings.DetailsSection());

        string[] order = ["hero", "usp", "new", "details", "best", "categories", "story", "reviews", "newsletter", "promo"];
        home.Sections = home.Sections
            .OrderBy(s => Array.IndexOf(order, s.Id) is var at && at >= 0 ? at : order.Length)
            .ToList();
        await settings.SaveAsync(home, ct);
    }
}
