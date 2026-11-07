using System.Globalization;
using System.Text.Json;
using CoreX.Api.Infrastructure;

namespace CoreX.Api.Services;

/// <summary>
/// Base URLs of the outside services the store talks to. Each can be overridden under "Providers" in
/// appsettings (for example to point at a test double); the defaults are the providers' real endpoints.
/// </summary>
public static class ProviderUrls
{
    private static readonly Dictionary<string, string> Defaults = new()
    {
        ["BulkSmsBd"] = "https://bulksmsbd.net/api/smsapi",
        ["SmsNetBd"] = "https://api.sms.net.bd/sendsms",
        ["Steadfast"] = "https://portal.packzy.com/api/v1",
        ["PathaoLive"] = "https://api-hermes.pathao.com",
        ["PathaoSandbox"] = "https://courier-api-sandbox.pathao.com",
        ["SslCommerzLive"] = "https://securepay.sslcommerz.com",
        ["SslCommerzSandbox"] = "https://sandbox.sslcommerz.com",
        ["BkashLive"] = "https://tokenized.pay.bka.sh/v1.2.0-beta",
        ["BkashSandbox"] = "https://tokenized.sandbox.bka.sh/v1.2.0-beta",
    };

    public static string Get(IConfiguration config, string name) =>
        (config[$"Providers:{name}"] is { Length: > 0 } custom ? custom : Defaults[name]).TrimEnd('/');
}

/// <summary>A provider's reply: HTTP status, raw body and the parsed JSON when the body is JSON.</summary>
public sealed record ProviderReply(int Status, string Body, JsonElement? Json)
{
    public bool Ok => Status is >= 200 and < 300;

    public string? Str(params string[] path) => Json is { } root ? J.Str(root, path) : null;
    public decimal? Num(params string[] path) => Json is { } root ? J.Num(root, path) : null;
    public JsonElement? Node(params string[] path) => Json is { } root ? J.Node(root, path) : null;

    /// <summary>A short, readable version of the body for error messages and logs.</summary>
    public string Snippet => Text.Truncate(Body.ReplaceLineEndings(" ").Trim(), 300);
}

public static class ProviderHttp
{
    public const string ClientName = "providers";

    public static async Task<ProviderReply> SendAsync(HttpClient client, HttpRequestMessage request, CancellationToken ct)
    {
        using var response = await client.SendAsync(request, ct);
        var body = await response.Content.ReadAsStringAsync(ct);
        JsonElement? json = null;
        var trimmed = body.TrimStart();
        if (trimmed.StartsWith('{') || trimmed.StartsWith('['))
        {
            try
            {
                using var doc = JsonDocument.Parse(body);
                json = doc.RootElement.Clone();
            }
            catch (JsonException) { }
        }
        return new ProviderReply((int)response.StatusCode, body, json);
    }

    public static HttpRequestMessage Json(HttpMethod method, string url, object? body = null)
    {
        var request = new HttpRequestMessage(method, url);
        request.Headers.Accept.ParseAdd("application/json");
        if (body is not null) request.Content = JsonContent.Create(body);
        return request;
    }

    public static HttpRequestMessage Form(string url, IEnumerable<KeyValuePair<string, string>> fields)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = new FormUrlEncodedContent(fields) };
        request.Headers.Accept.ParseAdd("application/json");
        return request;
    }

    /// <summary>Turns network failures into a message an admin can act on.</summary>
    public static string Describe(Exception ex, string provider) => ex switch
    {
        TaskCanceledException or TimeoutException => $"{provider} didn't answer in time. Please try again in a minute.",
        HttpRequestException http => $"Couldn't reach {provider} ({http.Message}). Check the server's internet connection.",
        _ => $"{provider} error: {ex.Message}",
    };
}

/// <summary>Tolerant JSON readers: providers mix numbers and strings, so values are read either way.</summary>
public static class J
{
    public static JsonElement? Node(JsonElement root, params string[] path)
    {
        var current = root;
        foreach (var part in path)
        {
            if (current.ValueKind != JsonValueKind.Object || !current.TryGetProperty(part, out var next)) return null;
            current = next;
        }
        return current;
    }

    public static string? Str(JsonElement root, params string[] path) => Node(root, path) switch
    {
        { ValueKind: JsonValueKind.String } e => e.GetString(),
        { ValueKind: JsonValueKind.Number } e => e.GetRawText(),
        { ValueKind: JsonValueKind.True } => "true",
        { ValueKind: JsonValueKind.False } => "false",
        _ => null,
    };

    public static decimal? Num(JsonElement root, params string[] path)
    {
        var node = Node(root, path);
        if (node is { ValueKind: JsonValueKind.Number } n && n.TryGetDecimal(out var d)) return d;
        if (node is { ValueKind: JsonValueKind.String } s && decimal.TryParse(s.GetString(), NumberStyles.Number, CultureInfo.InvariantCulture, out var p)) return p;
        return null;
    }

    /// <summary>Flattens a validation "errors" object ({ field: ["msg"] }) into one sentence.</summary>
    public static string? Errors(JsonElement? errors)
    {
        if (errors is not { ValueKind: JsonValueKind.Object } obj) return null;
        var messages = new List<string>();
        foreach (var prop in obj.EnumerateObject())
        {
            if (prop.Value.ValueKind == JsonValueKind.Array)
                messages.AddRange(prop.Value.EnumerateArray().Where(v => v.ValueKind == JsonValueKind.String).Select(v => v.GetString()!));
            else if (prop.Value.ValueKind == JsonValueKind.String)
                messages.Add(prop.Value.GetString()!);
        }
        return messages.Count == 0 ? null : string.Join(" ", messages.Distinct());
    }
}
