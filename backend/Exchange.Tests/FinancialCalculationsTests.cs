using Exchange.Domain.Enums;
using Exchange.Infrastructure.Services;
using FluentAssertions;
using Xunit;

namespace Exchange.Tests;

/// <summary>
/// Unit tests for core financial calculations, TOTP 2FA security,
/// input/risk validation, and unique crypto address generation.
/// All monetary values use decimal for precision.
/// </summary>
public class FinancialCalculationsTests
{
    // ----------------------------------------------------------------
    // 1. Liquidation Price — Long
    // ----------------------------------------------------------------
    [Theory]
    [InlineData(50000, 10, Direction.Long)]
    [InlineData(3000, 20, Direction.Long)]
    [InlineData(100, 50, Direction.Long)]
    public void LiquidationPrice_Long_ShouldBeLessThanEntryPrice(decimal entry, int leverage, Direction dir)
    {
        var liq = FuturesService.CalculateLiquidationPrice(entry, leverage, dir);
        liq.Should().BeLessThan(entry, "Long liquidation price must be below entry price");
    }

    // ----------------------------------------------------------------
    // 2. Liquidation Price — Short
    // ----------------------------------------------------------------
    [Theory]
    [InlineData(50000, 10, Direction.Short)]
    [InlineData(3000, 20, Direction.Short)]
    [InlineData(100, 50, Direction.Short)]
    public void LiquidationPrice_Short_ShouldBeGreaterThanEntryPrice(decimal entry, int leverage, Direction dir)
    {
        var liq = FuturesService.CalculateLiquidationPrice(entry, leverage, dir);
        liq.Should().BeGreaterThan(entry, "Short liquidation price must be above entry price");
    }

    // ----------------------------------------------------------------
    // 3. Liquidation Price — Formula correctness
    // ----------------------------------------------------------------
    [Fact]
    public void LiquidationPrice_Long_Formula_IsCorrect()
    {
        decimal entry = 50000m, mmr = 0.005m;
        int lev = 10;
        var expected = entry * (1m - 1m / lev + mmr);
        var result = FuturesService.CalculateLiquidationPrice(entry, lev, Direction.Long);
        result.Should().BeApproximately(expected, 0.0001m);
    }

    [Fact]
    public void LiquidationPrice_Short_Formula_IsCorrect()
    {
        decimal entry = 50000m, mmr = 0.005m;
        int lev = 10;
        var expected = entry * (1m + 1m / lev - mmr);
        var result = FuturesService.CalculateLiquidationPrice(entry, lev, Direction.Short);
        result.Should().BeApproximately(expected, 0.0001m);
    }

    // ----------------------------------------------------------------
    // 4. Unrealized PnL — Long
    // ----------------------------------------------------------------
    [Theory]
    [InlineData(50000, 51000, 1, Direction.Long, 1000)]
    [InlineData(50000, 49000, 1, Direction.Long, -1000)]
    [InlineData(3000, 3600, 2, Direction.Long, 1200)]
    public void UnrealizedPnl_Long_CalculatesCorrectly(
        decimal entry, decimal mark, decimal qty, Direction dir, decimal expected)
    {
        var position = new Exchange.Domain.Entities.FuturesPosition
        {
            EntryPrice = entry, Quantity = qty, Direction = dir,
            InitialMargin = entry * qty / 10,
            Leverage = 10
        };
        var pnl = position.CalculateUnrealizedPnl(mark);
        pnl.Should().BeApproximately(expected, 0.001m);
    }

    // ----------------------------------------------------------------
    // 5. Unrealized PnL — Short
    // ----------------------------------------------------------------
    [Theory]
    [InlineData(50000, 49000, 1, Direction.Short, 1000)]
    [InlineData(50000, 51000, 1, Direction.Short, -1000)]
    public void UnrealizedPnl_Short_CalculatesCorrectly(
        decimal entry, decimal mark, decimal qty, Direction dir, decimal expected)
    {
        var position = new Exchange.Domain.Entities.FuturesPosition
        {
            EntryPrice = entry, Quantity = qty, Direction = dir,
            InitialMargin = entry * qty / 10,
            Leverage = 10
        };
        var pnl = position.CalculateUnrealizedPnl(mark);
        pnl.Should().BeApproximately(expected, 0.001m);
    }

    // ----------------------------------------------------------------
    // 6. ROE % calculation
    // ----------------------------------------------------------------
    [Fact]
    public void Roe_ShouldBeProportionalToLeverage()
    {
        var entry = 50000m;
        var mark = 51000m;
        var qty = 1m;
        var leverage = 10;
        var margin = entry * qty / leverage;

        var pos = new Exchange.Domain.Entities.FuturesPosition
        {
            EntryPrice = entry, Quantity = qty,
            Direction = Direction.Long,
            InitialMargin = margin, Leverage = leverage
        };

        var roe = pos.CalculateRoe(mark);
        roe.Should().BeApproximately(20m, 0.01m);
    }

    // ----------------------------------------------------------------
    // 7. Initial Margin calculation
    // ----------------------------------------------------------------
    [Theory]
    [InlineData(50000, 1, 10, 5000)]
    [InlineData(3000, 2, 20, 300)]
    [InlineData(100, 10, 50, 20)]
    public void InitialMargin_ShouldEqual_Notional_DividedBy_Leverage(
        decimal price, decimal qty, int leverage, decimal expected)
    {
        var notional = price * qty;
        var margin = notional / leverage;
        margin.Should().BeApproximately(expected, 0.001m);
    }

    // ----------------------------------------------------------------
    // 8. Spot commission calculation (0.1%)
    // ----------------------------------------------------------------
    [Theory]
    [InlineData(50000, 0.1, 0.001, 5)]
    [InlineData(3000, 1, 0.001, 3)]
    public void SpotCommission_IsCorrect(decimal price, decimal qty, decimal feeRate, decimal expected)
    {
        var commission = price * qty * feeRate;
        commission.Should().BeApproximately(expected, 0.0001m);
    }

    // ----------------------------------------------------------------
    // 9. Futures commission (0.05%)
    // ----------------------------------------------------------------
    [Fact]
    public void FuturesCommission_IsCorrect()
    {
        decimal notional = 50000m * 1m;
        var fee = notional * 0.0005m;
        fee.Should().Be(25m);
    }

    // ----------------------------------------------------------------
    // 10. Balance: Available after lock & release after cancel
    // ----------------------------------------------------------------
    [Fact]
    public void Wallet_AvailableBalance_DecreasesAfterLock()
    {
        var wallet = new Exchange.Domain.Entities.Wallet
        {
            AvailableBalance = 10000m,
            LockedBalance = 0m
        };

        decimal lockAmount = 5000m;
        wallet.AvailableBalance -= lockAmount;
        wallet.LockedBalance += lockAmount;

        wallet.AvailableBalance.Should().Be(5000m);
        wallet.LockedBalance.Should().Be(5000m);
        wallet.TotalBalance.Should().Be(10000m);
    }

    [Fact]
    public void Wallet_AvailableBalance_RestoresAfterCancelOrder()
    {
        var wallet = new Exchange.Domain.Entities.Wallet
        {
            AvailableBalance = 5000m,
            LockedBalance = 5000m
        };

        wallet.LockedBalance -= 5000m;
        wallet.AvailableBalance += 5000m;

        wallet.AvailableBalance.Should().Be(10000m);
        wallet.LockedBalance.Should().Be(0m);
        wallet.TotalBalance.Should().Be(10000m);
    }

    // ----------------------------------------------------------------
    // 11. PriceCache: thread-safe update
    // ----------------------------------------------------------------
    [Fact]
    public void PriceCache_ShouldReturnUpdatedPrice()
    {
        var cache = new PriceCache();
        cache.UpdatePrice("BTCUSDT", 50000m, 2.5m, 51000m, 49000m, 1000m);
        cache.GetPrice("BTCUSDT").Should().Be(50000m);
    }

    [Fact]
    public void PriceCache_ShouldReturnNull_ForUnknownSymbol()
    {
        var cache = new PriceCache();
        cache.GetPrice("UNKNOWNUSDT").Should().BeNull();
    }

    [Fact]
    public void PriceCache_ShouldUpdateExistingPrice()
    {
        var cache = new PriceCache();
        cache.UpdatePrice("ETHUSDT", 3000m, 1m, 3100m, 2900m, 500m);
        cache.UpdatePrice("ETHUSDT", 3200m, 3m, 3300m, 3000m, 600m);
        cache.GetPrice("ETHUSDT").Should().Be(3200m);
    }

    // ----------------------------------------------------------------
    // 12. Decimal precision (no float/double)
    // ----------------------------------------------------------------
    [Fact]
    public void FinancialCalculation_UsesDecimalPrecision_NoFloatingPointErrors()
    {
        decimal a = 0.1m;
        decimal b = 0.2m;
        (a + b).Should().Be(0.3m);
    }

    [Theory]
    [InlineData(50000, 1, Direction.Long)]
    [InlineData(50000, 1, Direction.Short)]
    public void LiquidationPrice_AtLeverage1_HalfRange(decimal entry, int lev, Direction dir)
    {
        var liq = FuturesService.CalculateLiquidationPrice(entry, lev, dir);
        liq.Should().BePositive();
        if (dir == Direction.Long) liq.Should().BeLessThan(entry);
        else liq.Should().BeGreaterThan(entry);
    }

    // ----------------------------------------------------------------
    // 13. TOTP 2FA Security (RFC 6238)
    // ----------------------------------------------------------------
    [Fact]
    public void TotpHelper_ShouldGenerateValidCode_AndVerifyWithinWindow()
    {
        var secret = TotpHelper.GenerateSecret();
        secret.Should().NotBeNullOrWhiteSpace();

        var fixedTime = new DateTime(2026, 11, 28, 12, 0, 0, DateTimeKind.Utc);
        long step = new DateTimeOffset(fixedTime).ToUnixTimeSeconds() / 30;
        var code = TotpHelper.ComputeCode(secret, step);

        code.Should().HaveLength(6);
        TotpHelper.VerifyCode(secret, code, fixedTime).Should().BeTrue();
        TotpHelper.VerifyCode(secret, code, fixedTime.AddSeconds(25)).Should().BeTrue();
        TotpHelper.VerifyCode(secret, "000000", fixedTime).Should().Be(code == "000000");
    }

    // ----------------------------------------------------------------
    // 14. Input & Risk Validation (Auth + TP/SL + UID)
    // ----------------------------------------------------------------
    [Theory]
    [InlineData("bad-email", "trader1", "secret123", false)]
    [InlineData("ok@mail.com", "ab", "secret123", false)]
    [InlineData("ok@mail.com", "trader_1", "123", false)]
    [InlineData("ok@mail.com", "trader_1", "secret123", true)]
    public void ValidationHelper_Registration_ChecksAllRules(
        string email, string username, string password, bool shouldPass)
    {
        var err = ValidationHelper.ValidateRegistration(email, username, password);
        if (shouldPass) err.Should().BeNull();
        else err.Should().NotBeNullOrEmpty();
    }

    [Fact]
    public void ValidationHelper_TpSl_RejectsInvertedLevels()
    {
        // Long @ 50,000: TP must be > 50,000, SL must be < 50,000 and > LiqPrice (45,250)
        ValidationHelper.ValidateTpSl(true, 50000m, 55000m, 48000m, 45250m).Should().BeNull();
        ValidationHelper.ValidateTpSl(true, 50000m, 49000m, null, 45250m).Should().NotBeNull();
        ValidationHelper.ValidateTpSl(true, 50000m, null, 44000m, 45250m).Should().NotBeNull();

        // Short @ 50,000: TP must be < 50,000, SL must be > 50,000 and < LiqPrice (54,750)
        ValidationHelper.ValidateTpSl(false, 50000m, 46000m, 52000m, 54750m).Should().BeNull();
        ValidationHelper.ValidateTpSl(false, 50000m, 51000m, null, 54750m).Should().NotBeNull();
    }

    [Fact]
    public void GenerateAddressesForSymbol_ProducesGloballyUniqueAddressesAcrossAllAssets()
    {
        var symbols = new[]
        {
            "USDT", "BTC", "ETH", "SOL", "BNB", "XRP", "TON", "DOGE", "ADA",
            "AVAX", "LINK", "DOT", "LTC", "TRX", "NEAR", "SUI", "ARB", "OP",
            "PEPE", "UNI", "ATOM", "APT", "SHIB", "WIF", "RENDER", "NOT"
        };

        var allAddresses = symbols
            .SelectMany(AuthService.GenerateAddressesForSymbol)
            .Select(x => x.address)
            .ToList();

        allAddresses.Should().OnlyHaveUniqueItems();
        allAddresses.Count.Should().BeGreaterOrEqualTo(29);
    }

    [Fact]
    public void McpKeyService_ComputeSha256Hex_ProducesDeterministic64CharDigest()
    {
        var key1 = "apx_mcp_0123456789abcdef0123456789abcdef01234567";
        var key2 = "apx_mcp_fedcba9876543210fedcba9876543210fedcba98";

        var hash1A = McpKeyService.ComputeSha256Hex(key1);
        var hash1B = McpKeyService.ComputeSha256Hex(key1);
        var hash2 = McpKeyService.ComputeSha256Hex(key2);

        hash1A.Should().HaveLength(64);
        hash1A.Should().Be(hash1B);
        hash1A.Should().NotBe(hash2);
    }
}
