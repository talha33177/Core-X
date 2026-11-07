using System.Text.Json;
using CoreX.Api.Data;
using CoreX.Api.Services;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;

namespace CoreX.Tests;

public class SmsTextTests
{
    [Theory]
    [InlineData(0, 0)]
    [InlineData(160, 1)]
    [InlineData(161, 2)]
    [InlineData(306, 2)]
    [InlineData(307, 3)]
    public void Plain_text_parts(int length, int parts) => Assert.Equal(parts, SmsText.Segments(new string('a', length)));

    [Theory]
    [InlineData(70, 1)]
    [InlineData(71, 2)]
    [InlineData(134, 2)]
    [InlineData(135, 3)]
    public void Bangla_text_parts(int length, int parts) => Assert.Equal(parts, SmsText.Segments(new string('ক', length)));

    [Theory]
    [InlineData("01712345678", "8801712345678")]
    [InlineData("+880 1712-345678", "8801712345678")]
    [InlineData("8801712345678", "8801712345678")]
    [InlineData("+447911123456", "447911123456")]
    [InlineData("12345", null)]
    [InlineData("", null)]
    public void Numbers_are_sent_in_gateway_format(string input, string? expected) => Assert.Equal(expected, SmsText.ToGateway(input));

    [Fact]
    public void Sms_money_avoids_the_taka_sign_so_messages_stay_cheap()
    {
        var bdt = new CommerceSettings { CurrencyCode = "BDT", CurrencySymbol = "৳", Decimals = 0 };
        Assert.Equal("Tk 1,920", SmsText.Money(1920, bdt));
        Assert.False(SmsText.IsUnicode($"Order CX-1001 total {SmsText.Money(1920, bdt)}"));
        Assert.Equal("1,920 Tk", SmsText.Money(1920, new CommerceSettings { CurrencyCode = "BDT", CurrencySymbol = "৳", CurrencyPosition = "after" }));
        Assert.Equal("$ 12.50", SmsText.Money(12.5m, new CommerceSettings { CurrencyCode = "USD", CurrencySymbol = "$", Decimals = 2 }));
    }

    [Fact]
    public void Recipient_lists_drop_duplicates_and_junk() =>
        Assert.Equal(["8801712345678", "8801812345678"], SmsText.Recipients("01712345678, 01712345678;01812345678\nabc"));
}

public class CourierLogicTests
{
    [Theory]
    [InlineData("delivered", OrderStatus.Delivered)]
    [InlineData("partial_delivered", OrderStatus.Delivered)]
    [InlineData("cancelled", OrderStatus.Returned)]
    [InlineData("in_review", null)]
    [InlineData("delivered_approval_pending", null)]
    [InlineData("hold", null)]
    public void Steadfast_statuses(string raw, string? expected) => Assert.Equal(expected, CourierService.MapStatus("steadfast", raw).OrderStatus);

    [Theory]
    [InlineData("Delivered", OrderStatus.Delivered)]
    [InlineData("Partial Delivery", OrderStatus.Delivered)]
    [InlineData("Return", OrderStatus.Returned)]
    [InlineData("Paid_Return", OrderStatus.Returned)]
    [InlineData("In_Transit", null)]
    [InlineData("Pickup_Cancelled", null)]
    [InlineData("Something new", null)]
    public void Pathao_statuses(string raw, string? expected) => Assert.Equal(expected, CourierService.MapStatus("pathao", raw).OrderStatus);

    [Fact]
    public void Unknown_status_label_falls_back_to_the_raw_text() =>
        Assert.Equal("Waiting for customer", CourierService.MapStatus("pathao", "Waiting_for_customer").Label, ignoreCase: true);

    [Theory]
    [InlineData(PaymentStatus.Paid, 1500, 1500, 0)]
    [InlineData(PaymentStatus.Unpaid, 1500, 0, 1500)]
    [InlineData(PaymentStatus.Pending, 1500, 500, 1000)]
    [InlineData(PaymentStatus.Unpaid, 1500, 2000, 0)]
    public void Cash_to_collect(string payment, decimal total, decimal paid, decimal expected) =>
        Assert.Equal(expected, CourierService.CashToCollect(new Order { PaymentStatus = payment, Total = total, PaidAmount = paid }));

    [Fact]
    public void Couriers_need_all_their_keys_and_must_be_switched_on()
    {
        var s = new CourierSettings { Steadfast = { Enabled = true, ApiKey = "k" } };
        Assert.False(CourierService.IsConfigured(s, "steadfast"));
        s.Steadfast.SecretKey = "encrypted";
        Assert.True(CourierService.IsConfigured(s, "steadfast"));
        s.Steadfast.Enabled = false;
        Assert.False(CourierService.IsConfigured(s, "steadfast"));

        s.Pathao = new PathaoConfig { Enabled = true, ClientId = "c", ClientSecret = "s", Username = "u", Password = "p" };
        Assert.False(CourierService.IsConfigured(s, "pathao")); // no pickup store yet
        s.Pathao.StoreId = 77;
        Assert.True(CourierService.IsConfigured(s, "pathao"));
    }
}

public class PaymentLogicTests
{
    [Theory]
    [InlineData(2000, 1.85, 0, 37)]
    [InlineData(1999, 1.85, 0, 37)]   // 36.98 rounds up so the store never comes up short
    [InlineData(100, 1.85, 2, 1.85)]
    [InlineData(0, 1.85, 0, 0)]
    [InlineData(2000, 0, 0, 0)]
    public void Wallet_charge_rounds_up(decimal amount, decimal percent, int decimals, decimal expected) =>
        Assert.Equal(expected, PricingService.FeeFor(amount, percent, decimals));

    [Fact]
    public void Gateways_need_their_full_credentials()
    {
        var ssl = new PaymentMethodConfig { Type = "gateway", Provider = "sslcommerz", MerchantId = "store" };
        Assert.False(PaymentGateways.IsConfigured(ssl));
        ssl.MerchantSecret = "pw";
        Assert.True(PaymentGateways.IsConfigured(ssl));

        var bkash = new PaymentMethodConfig { Type = "gateway", Provider = "bkash", MerchantId = "app", MerchantSecret = "secret", MerchantUsername = "user" };
        Assert.False(PaymentGateways.IsConfigured(bkash));
        bkash.MerchantPassword = "pass";
        Assert.True(PaymentGateways.IsConfigured(bkash));

        Assert.False(PaymentGateways.IsConfigured(new PaymentMethodConfig { Type = "manual", Provider = "bkash", MerchantId = "a", MerchantSecret = "b" }));
    }
}

public class OtpServiceTests
{
    private static OtpService New() => new(new MemoryCache(new MemoryCacheOptions()));

    [Fact]
    public void Right_code_verifies_once_and_the_phone_stays_trusted()
    {
        var otp = New();
        var code = otp.Issue("01712345678");
        Assert.Matches("^[0-9]{4}$", code);
        Assert.True(otp.Cooldown("01712345678") > 0);
        Assert.False(otp.Verify("01712345678", "00000"));
        Assert.True(otp.Verify("01712345678", code));
        Assert.True(otp.IsVerified("01712345678"));
        Assert.False(otp.IsVerified("01812345678"));
    }

    [Fact]
    public void Too_many_wrong_guesses_burn_the_code()
    {
        var otp = New();
        var code = otp.Issue("01712345678")!;
        var wrong = code == "1234" ? "4321" : "1234";
        for (var i = 0; i < 5; i++) Assert.False(otp.Verify("01712345678", wrong));
        Assert.False(otp.Verify("01712345678", code));
    }

    [Fact]
    public void A_phone_gets_at_most_five_codes_an_hour()
    {
        var otp = New();
        for (var i = 0; i < 5; i++) Assert.NotNull(otp.Issue("01712345678"));
        Assert.Null(otp.Issue("01712345678"));
        Assert.NotNull(otp.Issue("01812345678"));
    }
}

public class ProviderReplyTests
{
    private static JsonElement Parse(string json) => JsonDocument.Parse(json).RootElement.Clone();

    [Fact]
    public void Values_are_read_whether_numbers_or_strings()
    {
        var root = Parse("""{"status":200,"consignment":{"consignment_id":1424107,"tracking_code":"15BAEB8A"},"amount":"1,234.50","ok":true}""");
        Assert.Equal("200", J.Str(root, "status"));
        Assert.Equal("1424107", J.Str(root, "consignment", "consignment_id"));
        Assert.Equal(1234.50m, J.Num(root, "amount"));
        Assert.Equal("true", J.Str(root, "ok"));
        Assert.Null(J.Str(root, "consignment", "missing"));
        Assert.Null(J.Str(root, "status", "deeper"));
    }

    [Fact]
    public void Validation_errors_become_one_sentence() =>
        Assert.Equal("The recipient phone must be 11 characters. Invoice taken.",
            J.Errors(Parse("""{"recipient_phone":["The recipient phone must be 11 characters."],"invoice":"Invoice taken."}""")));

    [Fact]
    public void Provider_urls_can_be_overridden_for_tests()
    {
        var empty = new ConfigurationBuilder().Build();
        Assert.Equal("https://portal.packzy.com/api/v1", ProviderUrls.Get(empty, "Steadfast"));
        var custom = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Providers:Steadfast"] = "http://localhost:5099/steadfast/" }).Build();
        Assert.Equal("http://localhost:5099/steadfast", ProviderUrls.Get(custom, "Steadfast"));
    }
}
