using System.Text.Json;
using System.Threading.RateLimiting;
using CoreX.Api.Data;
using CoreX.Api.Infrastructure;
using CoreX.Api.Services;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;
var services = builder.Services;
var storage = new StoragePaths(config, builder.Environment);

// ───────────── infrastructure ─────────────
services.AddSingleton(storage);
// The live host runs SQL Server 2022 (compatibility level 160). EF Core 10 otherwise assumes SQL Server 2025 (170).
services.AddDbContext<AppDbContext>(o => o.UseSqlServer(config.GetConnectionString("Default"), sql => sql.UseCompatibilityLevel(160)));
services.AddMemoryCache();
services.AddHttpContextAccessor();
services.AddDataProtection()
    .PersistKeysToFileSystem(new DirectoryInfo(storage.Keys))
    .SetApplicationName("CoreX");

// ───────────── application services ─────────────
services.AddScoped<SettingsService>();
services.AddScoped<StoreBootstrapService>();
services.AddScoped<CatalogService>();
services.AddScoped<PricingService>();
services.AddScoped<OrderService>();
services.AddScoped<AuthService>();
services.AddScoped<MediaService>();
services.AddScoped<ActivityLogger>();
services.AddScoped<Notifier>();
services.AddScoped<EmailSender>();
services.AddSingleton<EmailQueue>();
services.AddHostedService<EmailWorker>();
services.AddScoped<SmsSender>();
services.AddScoped<SmsNotifier>();
services.AddSingleton<SmsQueue>();
services.AddSingleton<OtpService>();
services.AddHostedService<SmsWorker>();
services.AddScoped<CourierService>();
services.AddScoped<PaymentGateways>();
services.AddHostedService<StoreJobsWorker>();
services.AddHttpClient(ProviderHttp.ClientName, c =>
{
    c.Timeout = TimeSpan.FromSeconds(30);
    c.DefaultRequestHeaders.UserAgent.ParseAdd("CoreX-Store/1.0");
});
services.AddSingleton<HtmlCleaner>();
services.AddSingleton<SeoHost>();
services.AddResponseCompression(o =>
{
    o.EnableForHttps = true;
    o.Providers.Add<Microsoft.AspNetCore.ResponseCompression.BrotliCompressionProvider>();
    o.Providers.Add<Microsoft.AspNetCore.ResponseCompression.GzipCompressionProvider>();
    o.MimeTypes = Microsoft.AspNetCore.ResponseCompression.ResponseCompressionDefaults.MimeTypes.Concat(["image/svg+xml"]);
});
var forceHttps = config.GetValue("Security:ForceHttps", false);
if (forceHttps) services.AddHsts(o => { o.MaxAge = TimeSpan.FromDays(180); o.IncludeSubDomains = false; });

// ───────────── auth ─────────────
services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(o =>
    {
        o.Cookie.Name = "corex_auth";
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Lax;
        o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        o.ExpireTimeSpan = TimeSpan.FromDays(30);
        o.SlidingExpiration = true;
        // This is an API: answer with status codes instead of redirecting to a login page.
        o.Events.OnRedirectToLogin = ctx => { ctx.Response.StatusCode = StatusCodes.Status401Unauthorized; return Task.CompletedTask; };
        o.Events.OnRedirectToAccessDenied = ctx => { ctx.Response.StatusCode = StatusCodes.Status403Forbidden; return Task.CompletedTask; };
        o.Events.OnValidatePrincipal = StampValidator.ValidateAsync;
    });
services.AddAuthorizationBuilder()
    .AddPolicy(Policies.Staff, p => p.RequireRole(Roles.Admin, Roles.Manager, Roles.Staff))
    .AddPolicy(Policies.Manager, p => p.RequireRole(Roles.Admin, Roles.Manager))
    .AddPolicy(Policies.Admin, p => p.RequireRole(Roles.Admin));

// ───────────── abuse protection ─────────────
services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.OnRejected = async (ctx, ct) =>
    {
        ctx.HttpContext.Response.ContentType = "application/json";
        await ctx.HttpContext.Response.WriteAsync("{\"error\":\"Too many attempts. Please wait a minute and try again.\"}", ct);
    };
    void Policy(string name, int permits) => o.AddPolicy(name, http =>
        RateLimitPartition.GetFixedWindowLimiter(http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    Policy("auth", config.GetValue("RateLimits:Auth", 10));
    Policy("orders", config.GetValue("RateLimits:Orders", 8));
    Policy("forms", config.GetValue("RateLimits:Forms", 6));
});

services.AddExceptionHandler<AppExceptionHandler>();
services.AddProblemDetails();
services.AddControllers().ConfigureApiBehaviorOptions(o =>
{
    // Consistent error shape: { error: "first message", fieldErrors: { field: [messages] } }
    o.InvalidModelStateResponseFactory = ctx =>
    {
        var fieldErrors = ctx.ModelState
            .Where(e => e.Value?.Errors.Count > 0)
            .ToDictionary(
                e => JsonNamingPolicy.CamelCase.ConvertName(e.Key.TrimStart('$', '.')),
                e => e.Value!.Errors.Select(x => string.IsNullOrEmpty(x.ErrorMessage) ? "Invalid value." : x.ErrorMessage).ToArray());
        var first = fieldErrors.Values.SelectMany(v => v).FirstOrDefault() ?? "Please check the form and try again.";
        return new BadRequestObjectResult(new { error = first, fieldErrors });
    };
});
services.AddOpenApi();

if (config.GetValue("ReverseProxy:TrustForwardedHeaders", false))
{
    services.Configure<ForwardedHeadersOptions>(o =>
    {
        o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost;
        o.KnownIPNetworks.Clear();
        o.KnownProxies.Clear();
    });
}

var app = builder.Build();

// ───────────── database ─────────────
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    if (config.GetValue("Database:AutoMigrate", true)) await db.Database.MigrateAsync();
    await DbSeeder.SeedAsync(scope.ServiceProvider, config, app.Logger);

    // One-off data move from the old website: dotnet run -- import-legacy --source-db <name> --wwwroot <folder>
    if (args.FirstOrDefault() == "import-legacy")
    {
        string? Arg(string name) => args.SkipWhile(a => a != name).Skip(1).FirstOrDefault();
        var importer = ActivatorUtilities.CreateInstance<LegacyImporter>(scope.ServiceProvider);
        await importer.RunAsync(
            Arg("--source-db") ?? throw new ArgumentException("--source-db is required."),
            Arg("--wwwroot") ?? throw new ArgumentException("--wwwroot is required."));
        return;
    }

    // Applies the homepage design to a store that already holds the imported photos: dotnet run -- apply-home-design
    if (args.FirstOrDefault() == "apply-home-design")
    {
        await HomeDesign.ApplyAsync(db, scope.ServiceProvider.GetRequiredService<SettingsService>());
        return;
    }
}

// ───────────── pipeline ─────────────
if (config.GetValue("ReverseProxy:TrustForwardedHeaders", false)) app.UseForwardedHeaders();
app.UseExceptionHandler();
if (forceHttps)
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
app.UseResponseCompression();
app.Use(async (ctx, next) =>
{
    var h = ctx.Response.Headers;
    h.XContentTypeOptions = "nosniff";
    h["Referrer-Policy"] = "strict-origin-when-cross-origin";
    h.XFrameOptions = "SAMEORIGIN";
    h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
    await next();
});

app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        // Vite emits content-hashed files under /assets — safe to cache forever.
        if (ctx.Context.Request.Path.StartsWithSegments("/assets"))
            ctx.Context.Response.Headers.CacheControl = "public,max-age=31536000,immutable";
    },
});
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(storage.Uploads),
    RequestPath = "/uploads",
    OnPrepareResponse = ctx =>
    {
        var headers = ctx.Context.Response.Headers;
        headers.CacheControl = "public,max-age=31536000,immutable";
        if (ctx.File.Name.EndsWith(".svg", StringComparison.OrdinalIgnoreCase))
            headers.ContentSecurityPolicy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
    },
});

app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.UseMiddleware<ClientHeaderMiddleware>();

app.MapControllers();
app.MapGet("/api/health", async (AppDbContext db, CancellationToken ct) =>
{
    // Used by uptime monitors: 503 means the site is up but can't reach its database.
    bool database;
    try { database = await db.Database.CanConnectAsync(ct); }
    catch { database = false; }
    return database
        ? Results.Ok(new { ok = true, database, time = DateTime.UtcNow })
        : Results.Json(new { ok = false, database, time = DateTime.UtcNow }, statusCode: StatusCodes.Status503ServiceUnavailable);
});
app.MapGet("/sitemap.xml", async ctx =>
{
    ctx.Response.ContentType = "application/xml; charset=utf-8";
    await ctx.Response.WriteAsync(await SeoHost.SitemapAsync(ctx));
});
app.MapGet("/robots.txt", async ctx =>
{
    ctx.Response.ContentType = "text/plain; charset=utf-8";
    await ctx.Response.WriteAsync(await SeoHost.RobotsAsync(ctx));
});
app.MapGet("/og-image", async (string src, MediaService media, HttpContext ctx) =>
{
    var path = await media.SocialJpegAsync(src, ctx.RequestAborted);
    if (path is null) return Results.NotFound();
    ctx.Response.Headers.CacheControl = "public,max-age=604800";
    return Results.File(path, "image/jpeg");
});

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference("/api/docs");
}

app.MapFallback(ctx => ctx.RequestServices.GetRequiredService<SeoHost>().ServeAsync(ctx));

app.Run();
