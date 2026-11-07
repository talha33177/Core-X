using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

namespace CoreX.Api.Infrastructure;

public static partial class Text
{
    public static string Slugify(string? input)
    {
        if (string.IsNullOrWhiteSpace(input)) return "";
        var normalized = input.Trim().ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        foreach (var c in normalized)
        {
            var cat = CharUnicodeInfo.GetUnicodeCategory(c);
            if (cat == UnicodeCategory.NonSpacingMark) continue;
            if (char.IsLetterOrDigit(c) && c < 128) sb.Append(c);
            else if (char.IsWhiteSpace(c) || c is '-' or '_' or '/' or '.' or '(' or ')') sb.Append('-');
        }
        var slug = MultiDash().Replace(sb.ToString(), "-").Trim('-');
        return slug.Length > 120 ? slug[..120].Trim('-') : slug;
    }

    public static string StripHtml(string? html)
    {
        if (string.IsNullOrEmpty(html)) return "";
        var text = Tags().Replace(html, " ");
        return Whitespace().Replace(WebUtility.HtmlDecode(text), " ").Trim();
    }

    public static string Truncate(string? value, int max)
    {
        if (string.IsNullOrEmpty(value)) return "";
        return value.Length <= max ? value : value[..(max - 1)].TrimEnd() + "…";
    }

    /// <summary>Converts plain text with line breaks into simple paragraphs (used for imported/legacy descriptions).</summary>
    public static string PlainToHtml(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return "";
        var paragraphs = text.Replace("\r\n", "\n").Split("\n\n", StringSplitOptions.RemoveEmptyEntries);
        return string.Concat(paragraphs.Select(p =>
            "<p>" + string.Join("<br>", p.Split('\n').Select(l => WebUtility.HtmlEncode(l.Trim()))) + "</p>"));
    }

    public static string RandomToken(int bytes = 32) =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(bytes)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static string Sha256(string value) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    public static string Fill(string template, IDictionary<string, string?> values)
    {
        if (string.IsNullOrEmpty(template)) return "";
        return Placeholder().Replace(template, m =>
            values.TryGetValue(m.Groups[1].Value, out var v) ? v ?? "" : m.Value);
    }

    [GeneratedRegex("-{2,}")] private static partial Regex MultiDash();
    [GeneratedRegex("<[^>]+>")] private static partial Regex Tags();
    [GeneratedRegex(@"\s+")] private static partial Regex Whitespace();
    [GeneratedRegex(@"\{(\w+)\}")] private static partial Regex Placeholder();
}

public static partial class Phone
{
    /// <summary>Normalises Bangladeshi mobile numbers to 01XXXXXXXXX; returns null if invalid.</summary>
    public static string? NormalizeBd(string? input)
    {
        if (string.IsNullOrWhiteSpace(input)) return null;
        var digits = new string(input.Where(char.IsDigit).ToArray());
        if (digits.StartsWith("880")) digits = digits[2..];
        else if (digits.StartsWith("88")) digits = digits[2..];
        return BdMobile().IsMatch(digits) ? digits : null;
    }

    /// <summary>Lenient normaliser for non-BD stores: keeps a leading + and digits.</summary>
    public static string? NormalizeAny(string? input)
    {
        if (string.IsNullOrWhiteSpace(input)) return null;
        var trimmed = input.Trim();
        var digits = new string(trimmed.Where(char.IsDigit).ToArray());
        if (digits.Length < 6 || digits.Length > 15) return null;
        return trimmed.StartsWith('+') ? "+" + digits : digits;
    }

    [GeneratedRegex("^01[3-9][0-9]{8}$")] private static partial Regex BdMobile();
}

public record PagedResult<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize)
{
    public int TotalPages => PageSize <= 0 ? 0 : (int)Math.Ceiling(Total / (double)PageSize);
}

public static class QueryExtensions
{
    public static async Task<PagedResult<T>> ToPagedAsync<T>(this IQueryable<T> query, int page, int pageSize, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);
        var total = await query.CountAsync(ct);
        var items = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<T>(items, total, page, pageSize);
    }
}

/// <summary>Thrown for business-rule violations; turned into a 400 response with the message.</summary>
public class AppException(string message, int statusCode = 400, object? details = null) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
    public object? Details { get; } = details;
}

public sealed class AppExceptionHandler(ILogger<AppExceptionHandler> logger) : Microsoft.AspNetCore.Diagnostics.IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext ctx, Exception ex, CancellationToken ct)
    {
        if (ex is AppException app)
        {
            ctx.Response.StatusCode = app.StatusCode;
            await ctx.Response.WriteAsJsonAsync(new { error = app.Message, details = app.Details }, ct);
            return true;
        }
        logger.LogError(ex, "Unhandled error on {Path}", ctx.Request.Path);
        ctx.Response.StatusCode = StatusCodes.Status500InternalServerError;
        await ctx.Response.WriteAsJsonAsync(new { error = "Something went wrong. Please try again." }, ct);
        return true;
    }
}

public static class CsvWriter
{
    public static string Build(IEnumerable<string> headers, IEnumerable<IEnumerable<object?>> rows)
    {
        var sb = new StringBuilder();
        sb.AppendLine(string.Join(",", headers.Select(Escape)));
        foreach (var row in rows) sb.AppendLine(string.Join(",", row.Select(v => Escape(Format(v)))));
        return sb.ToString();
    }

    private static string Format(object? v) => v switch
    {
        null => "",
        DateTime d => d.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture),
        decimal m => m.ToString("0.##", CultureInfo.InvariantCulture),
        bool b => b ? "yes" : "no",
        _ => Convert.ToString(v, CultureInfo.InvariantCulture) ?? ""
    };

    private static string Escape(string s)
    {
        // Neutralise spreadsheet formula injection.
        if (s.Length > 0 && "=+-@".Contains(s[0])) s = "'" + s;
        return s.Contains(',') || s.Contains('"') || s.Contains('\n') ? "\"" + s.Replace("\"", "\"\"") + "\"" : s;
    }
}
