using SkiaSharp;

namespace CoreX.Api.Data;

/// <summary>
/// Draws the seed artwork (sakura banners, garment placeholders, favicon, social image) so a fresh
/// install looks finished before real photography is uploaded from the admin panel.
/// </summary>
public static class PlaceholderArt
{
    private static readonly SKColor Crimson = SKColor.Parse("#D1173D");
    private static readonly SKColor Wine = SKColor.Parse("#8C0F2A");
    private static readonly SKColor Ink = SKColor.Parse("#1D1517");
    private static readonly SKColor Blush = SKColor.Parse("#FFF5F7");
    private static readonly SKColor PetalLight = SKColor.Parse("#FBD3DD");
    private static readonly SKColor Petal = SKColor.Parse("#F6B6C6");
    private static readonly SKColor PetalDeep = SKColor.Parse("#EE8FA8");
    private static readonly SKColor BranchColor = SKColor.Parse("#4A2A2E");

    public enum Garment { Panjabi, TShirt }

    // ───────────── public generators ─────────────

    /// <summary>Product image (1200×1500). variant 0 = full garment, 1 = collar close-up.</summary>
    public static byte[] Product(SKColor garment, Garment kind, int variant, int seed)
    {
        const int W = 1200, H = 1500;
        return Render(W, H, SKEncodedImageFormat.Webp, c =>
        {
            var light = Luma(garment) > 0.78f;
            var top = light ? SKColor.Parse("#F7EDEF") : Mix(garment, SKColors.White, 0.86f);
            var bottom = light ? SKColor.Parse("#EBDADF") : Mix(garment, SKColors.White, 0.72f);
            FillGradient(c, W, H, top, bottom);
            var rng = new Random(seed);

            if (variant == 0)
            {
                // Soft floor shadow
                using (var shadow = new SKPaint { IsAntialias = true, Color = Mix(bottom, Ink, 0.18f).WithAlpha(110), MaskFilter = SKMaskFilter.CreateBlur(SKBlurStyle.Normal, 28) })
                    c.DrawOval(new SKRect(330, 1330, 870, 1410), shadow);
                c.Save();
                c.Translate(W / 2f - 400 * 1.35f, 95);
                c.Scale(1.35f);
                DrawGarment(c, garment, kind);
                c.Restore();
                DrawBlossom(c, 1040, 170, 64, 12, PetalLight, PetalDeep);
                DrawBlossom(c, 1112, 268, 42, 40, Petal, PetalDeep);
                DrawBlossom(c, 968, 92, 30, 70, PetalLight, PetalDeep);
                for (var i = 0; i < 6; i++) DrawPetal(c, 860 + rng.Next(300), 300 + rng.Next(500), 16 + rng.Next(12), rng.Next(360), Petal.WithAlpha(200));
            }
            else
            {
                // Close-up of collar and placket
                c.Save();
                c.Translate(W / 2f, H / 2f + 120);
                c.Scale(kind == Garment.Panjabi ? 3.6f : 3.0f);
                c.Translate(-400, kind == Garment.Panjabi ? -250 : -240);
                DrawGarment(c, garment, kind);
                c.Restore();
                using var vignette = new SKPaint
                {
                    Shader = SKShader.CreateRadialGradient(new SKPoint(W / 2f, H / 2f), H * 0.75f,
                        [SKColors.Transparent, Ink.WithAlpha(60)], [0.55f, 1f], SKShaderTileMode.Clamp),
                };
                c.DrawRect(0, 0, W, H, vignette);
            }
            DrawWordmark(c, W / 2f, H - 56, 26, (light ? Ink : Mix(garment, Ink, 0.5f)).WithAlpha(90));
        });
    }

    /// <summary>Hero banner (2400×1100). variant 0 = blush (dark text, left), 1 = wine (light text, centred).</summary>
    public static byte[] Hero(int variant)
    {
        const int W = 2400, H = 1100;
        return Render(W, H, SKEncodedImageFormat.Webp, c =>
        {
            var rng = new Random(100 + variant);
            if (variant == 0)
            {
                using var bg = new SKPaint
                {
                    Shader = SKShader.CreateLinearGradient(new SKPoint(0, 0), new SKPoint(W, H),
                        [SKColor.Parse("#FFF8F9"), SKColor.Parse("#FDE9EE"), SKColor.Parse("#F9D6DF")], [0, 0.55f, 1], SKShaderTileMode.Clamp),
                };
                c.DrawRect(0, 0, W, H, bg);
                DrawSeigaiha(c, new SKRect(0, H - 260, W, H), 70, Crimson.WithAlpha(14));
                c.Save();
                c.Translate(1450, 150);
                c.Scale(1.02f);
                using (var shadow = new SKPaint { IsAntialias = true, Color = Wine.WithAlpha(40), MaskFilter = SKMaskFilter.CreateBlur(SKBlurStyle.Normal, 30) })
                    c.DrawOval(new SKRect(220, 900, 580, 950), shadow);
                DrawGarment(c, SKColor.Parse("#F4EFE6"), Garment.Panjabi);
                c.Restore();
                DrawBranchSpray(c, rng, mirror: false, W, scale: 1f, PetalLight, Petal, PetalDeep, BranchColor);
                for (var i = 0; i < 26; i++) DrawPetal(c, 1000 + rng.Next(1400), rng.Next(H), 14 + rng.Next(16), rng.Next(360), Petal.WithAlpha((byte)(140 + rng.Next(100))));
            }
            else
            {
                using var bg = new SKPaint
                {
                    Shader = SKShader.CreateLinearGradient(new SKPoint(0, 0), new SKPoint(W, H),
                        [SKColor.Parse("#2A0710"), Wine, SKColor.Parse("#5A0A1C")], [0, 0.5f, 1], SKShaderTileMode.Clamp),
                };
                c.DrawRect(0, 0, W, H, bg);
                using (var glow = new SKPaint { Shader = SKShader.CreateRadialGradient(new SKPoint(W / 2f, H / 2f), 900, [Crimson.WithAlpha(90), SKColors.Transparent], null, SKShaderTileMode.Clamp) })
                    c.DrawRect(0, 0, W, H, glow);
                DrawSeigaiha(c, new SKRect(0, 0, W, H), 90, SKColors.White.WithAlpha(8));
                DrawBranchSpray(c, rng, mirror: true, W, scale: 0.9f, SKColor.Parse("#FFE3EA"), PetalLight, Petal, SKColor.Parse("#2B1215"));
                c.Save();
                c.Translate(W, H);
                c.RotateDegrees(180);
                DrawBranchSpray(c, new Random(7), mirror: true, W, scale: 0.7f, SKColor.Parse("#FFE3EA"), PetalLight, Petal, SKColor.Parse("#2B1215"));
                c.Restore();
                for (var i = 0; i < 34; i++) DrawPetal(c, rng.Next(W), rng.Next(H), 12 + rng.Next(16), rng.Next(360), PetalLight.WithAlpha((byte)(90 + rng.Next(120))));
            }
        });
    }

    /// <summary>Promo banner (1800×900): crimson panel with a garment on blush.</summary>
    public static byte[] Promo()
    {
        const int W = 1800, H = 900;
        return Render(W, H, SKEncodedImageFormat.Webp, c =>
        {
            c.Clear(Blush);
            using (var panel = new SKPaint { Shader = SKShader.CreateLinearGradient(new SKPoint(0, 0), new SKPoint(1000, H), [Crimson, Wine], null, SKShaderTileMode.Clamp) })
                c.DrawRect(0, 0, 1040, H, panel);
            DrawSeigaiha(c, new SKRect(0, 0, 1040, H), 60, SKColors.White.WithAlpha(16));
            using (var arc = new SKPaint { IsAntialias = true, Color = SKColor.Parse("#FDE3EA") })
                c.DrawCircle(1420, 470, 330, arc);
            c.Save();
            c.Translate(1420 - 400 * 0.86f, 70);
            c.Scale(0.86f);
            DrawGarment(c, SKColor.Parse("#F3EEE3"), Garment.Panjabi);
            c.Restore();
            var rng = new Random(9);
            DrawBlossom(c, 1690, 120, 70, 15, PetalLight, PetalDeep);
            DrawBlossom(c, 1150, 760, 56, 50, Petal, PetalDeep);
            DrawBlossom(c, 1080, 140, 34, 5, PetalLight, PetalDeep);
            for (var i = 0; i < 12; i++) DrawPetal(c, 1050 + rng.Next(720), rng.Next(H), 12 + rng.Next(12), rng.Next(360), Petal);
        });
    }

    /// <summary>Category tile (900×1125).</summary>
    public static byte[] Category(SKColor garment, SKColor background, Garment kind, int seed)
    {
        const int W = 900, H = 1125;
        return Render(W, H, SKEncodedImageFormat.Webp, c =>
        {
            FillGradient(c, W, H, Mix(background, SKColors.White, 0.35f), background);
            DrawSeigaiha(c, new SKRect(0, H - 300, W, H), 54, SKColors.White.WithAlpha(40));
            var rng = new Random(seed);
            c.Save();
            c.Translate(W / 2f - 400, 70);
            DrawGarment(c, garment, kind);
            c.Restore();
            DrawBlossom(c, 790, 120, 58, 20, PetalLight, PetalDeep);
            DrawBlossom(c, 110, 980, 44, 60, Petal, PetalDeep);
            for (var i = 0; i < 8; i++) DrawPetal(c, rng.Next(W), rng.Next(H), 12 + rng.Next(10), rng.Next(360), SKColors.White.WithAlpha(170));
        });
    }

    /// <summary>Brand-story image (1000×1250).</summary>
    public static byte[] Story()
    {
        const int W = 1000, H = 1250;
        return Render(W, H, SKEncodedImageFormat.Webp, c =>
        {
            FillGradient(c, W, H, SKColor.Parse("#FDEEF2"), SKColor.Parse("#F5D3DC"));
            using (var sun = new SKPaint { IsAntialias = true, Color = Crimson.WithAlpha(235) })
                c.DrawCircle(700, 330, 190, sun);
            DrawBranchSpray(c, new Random(21), mirror: false, W, scale: 0.55f, PetalLight, Petal, PetalDeep, BranchColor);
            c.Save();
            c.Translate(W / 2f - 400 * 1.05f + 40, 210);
            c.Scale(1.05f);
            DrawGarment(c, SKColor.Parse("#EFE6D2"), Garment.Panjabi);
            c.Restore();
            var rng = new Random(4);
            for (var i = 0; i < 14; i++) DrawPetal(c, rng.Next(W), rng.Next(H), 12 + rng.Next(14), rng.Next(360), Petal.WithAlpha(210));
        });
    }

    /// <summary>Default social sharing image (1200×630, JPEG for maximum compatibility).</summary>
    public static byte[] SocialCard(string storeName, string tagline)
    {
        const int W = 1200, H = 630;
        return Render(W, H, SKEncodedImageFormat.Jpeg, c =>
        {
            using (var bg = new SKPaint { Shader = SKShader.CreateLinearGradient(new SKPoint(0, 0), new SKPoint(W, H), [SKColor.Parse("#2A0710"), Wine, Crimson], [0, 0.6f, 1], SKShaderTileMode.Clamp) })
                c.DrawRect(0, 0, W, H, bg);
            DrawSeigaiha(c, new SKRect(0, 0, W, H), 50, SKColors.White.WithAlpha(10));
            DrawBranchSpray(c, new Random(3), mirror: false, W, scale: 0.5f, SKColor.Parse("#FFE3EA"), PetalLight, Petal, SKColor.Parse("#2B1215"));
            using var title = new SKFont(Serif(true), 112);
            using var sub = new SKFont(Serif(false), 34);
            using var white = new SKPaint { IsAntialias = true, Color = SKColors.White };
            using var pink = new SKPaint { IsAntialias = true, Color = PetalLight };
            c.DrawText(storeName.ToUpperInvariant(), 90, 320, SKTextAlign.Left, title, white);
            c.DrawText(tagline, 94, 384, SKTextAlign.Left, sub, pink);
            using var line = new SKPaint { IsAntialias = true, Color = PetalLight, StrokeWidth = 3 };
            c.DrawLine(94, 420, 260, 420, line);
        });
    }

    /// <summary>Square favicon (256×256 PNG): a crimson blossom.</summary>
    public static byte[] Favicon()
    {
        return Render(256, 256, SKEncodedImageFormat.Png, c =>
        {
            c.Clear(SKColors.Transparent);
            using var bg = new SKPaint { IsAntialias = true, Color = Crimson };
            c.DrawRoundRect(new SKRect(8, 8, 248, 248), 56, 56, bg);
            DrawBlossom(c, 128, 132, 92, -18, SKColors.White, SKColor.Parse("#FFC7D4"), solidCenter: Crimson);
        });
    }

    // ───────────── drawing primitives ─────────────

    private static byte[] Render(int w, int h, SKEncodedImageFormat format, Action<SKCanvas> draw)
    {
        using var bitmap = new SKBitmap(new SKImageInfo(w, h, SKColorType.Rgba8888, format == SKEncodedImageFormat.Jpeg ? SKAlphaType.Opaque : SKAlphaType.Premul));
        using (var canvas = new SKCanvas(bitmap))
        {
            canvas.Clear(SKColors.White);
            draw(canvas);
        }
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(format, format == SKEncodedImageFormat.Png ? 100 : 86);
        return data.ToArray();
    }

    private static void FillGradient(SKCanvas c, int w, int h, SKColor top, SKColor bottom)
    {
        using var p = new SKPaint { Shader = SKShader.CreateLinearGradient(new SKPoint(0, 0), new SKPoint(w * 0.3f, h), [top, bottom], null, SKShaderTileMode.Clamp) };
        c.DrawRect(0, 0, w, h, p);
    }

    private static SKTypeface Serif(bool bold)
    {
        var style = bold ? SKFontStyle.Bold : SKFontStyle.Normal;
        foreach (var name in new[] { "Georgia", "Times New Roman", "DejaVu Serif", "serif" })
        {
            var tf = SKTypeface.FromFamilyName(name, style);
            if (tf is not null) return tf;
        }
        return SKTypeface.Default;
    }

    private static void DrawWordmark(SKCanvas c, float x, float y, float size, SKColor color)
    {
        using var font = new SKFont(Serif(true), size);
        using var paint = new SKPaint { IsAntialias = true, Color = color };
        c.DrawText("C O R E   X", x, y, SKTextAlign.Center, font, paint);
    }

    /// <summary>Japanese seigaiha (wave) pattern, drawn very faintly.</summary>
    private static void DrawSeigaiha(SKCanvas c, SKRect area, float r, SKColor color)
    {
        using var paint = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = 2, Color = color };
        c.Save();
        c.ClipRect(area);
        for (var row = 0; row * r * 0.5f < area.Height + r; row++)
        {
            var y = area.Top + row * r * 0.5f;
            var offset = row % 2 == 0 ? 0 : r;
            for (var x = area.Left - r * 2 + offset; x < area.Right + r * 2; x += r * 2)
                for (var k = 1; k <= 4; k++)
                    c.DrawArc(new SKRect(x - r * k / 4f, y - r * k / 4f, x + r * k / 4f, y + r * k / 4f), 180, 180, false, paint);
        }
        c.Restore();
    }

    private static void DrawGarment(SKCanvas c, SKColor color, Garment kind)
    {
        var dark = Luma(color) < 0.35f;
        var outline = dark ? Mix(color, SKColors.White, 0.22f) : Mix(color, Ink, 0.28f);
        using var body = kind == Garment.Panjabi ? PanjabiPath() : TShirtPath();

        using (var fill = new SKPaint
        {
            IsAntialias = true,
            Shader = SKShader.CreateLinearGradient(new SKPoint(200, 120), new SKPoint(640, 920),
                [Mix(color, SKColors.White, 0.12f), color, Mix(color, Ink, 0.12f)], [0, 0.55f, 1], SKShaderTileMode.Clamp),
        })
            c.DrawPath(body, fill);

        using var fold = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = 3, StrokeCap = SKStrokeCap.Round, Color = Mix(color, Ink, 0.22f).WithAlpha(70) };
        using var stroke = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = 2.5f, StrokeJoin = SKStrokeJoin.Round, Color = outline };
        using var buttonPaint = new SKPaint { IsAntialias = true, Color = dark ? SKColor.Parse("#E9E2D6") : Mix(color, Ink, 0.55f) };

        if (kind == Garment.Panjabi)
        {
            using (var folds = Path(b =>
            {
                b.MoveTo(300, 340); b.CubicTo(292, 520, 296, 700, 288, 880);
                b.MoveTo(505, 340); b.CubicTo(512, 520, 506, 700, 514, 880);
                b.MoveTo(170, 300); b.CubicTo(160, 380, 150, 460, 142, 540);
                b.MoveTo(630, 300); b.CubicTo(640, 380, 650, 460, 658, 540);
            }))
                c.DrawPath(folds, fold);
            c.DrawPath(body, stroke);
            using (var collar = Path(b => { b.MoveTo(352, 150); b.QuadTo(400, 172, 448, 150); b.LineTo(446, 122); b.QuadTo(400, 140, 354, 122); b.Close(); }))
            {
                using var collarFill = new SKPaint { IsAntialias = true, Color = Mix(color, dark ? SKColors.White : Ink, 0.08f) };
                c.DrawPath(collar, collarFill);
                c.DrawPath(collar, stroke);
            }
            using (var placket = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = 2, Color = outline })
            {
                c.DrawRoundRect(new SKRect(388, 162, 412, 450), 4, 4, placket);
                c.DrawLine(124, 528, 200, 540, placket);
                c.DrawLine(600, 540, 676, 528, placket);
                c.DrawLine(238, 812, 234, 906, placket);
                c.DrawLine(562, 812, 566, 906, placket);
            }
            foreach (var y in new[] { 196f, 252, 308, 364, 420 })
                c.DrawCircle(400, y, 6.5f, buttonPaint);
        }
        else
        {
            c.DrawPath(body, stroke);
            using var rib = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = 12, StrokeCap = SKStrokeCap.Round, Color = Mix(color, dark ? SKColors.White : Ink, 0.12f) };
            using var neck = Path(b => { b.MoveTo(342, 176); b.QuadTo(400, 232, 458, 176); });
            c.DrawPath(neck, rib);
            using var hem = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = 2, Color = outline };
            c.DrawLine(160, 360, 222, 330, hem);
            c.DrawLine(578, 330, 640, 360, hem);
        }
    }

    private static SKPath Path(Action<SKPathBuilder> draw)
    {
        using var builder = new SKPathBuilder();
        draw(builder);
        return builder.Detach();
    }

    private static SKPath PanjabiPath() => Path(p =>
    {
        p.MoveTo(352, 150);
        p.CubicTo(318, 168, 262, 182, 226, 198);
        p.LineTo(168, 226);
        p.CubicTo(150, 300, 132, 420, 118, 560);
        p.LineTo(196, 574);
        p.CubicTo(206, 470, 220, 380, 240, 318);
        p.LineTo(236, 640);
        p.CubicTo(234, 740, 228, 830, 224, 906);
        p.QuadTo(400, 930, 576, 906);
        p.CubicTo(572, 830, 566, 740, 564, 640);
        p.LineTo(560, 318);
        p.CubicTo(580, 380, 594, 470, 604, 574);
        p.LineTo(682, 560);
        p.CubicTo(668, 420, 650, 300, 632, 226);
        p.LineTo(574, 198);
        p.CubicTo(538, 182, 482, 168, 448, 150);
        p.QuadTo(400, 172, 352, 150);
        p.Close();
    });

    private static SKPath TShirtPath() => Path(p =>
    {
        p.MoveTo(340, 172);
        p.CubicTo(300, 186, 250, 196, 210, 214);
        p.LineTo(116, 292);
        p.LineTo(166, 384);
        p.LineTo(236, 344);
        p.LineTo(236, 820);
        p.QuadTo(400, 838, 564, 820);
        p.LineTo(564, 344);
        p.LineTo(634, 384);
        p.LineTo(684, 292);
        p.LineTo(590, 214);
        p.CubicTo(550, 196, 500, 186, 460, 172);
        p.QuadTo(400, 232, 340, 172);
        p.Close();
    });

    private static void DrawBlossom(SKCanvas c, float cx, float cy, float r, float rotation, SKColor light, SKColor deep, SKColor? solidCenter = null)
    {
        using var petal = Path(p =>
        {
            p.MoveTo(0, 0);
            p.CubicTo(-r * 0.58f, -r * 0.22f, -r * 0.62f, -r * 0.86f, -r * 0.2f, -r);
            p.LineTo(0, -r * 0.84f);
            p.LineTo(r * 0.2f, -r);
            p.CubicTo(r * 0.62f, -r * 0.86f, r * 0.58f, -r * 0.22f, 0, 0);
            p.Close();
        });

        using var fill = new SKPaint
        {
            IsAntialias = true,
            Shader = SKShader.CreateRadialGradient(new SKPoint(0, 0), r, [Mix(light, SKColors.White, 0.5f), light, deep], [0, 0.55f, 1], SKShaderTileMode.Clamp),
        };
        using var edge = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = Math.Max(1, r / 40f), Color = deep.WithAlpha(120) };
        c.Save();
        c.Translate(cx, cy);
        c.RotateDegrees(rotation);
        for (var i = 0; i < 5; i++)
        {
            c.DrawPath(petal, fill);
            c.DrawPath(petal, edge);
            c.RotateDegrees(72);
        }
        using var stamen = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeWidth = Math.Max(1, r / 30f), Color = solidCenter ?? SKColor.Parse("#C2185B"), StrokeCap = SKStrokeCap.Round };
        using var dot = new SKPaint { IsAntialias = true, Color = solidCenter ?? SKColor.Parse("#9C1747") };
        for (var i = 0; i < 10; i++)
        {
            var a = i * 36 * MathF.PI / 180;
            var len = r * (i % 2 == 0 ? 0.36f : 0.28f);
            c.DrawLine(0, 0, MathF.Cos(a) * len, MathF.Sin(a) * len, stamen);
            c.DrawCircle(MathF.Cos(a) * len, MathF.Sin(a) * len, Math.Max(1.5f, r / 22f), dot);
        }
        using var center = new SKPaint { IsAntialias = true, Color = solidCenter ?? SKColor.Parse("#E05C80") };
        c.DrawCircle(0, 0, r * 0.1f, center);
        c.Restore();
    }

    private static void DrawPetal(SKCanvas c, float x, float y, float size, float rotation, SKColor color)
    {
        using var path = Path(p =>
        {
            p.MoveTo(0, size);
            p.CubicTo(-size * 0.9f, size * 0.3f, -size * 0.7f, -size * 0.8f, -size * 0.15f, -size);
            p.LineTo(0, -size * 0.8f);
            p.LineTo(size * 0.15f, -size);
            p.CubicTo(size * 0.7f, -size * 0.8f, size * 0.9f, size * 0.3f, 0, size);
            p.Close();
        });
        using var paint = new SKPaint { IsAntialias = true, Color = color };
        c.Save();
        c.Translate(x, y);
        c.RotateDegrees(rotation);
        c.DrawPath(path, paint);
        c.Restore();
    }

    /// <summary>A sakura branch entering from the top-right corner (or top-left when mirrored).</summary>
    private static void DrawBranchSpray(SKCanvas c, Random rng, bool mirror, int canvasWidth, float scale, SKColor light, SKColor mid, SKColor deep, SKColor branch)
    {
        c.Save();
        if (mirror)
        {
            c.Translate(0, 0);
        }
        else
        {
            c.Translate(canvasWidth, 0);
            c.Scale(-1, 1);
        }
        c.Scale(scale);

        using var thick = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeCap = SKStrokeCap.Round, StrokeJoin = SKStrokeJoin.Round, Color = branch, StrokeWidth = 24 };
        using var thin = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeCap = SKStrokeCap.Round, Color = branch, StrokeWidth = 10 };
        using var twig = new SKPaint { IsAntialias = true, Style = SKPaintStyle.Stroke, StrokeCap = SKStrokeCap.Round, Color = branch, StrokeWidth = 5 };

        using (var main = Path(p => { p.MoveTo(-40, 60); p.CubicTo(200, 110, 380, 230, 620, 300); p.CubicTo(760, 340, 880, 330, 1000, 390); }))
            c.DrawPath(main, thick);
        using (var a = Path(p => { p.MoveTo(380, 210); p.CubicTo(420, 150, 470, 120, 540, 100); })) c.DrawPath(a, thin);
        using (var b = Path(p => { p.MoveTo(620, 300); p.CubicTo(660, 380, 700, 430, 760, 470); })) c.DrawPath(b, thin);
        using (var d = Path(p => { p.MoveTo(200, 110); p.CubicTo(230, 200, 250, 260, 240, 330); })) c.DrawPath(d, twig);
        using (var e = Path(p => { p.MoveTo(860, 345); p.CubicTo(900, 300, 950, 270, 1010, 260); })) c.DrawPath(e, twig);

        var spots = new (float X, float Y, float R)[]
        {
            (120, 70, 46), (250, 140, 58), (330, 220, 40), (440, 150, 52), (540, 96, 44), (500, 250, 62), (620, 300, 48),
            (700, 420, 56), (770, 470, 40), (820, 340, 50), (930, 360, 44), (1010, 262, 38), (1000, 400, 52), (240, 320, 36),
            (180, 200, 30), (650, 230, 30), (880, 280, 28),
        };
        foreach (var (x, y, r) in spots)
        {
            var palette = rng.Next(3);
            DrawBlossom(c, x + rng.Next(-8, 8), y + rng.Next(-8, 8), r, rng.Next(0, 72),
                palette == 0 ? light : mid, palette == 2 ? deep : Mix(mid, deep, 0.5f));
        }
        // Buds
        using var bud = new SKPaint { IsAntialias = true, Color = deep };
        foreach (var (x, y) in new (float, float)[] { (300, 100), (470, 120), (690, 360), (960, 310), (560, 330), (150, 140) })
            c.DrawOval(new SKRect(x - 9, y - 13, x + 9, y + 13), bud);
        c.Restore();
    }

    // ───────────── colour helpers ─────────────

    public static SKColor Mix(SKColor a, SKColor b, float t) => new(
        (byte)(a.Red + (b.Red - a.Red) * t),
        (byte)(a.Green + (b.Green - a.Green) * t),
        (byte)(a.Blue + (b.Blue - a.Blue) * t),
        (byte)(a.Alpha + (b.Alpha - a.Alpha) * t));

    private static float Luma(SKColor c) => (0.2126f * c.Red + 0.7152f * c.Green + 0.0722f * c.Blue) / 255f;
}
