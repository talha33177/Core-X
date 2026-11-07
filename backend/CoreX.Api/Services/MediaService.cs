using System.Text;
using System.Text.RegularExpressions;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;

namespace CoreX.Api.Services;

public sealed class StoragePaths
{
    public StoragePaths(IConfiguration config, IWebHostEnvironment env)
    {
        var root = config["Storage:Root"];
        Root = string.IsNullOrWhiteSpace(root) ? Path.Combine(env.ContentRootPath, "storage") : Path.GetFullPath(root);
        Uploads = Path.Combine(Root, "uploads");
        Keys = Path.Combine(Root, "keys");
        Directory.CreateDirectory(Uploads);
        Directory.CreateDirectory(Keys);
    }

    public string Root { get; }
    public string Uploads { get; }
    public string Keys { get; }
}

public sealed partial class MediaService(AppDbContext db, StoragePaths paths)
{
    public const long MaxBytes = 15 * 1024 * 1024;
    public static readonly string[] Folders = ["products", "categories", "banners", "branding", "content", "general"];

    // Branding (logos/favicons) is stored as PNG so it also renders in email clients without WebP support.
    private static readonly Dictionary<string, (int Max, int? Thumb, bool Png)> Profiles = new()
    {
        ["products"] = (1600, 960, false), // Thumbnails fill tall cards at up to about 480px wide on high-density screens.
        ["categories"] = (1400, 640, false),
        ["banners"] = (2400, 960, false),
        ["branding"] = (1200, null, true),
        ["content"] = (1800, 640, false),
        ["general"] = (2000, 640, false),
    };

    public async Task<MediaFile> SaveUploadAsync(IFormFile file, string folder, CancellationToken ct = default)
    {
        if (file.Length == 0) throw new AppException("The file is empty.");
        if (file.Length > MaxBytes) throw new AppException("Images must be 15 MB or smaller.");
        await using var stream = file.OpenReadStream();
        using var ms = new MemoryStream();
        await stream.CopyToAsync(ms, ct);
        return await SaveBytesAsync(ms.ToArray(), file.FileName, folder, ct);
    }

    public async Task<MediaFile> SaveBytesAsync(byte[] bytes, string originalName, string folder, CancellationToken ct = default)
    {
        folder = Folders.Contains(folder) ? folder : "general";
        var kind = Sniff(bytes);
        var id = Guid.NewGuid().ToString("N");
        var relDir = $"{folder}/{DateTime.UtcNow:yyyy}/{DateTime.UtcNow:MM}";
        Directory.CreateDirectory(Path.Combine(paths.Uploads, relDir));

        var media = new MediaFile
        {
            FileName = Text.Truncate(Path.GetFileName(originalName), 250),
            Folder = folder,
        };

        switch (kind)
        {
            case ImageKind.Raster:
            {
                var (max, thumb, png) = Profiles[folder];
                var processed = Process(bytes, max, thumb, png);
                var name = $"{relDir}/{id}.{(png ? "png" : "webp")}";
                await File.WriteAllBytesAsync(Abs(name), processed.Full, ct);
                media.Url = "/uploads/" + name;
                media.ContentType = png ? "image/png" : "image/webp";
                media.SizeBytes = processed.Full.LongLength;
                media.Width = processed.Width;
                media.Height = processed.Height;
                if (processed.Thumb is not null)
                {
                    var thumbName = $"{relDir}/{id}_t.webp";
                    await File.WriteAllBytesAsync(Abs(thumbName), processed.Thumb, ct);
                    media.ThumbUrl = "/uploads/" + thumbName;
                }
                break;
            }
            case ImageKind.Gif or ImageKind.Ico:
            {
                var ext = kind == ImageKind.Gif ? "gif" : "ico";
                var name = $"{relDir}/{id}.{ext}";
                await File.WriteAllBytesAsync(Abs(name), bytes, ct);
                media.Url = "/uploads/" + name;
                media.ContentType = kind == ImageKind.Gif ? "image/gif" : "image/x-icon";
                media.SizeBytes = bytes.LongLength;
                break;
            }
            case ImageKind.Svg:
            {
                var clean = SanitizeSvg(Encoding.UTF8.GetString(bytes));
                var name = $"{relDir}/{id}.svg";
                await File.WriteAllTextAsync(Abs(name), clean, ct);
                media.Url = "/uploads/" + name;
                media.ContentType = "image/svg+xml";
                media.SizeBytes = Encoding.UTF8.GetByteCount(clean);
                break;
            }
            default:
                throw new AppException("Unsupported file. Upload a JPG, PNG, WebP, GIF, SVG or ICO image.");
        }

        db.MediaFiles.Add(media);
        await db.SaveChangesAsync(ct);
        return media;
    }

    /// <summary>Stores already-encoded bytes untouched (used for generated PNG/JPEG assets).</summary>
    public async Task<MediaFile> SaveRawAsync(byte[] bytes, string extension, string contentType, string fileName, string folder, int? width, int? height, CancellationToken ct = default)
    {
        folder = Folders.Contains(folder) ? folder : "general";
        var relDir = $"{folder}/{DateTime.UtcNow:yyyy}/{DateTime.UtcNow:MM}";
        Directory.CreateDirectory(Path.Combine(paths.Uploads, relDir));
        var name = $"{relDir}/{Guid.NewGuid():N}.{extension}";
        await File.WriteAllBytesAsync(Abs(name), bytes, ct);
        var media = new MediaFile
        {
            Url = "/uploads/" + name, FileName = fileName, Folder = folder, ContentType = contentType,
            SizeBytes = bytes.LongLength, Width = width, Height = height,
        };
        db.MediaFiles.Add(media);
        await db.SaveChangesAsync(ct);
        return media;
    }

    /// <summary>
    /// Stores an existing image byte-for-byte under /uploads/legacy/ (never re-encoded, so no quality is lost) and adds
    /// a WebP thumbnail where one is useful. Safe to repeat: the URL comes from the file name, so a re-run reuses the row.
    /// </summary>
    public async Task<MediaFile> ImportFileAsync(string sourcePath, string relativeName, string folder, CancellationToken ct = default)
    {
        var url = "/uploads/legacy/" + relativeName;
        var bytes = await File.ReadAllBytesAsync(sourcePath, ct);
        var target = Abs("legacy/" + relativeName);
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        await File.WriteAllBytesAsync(target, bytes, ct);

        var row = db.MediaFiles.Local.FirstOrDefault(m => m.Url == url) ?? await db.MediaFiles.FirstOrDefaultAsync(m => m.Url == url, ct);
        if (row is not null) return row;

        using var data = SKData.CreateCopy(bytes);
        using var codec = SKCodec.Create(data) ?? throw new AppException($"{relativeName} is not a readable image.");
        using var decoded = SKBitmap.Decode(codec) ?? throw new AppException($"{relativeName} could not be decoded.");
        var media = new MediaFile
        {
            Url = url,
            FileName = Text.Truncate(Path.GetFileName(sourcePath), 250),
            Folder = Folders.Contains(folder) ? folder : "general",
            ContentType = Path.GetExtension(sourcePath).ToLowerInvariant() switch { ".png" => "image/png", ".jpg" or ".jpeg" => "image/jpeg", _ => "image/webp" },
            SizeBytes = bytes.LongLength,
            Width = decoded.Width,
            Height = decoded.Height,
        };
        if (Profiles[media.Folder].Thumb is int thumb && Math.Max(decoded.Width, decoded.Height) > thumb)
        {
            var thumbName = Path.ChangeExtension(relativeName, null) + "_t.webp";
            await File.WriteAllBytesAsync(Abs("legacy/" + thumbName), Encode(decoded, thumb, false, out _, out _), ct);
            media.ThumbUrl = "/uploads/legacy/" + thumbName;
        }
        db.MediaFiles.Add(media);
        await db.SaveChangesAsync(ct);
        return media;
    }

    /// <summary>
    /// JPEG rendition (max 1200px) of an uploaded image for social previews; WebP support among
    /// link-preview crawlers is inconsistent. Cached on disk.
    /// </summary>
    public async Task<string?> SocialJpegAsync(string url, CancellationToken ct = default)
    {
        var source = ResolveLocal(url);
        if (source is null || !File.Exists(source)) return null;
        var cacheDir = Path.Combine(paths.Root, "cache", "og");
        Directory.CreateDirectory(cacheDir);
        var target = Path.Combine(cacheDir, Text.Sha256(url + File.GetLastWriteTimeUtc(source).Ticks)[..32] + ".jpg");
        if (File.Exists(target)) return target;
        if (source.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase)) return source;

        var bytes = await File.ReadAllBytesAsync(source, ct);
        using var data = SKData.CreateCopy(bytes);
        using var codec = SKCodec.Create(data);
        if (codec is null) return null;
        using var decoded = SKBitmap.Decode(codec);
        if (decoded is null) return null;
        var scale = Math.Min(1d, 1200d / Math.Max(decoded.Width, decoded.Height));
        var info = new SKImageInfo(Math.Max(1, (int)(decoded.Width * scale)), Math.Max(1, (int)(decoded.Height * scale)), SKColorType.Rgba8888, SKAlphaType.Opaque);
        using var surface = new SKBitmap(info);
        using (var canvas = new SKCanvas(surface))
        {
            canvas.Clear(SKColors.White);
            using var image = SKImage.FromBitmap(decoded);
            canvas.DrawImage(image, new SKRect(0, 0, info.Width, info.Height), new SKSamplingOptions(SKCubicResampler.Mitchell));
        }
        await File.WriteAllBytesAsync(target, EncodeImage(surface, SKEncodedImageFormat.Jpeg, 85), ct);
        return target;
    }

    public async Task DeleteAsync(MediaFile media, CancellationToken ct = default)
    {
        foreach (var url in new[] { media.Url, media.ThumbUrl })
        {
            var path = ResolveLocal(url);
            if (path is not null && File.Exists(path)) File.Delete(path);
        }
        db.MediaFiles.Remove(media);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Maps a /uploads/... URL to a file path inside the uploads folder (null if outside it).</summary>
    public string? ResolveLocal(string? url)
    {
        if (string.IsNullOrEmpty(url) || !url.StartsWith("/uploads/")) return null;
        var full = Path.GetFullPath(Path.Combine(paths.Uploads, url["/uploads/".Length..]));
        return full.StartsWith(paths.Uploads, StringComparison.OrdinalIgnoreCase) ? full : null;
    }

    private string Abs(string rel) => Path.Combine(paths.Uploads, rel);

    // ───────────── image processing ─────────────

    private sealed record Processed(byte[] Full, int Width, int Height, byte[]? Thumb);

    private static Processed Process(byte[] input, int maxDim, int? thumbDim, bool png)
    {
        using var data = SKData.CreateCopy(input);
        using var codec = SKCodec.Create(data) ?? throw new AppException("This image could not be read. Try exporting it as JPG or PNG.");
        var origin = codec.EncodedOrigin;
        using var decoded = SKBitmap.Decode(codec) ?? throw new AppException("This image could not be decoded.");
        using var oriented = Orient(decoded, origin);
        var source = oriented ?? decoded;

        var full = Encode(source, maxDim, png, out var w, out var h);
        byte[]? thumb = null;
        if (thumbDim is int t && Math.Max(source.Width, source.Height) > t)
            thumb = Encode(source, t, png, out _, out _);
        return new Processed(full, w, h, thumb);
    }

    public static byte[] EncodeImage(SKBitmap bitmap, SKEncodedImageFormat format = SKEncodedImageFormat.Webp, int quality = 82)
    {
        using var image = SKImage.FromBitmap(bitmap);
        using var encoded = image.Encode(format, quality);
        return encoded.ToArray();
    }

    private static byte[] Encode(SKBitmap source, int maxDim, bool png, out int width, out int height)
    {
        var format = png ? SKEncodedImageFormat.Png : SKEncodedImageFormat.Webp;
        var scale = Math.Min(1d, maxDim / (double)Math.Max(source.Width, source.Height));
        width = Math.Max(1, (int)Math.Round(source.Width * scale));
        height = Math.Max(1, (int)Math.Round(source.Height * scale));
        if (scale >= 0.999) return EncodeImage(source, format, png ? 100 : 82);

        var info = new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Premul);
        using var resized = source.Resize(info, new SKSamplingOptions(SKCubicResampler.Mitchell))
                            ?? throw new AppException("Image resize failed.");
        return EncodeImage(resized, format, png ? 100 : 82);
    }

    /// <summary>Applies the EXIF orientation so phone photos are stored upright. Returns null if no change is needed.</summary>
    private static SKBitmap? Orient(SKBitmap src, SKEncodedOrigin origin)
    {
        if (origin is SKEncodedOrigin.TopLeft) return null;
        float w = src.Width, h = src.Height;
        var swap = origin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;
        var dst = new SKBitmap(swap ? src.Height : src.Width, swap ? src.Width : src.Height, src.ColorType, src.AlphaType);
        using var canvas = new SKCanvas(dst);
        switch (origin)
        {
            case SKEncodedOrigin.TopRight: canvas.Translate(w, 0); canvas.Scale(-1, 1); break;
            case SKEncodedOrigin.BottomRight: canvas.Translate(w, h); canvas.RotateDegrees(180); break;
            case SKEncodedOrigin.BottomLeft: canvas.Translate(0, h); canvas.Scale(1, -1); break;
            case SKEncodedOrigin.LeftTop: canvas.RotateDegrees(90); canvas.Scale(1, -1); break;
            case SKEncodedOrigin.RightTop: canvas.Translate(h, 0); canvas.RotateDegrees(90); break;
            case SKEncodedOrigin.RightBottom: canvas.Translate(h, w); canvas.RotateDegrees(90); canvas.Scale(-1, 1); break;
            case SKEncodedOrigin.LeftBottom: canvas.Translate(0, w); canvas.RotateDegrees(270); break;
        }
        canvas.DrawBitmap(src, 0, 0, new SKSamplingOptions(SKFilterMode.Nearest), null);
        return dst;
    }

    // ───────────── type sniffing & SVG hygiene ─────────────

    private enum ImageKind { Unknown, Raster, Gif, Svg, Ico }

    private static ImageKind Sniff(byte[] b)
    {
        if (b.Length < 12) return ImageKind.Unknown;
        if (b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return ImageKind.Raster;                       // JPEG
        if (b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47) return ImageKind.Raster;       // PNG
        if (b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return ImageKind.Raster;
        if (b[0] == 'B' && b[1] == 'M') return ImageKind.Raster;                                         // BMP
        if (b[0] == 'G' && b[1] == 'I' && b[2] == 'F') return ImageKind.Gif;
        if (b[0] == 0 && b[1] == 0 && b[2] == 1 && b[3] == 0) return ImageKind.Ico;
        var head = Encoding.UTF8.GetString(b, 0, Math.Min(b.Length, 1024)).TrimStart('﻿', ' ', '\r', '\n', '\t');
        if (head.StartsWith("<svg", StringComparison.OrdinalIgnoreCase) ||
            (head.StartsWith("<?xml", StringComparison.OrdinalIgnoreCase) && head.Contains("<svg", StringComparison.OrdinalIgnoreCase)))
            return ImageKind.Svg;
        return ImageKind.Unknown;
    }

    private static string SanitizeSvg(string svg)
    {
        svg = SvgScript().Replace(svg, "");
        svg = SvgForeign().Replace(svg, "");
        svg = SvgEvents().Replace(svg, "");
        svg = SvgJsHref().Replace(svg, "");
        return svg;
    }

    [GeneratedRegex(@"<script[\s\S]*?</script\s*>|<script[^>]*/>", RegexOptions.IgnoreCase)] private static partial Regex SvgScript();
    [GeneratedRegex(@"<foreignObject[\s\S]*?</foreignObject\s*>", RegexOptions.IgnoreCase)] private static partial Regex SvgForeign();
    [GeneratedRegex(@"\son\w+\s*=\s*(""[^""]*""|'[^']*'|[^\s>]+)", RegexOptions.IgnoreCase)] private static partial Regex SvgEvents();
    [GeneratedRegex(@"(xlink:)?href\s*=\s*(""\s*javascript:[^""]*""|'\s*javascript:[^']*')", RegexOptions.IgnoreCase)] private static partial Regex SvgJsHref();
}

public sealed class HtmlCleaner
{
    private readonly Ganss.Xss.HtmlSanitizer _sanitizer;

    public HtmlCleaner()
    {
        _sanitizer = new Ganss.Xss.HtmlSanitizer();
        _sanitizer.AllowedAttributes.Add("target");
        _sanitizer.AllowedAttributes.Add("rel");
        _sanitizer.AllowedSchemes.Add("mailto");
        _sanitizer.AllowedSchemes.Add("tel");
        _sanitizer.AllowedCssProperties.Clear();
        _sanitizer.AllowedCssProperties.Add("text-align");
    }

    public string? Clean(string? html) => string.IsNullOrWhiteSpace(html) ? html : _sanitizer.Sanitize(html);
}

public sealed class ActivityLogger(AppDbContext db, IHttpContextAccessor http)
{
    public async Task LogAsync(string action, string? entity = null, object? entityId = null, string? details = null)
    {
        var ctx = http.HttpContext;
        db.ActivityLogs.Add(new ActivityLog
        {
            UserId = ctx?.User.UserId(),
            UserName = ctx?.User.Identity?.IsAuthenticated == true ? ctx.User.DisplayName() : "system",
            Action = action,
            Entity = entity,
            EntityId = entityId?.ToString(),
            Details = Text.Truncate(details, 1000),
            Ip = ctx?.Connection.RemoteIpAddress?.ToString(),
        });
        await db.SaveChangesAsync();
    }
}
