using System.Globalization;
using System.Text.Json;
using Exchange.Application.Common;
using Exchange.Application.DTOs.Market;
using Exchange.Application.Interfaces;
using Exchange.Domain.Entities;
using Exchange.Domain.Enums;
using Exchange.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Exchange.Infrastructure.Services;

public class MarketDataService : IMarketDataService
{
    private readonly AppDbContext _db;
    private readonly IPriceCache _priceCache;
    private readonly HttpClient _http;
    private readonly ILogger<MarketDataService> _logger;
    private const string BybitBase = "https://api.bybit.com";

    public MarketDataService(
        AppDbContext db,
        IPriceCache priceCache,
        IHttpClientFactory httpFactory,
        ILogger<MarketDataService> logger)
    {
        _db = db;
        _priceCache = priceCache;
        _http = httpFactory.CreateClient("Bybit");
        _logger = logger;
    }

    public async Task<Result<List<TickerDto>>> GetAllTickersAsync(CancellationToken ct = default)
    {
        var cached = _priceCache.GetAll();
        if (cached.Count >= 10)
        {
            var dtos = cached.Values.Select(MapTicker).ToList();
            return Result<List<TickerDto>>.Success(dtos);
        }

        try
        {
            var json = await _http.GetStringAsync($"{BybitBase}/v5/market/tickers?category=spot", ct);
            using var doc = JsonDocument.Parse(json);
            var tickers = new List<TickerDto>();
            foreach (var item in doc.RootElement.GetProperty("result").GetProperty("list").EnumerateArray())
            {
                var symbol = item.GetProperty("symbol").GetString() ?? "";
                if (!symbol.EndsWith("USDT", StringComparison.Ordinal)) continue;

                var t = new TickerData(
                    symbol,
                    ParseDecimal(item, "lastPrice"),
                    ParseDecimal(item, "price24hPcnt") * 100m,
                    ParseDecimal(item, "highPrice24h"),
                    ParseDecimal(item, "lowPrice24h"),
                    ParseDecimal(item, "volume24h"),
                    ParseDecimal(item, "turnover24h"),
                    ParseDecimal(item, "bid1Price"),
                    ParseDecimal(item, "ask1Price"),
                    DateTime.UtcNow);

                if (t.LastPrice > 0)
                    _priceCache.UpdateFullTicker(t);

                tickers.Add(MapTicker(t));
            }
            return Result<List<TickerDto>>.Success(tickers);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to fetch tickers from Bybit");
            if (cached.Count > 0)
                return Result<List<TickerDto>>.Success(cached.Values.Select(MapTicker).ToList());
            return Result<List<TickerDto>>.Failure("Не удалось загрузить рыночные котировки");
        }
    }

    public async Task<Result<TickerDto>> GetTickerAsync(string symbol, CancellationToken ct = default)
    {
        var cached = _priceCache.GetAll();
        if (cached.TryGetValue(symbol, out var t) && t.LastPrice > 0)
            return Result<TickerDto>.Success(MapTicker(t));

        try
        {
            var json = await _http.GetStringAsync($"{BybitBase}/v5/market/tickers?category=spot&symbol={symbol}", ct);
            using var doc = JsonDocument.Parse(json);
            var item = doc.RootElement.GetProperty("result").GetProperty("list")[0];
            var tickerData = new TickerData(
                symbol,
                ParseDecimal(item, "lastPrice"),
                ParseDecimal(item, "price24hPcnt") * 100m,
                ParseDecimal(item, "highPrice24h"),
                ParseDecimal(item, "lowPrice24h"),
                ParseDecimal(item, "volume24h"),
                ParseDecimal(item, "turnover24h"),
                ParseDecimal(item, "bid1Price"),
                ParseDecimal(item, "ask1Price"),
                DateTime.UtcNow);
            if (tickerData.LastPrice > 0)
                _priceCache.UpdateFullTicker(tickerData);
            return Result<TickerDto>.Success(MapTicker(tickerData));
        }
        catch
        {
            return Result<TickerDto>.Failure("Тикер не найден", 404);
        }
    }

    public async Task<Result<List<KlineDto>>> GetKlinesAsync(string symbol, string interval, int limit = 300, CancellationToken ct = default)
    {
        var bybitInterval = interval switch
        {
            "1m"  => "1",
            "5m"  => "5",
            "15m" => "15",
            "1h"  => "60",
            "4h"  => "240",
            "1d"  => "D",
            _     => interval
        };

        try
        {
            var url = $"{BybitBase}/v5/market/kline?category=spot&symbol={symbol}&interval={bybitInterval}&limit={limit}";
            var json = await _http.GetStringAsync(url, ct);
            using var doc = JsonDocument.Parse(json);
            var list = doc.RootElement.GetProperty("result").GetProperty("list");

            var klines = new List<KlineDto>();
            foreach (var item in list.EnumerateArray())
            {
                var arr = item.EnumerateArray().ToList();
                long.TryParse(arr[0].GetString(), out var tsMs);
                klines.Add(new KlineDto(
                    tsMs / 1000,
                    decimal.Parse(arr[1].GetString() ?? "0", CultureInfo.InvariantCulture),
                    decimal.Parse(arr[2].GetString() ?? "0", CultureInfo.InvariantCulture),
                    decimal.Parse(arr[3].GetString() ?? "0", CultureInfo.InvariantCulture),
                    decimal.Parse(arr[4].GetString() ?? "0", CultureInfo.InvariantCulture),
                    decimal.Parse(arr[5].GetString() ?? "0", CultureInfo.InvariantCulture)));
            }

            // CRITICAL: Bybit returns newest -> oldest; reverse to oldest -> newest for TradingView
            klines.Reverse();
            return Result<List<KlineDto>>.Success(klines);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to fetch klines for {symbol}", symbol);
            return Result<List<KlineDto>>.Failure("Не удалось загрузить график свечей");
        }
    }

    public async Task<Result<OrderBookDto>> GetOrderBookAsync(string symbol, CancellationToken ct = default)
    {
        try
        {
            var url = $"{BybitBase}/v5/market/orderbook?category=spot&symbol={symbol}&limit=25";
            var json = await _http.GetStringAsync(url, ct);
            using var doc = JsonDocument.Parse(json);
            var result = doc.RootElement.GetProperty("result");

            static OrderBookLevel ParseLevel(JsonElement el)
            {
                var arr = el.EnumerateArray().ToList();
                return new OrderBookLevel(
                    decimal.Parse(arr[0].GetString() ?? "0", CultureInfo.InvariantCulture),
                    decimal.Parse(arr[1].GetString() ?? "0", CultureInfo.InvariantCulture));
            }

            var bids = result.GetProperty("b").EnumerateArray().Select(ParseLevel).ToList();
            var asks = result.GetProperty("a").EnumerateArray().Select(ParseLevel).ToList();
            var currentPrice = _priceCache.GetPrice(symbol) ?? (bids.FirstOrDefault()?.Price ?? 0m);

            return Result<OrderBookDto>.Success(new OrderBookDto(symbol, bids, asks, currentPrice));
        }
        catch
        {
            return Result<OrderBookDto>.Failure("Не удалось загрузить стакан ордеров");
        }
    }

    public async Task<Result<List<MarketTradeDto>>> GetRecentTradesAsync(string symbol, int limit = 50, CancellationToken ct = default)
    {
        try
        {
            var json = await _http.GetStringAsync($"{BybitBase}/v5/market/recent-trade?category=spot&symbol={symbol}&limit={limit}", ct);
            using var doc = JsonDocument.Parse(json);
            var trades = doc.RootElement.GetProperty("result").GetProperty("list")
                .EnumerateArray()
                .Select(item => new MarketTradeDto(
                    symbol,
                    decimal.Parse(item.GetProperty("price").GetString() ?? "0", CultureInfo.InvariantCulture),
                    decimal.Parse(item.GetProperty("size").GetString() ?? "0", CultureInfo.InvariantCulture),
                    item.GetProperty("side").GetString() ?? "Buy",
                    long.Parse(item.GetProperty("time").GetString() ?? "0") / 1000))
                .ToList();
            return Result<List<MarketTradeDto>>.Success(trades);
        }
        catch
        {
            return Result<List<MarketTradeDto>>.Failure("Не удалось загрузить ленту сделок");
        }
    }

    public async Task<Result<List<TradingPairInfoDto>>> GetTradingPairsAsync(CancellationToken ct = default)
    {
        var pairs = await _db.TradingPairs
            .Include(p => p.BaseAsset).Include(p => p.QuoteAsset)
            .Where(p => p.IsSpotActive || p.IsFuturesActive)
            .OrderBy(p => p.Symbol)
            .ToListAsync(ct);

        var dtos = pairs.Select(p => new TradingPairInfoDto(
            p.Id, p.Symbol, p.BaseAsset.Symbol, p.QuoteAsset.Symbol,
            p.BaseAsset.PrecisionPrice, p.BaseAsset.PrecisionQty,
            p.MinQty, p.MinNotional, p.MaxLeverage, p.IsSpotActive, p.IsFuturesActive)).ToList();

        return Result<List<TradingPairInfoDto>>.Success(dtos);
    }

    public async Task<Result<List<string>>> GetUserFavoritesAsync(Guid userId, CancellationToken ct = default)
    {
        var symbols = await _db.FavoritePairs
            .Include(f => f.TradingPair)
            .Where(f => f.UserId == userId)
            .Select(f => f.TradingPair.Symbol)
            .ToListAsync(ct);
        return Result<List<string>>.Success(symbols);
    }

    public async Task<Result<List<string>>> ToggleFavoriteAsync(Guid userId, string symbol, CancellationToken ct = default)
    {
        var pair = await _db.TradingPairs.FirstOrDefaultAsync(p => p.Symbol == symbol, ct);
        if (pair == null) return Result<List<string>>.Failure("Пара не найдена", 404);

        var existing = await _db.FavoritePairs
            .FirstOrDefaultAsync(f => f.UserId == userId && f.TradingPairId == pair.Id, ct);

        if (existing != null)
            _db.FavoritePairs.Remove(existing);
        else
            _db.FavoritePairs.Add(new FavoritePair { UserId = userId, TradingPairId = pair.Id });

        await _db.SaveChangesAsync(ct);
        return await GetUserFavoritesAsync(userId, ct);
    }

    public async Task<Result<PortfolioAnalyticsDto>> GetPortfolioAnalyticsAsync(Guid userId, CancellationToken ct = default)
    {
        var wallets = await _db.Wallets.Include(w => w.Asset).Where(w => w.UserId == userId).ToListAsync(ct);
        var trades = await _db.Trades.Include(t => t.TradingPair).Where(t => t.UserId == userId).OrderBy(t => t.CreatedAt).ToListAsync(ct);
        var positions = await _db.FuturesPositions.Include(p => p.TradingPair).Where(p => p.UserId == userId).ToListAsync(ct);

        // Group balances across Spot & Futures by asset symbol + open futures margin/unrealized PnL
        var assetValues = new Dictionary<string, decimal>(StringComparer.OrdinalIgnoreCase);
        foreach (var w in wallets)
        {
            decimal val = w.Asset.Symbol == "USDT"
                ? w.TotalBalance
                : w.TotalBalance * (_priceCache.GetPrice(w.Asset.Symbol + "USDT") ?? 0m);
            if (val > 0)
                assetValues[w.Asset.Symbol] = assetValues.GetValueOrDefault(w.Asset.Symbol) + val;
        }

        // Add open futures positions equity (InitialMargin + UnrealizedPnL)
        foreach (var openPos in positions.Where(p => p.Status == PositionStatus.Open))
        {
            var mark = _priceCache.GetPrice(openPos.TradingPair.Symbol) ?? openPos.EntryPrice;
            var posEquity = Math.Max(0m, openPos.InitialMargin + openPos.CalculateUnrealizedPnl(mark));
            if (posEquity > 0)
                assetValues["USDT"] = assetValues.GetValueOrDefault("USDT") + posEquity;
        }

        decimal totalUsdt = assetValues.Values.Sum();
        var allocations = assetValues
            .OrderByDescending(kv => kv.Value)
            .Select(kv => new AssetAllocationDto(
                kv.Key,
                kv.Value,
                totalUsdt > 0 ? kv.Value / totalUsdt * 100m : 0m))
            .ToList();

        var realizedTrades = trades.Where(t => t.RealizedPnl.HasValue).ToList();
        decimal totalPnl = realizedTrades.Sum(t => t.RealizedPnl!.Value);
        decimal totalCommissions = trades.Sum(t => t.Commission);

        int winTrades = realizedTrades.Count(t => t.RealizedPnl!.Value > 0);
        int lossTrades = realizedTrades.Count(t => t.RealizedPnl!.Value < 0);
        int totalTrades = trades.Count;
        int closedCount = winTrades + lossTrades;
        decimal winRate = closedCount > 0 ? (decimal)winTrades / closedCount * 100m : 0m;
        decimal bestTrade = realizedTrades.Any() ? Math.Max(0m, realizedTrades.Max(t => t.RealizedPnl!.Value)) : 0m;
        decimal worstTrade = realizedTrades.Any() ? Math.Min(0m, realizedTrades.Min(t => t.RealizedPnl!.Value)) : 0m;

        // Build chronological equity curve ending at current totalUsdt
        var equityCurve = new List<EquityPointDto>();
        decimal baseSeed = Math.Max(25000m, totalUsdt - totalPnl);
        equityCurve.Add(new EquityPointDto(
            trades.FirstOrDefault()?.CreatedAt.AddHours(-1) ?? DateTime.UtcNow.AddDays(-1),
            baseSeed));

        decimal runningEquity = baseSeed;
        foreach (var grp in realizedTrades.GroupBy(t => new DateTime(t.CreatedAt.Year, t.CreatedAt.Month, t.CreatedAt.Day, t.CreatedAt.Hour, 0, 0, DateTimeKind.Utc)).OrderBy(g => g.Key))
        {
            runningEquity += grp.Sum(t => t.RealizedPnl!.Value);
            equityCurve.Add(new EquityPointDto(grp.Key, Math.Max(0m, runningEquity)));
        }

        equityCurve.Add(new EquityPointDto(DateTime.UtcNow, totalUsdt));

        return Result<PortfolioAnalyticsDto>.Success(new PortfolioAnalyticsDto(
            totalUsdt, allocations, totalPnl, winRate, totalTrades, winTrades, lossTrades,
            bestTrade, worstTrade, totalCommissions, equityCurve));
    }

    public decimal? GetCachedPrice(string symbol) => _priceCache.GetPrice(symbol);

    private static TickerDto MapTicker(TickerData t) => new(
        t.Symbol, t.LastPrice, t.PriceChangePercent,
        t.High24h, t.Low24h, t.Volume24h, t.QuoteVolume24h, t.BidPrice, t.AskPrice);

    private static decimal ParseDecimal(JsonElement el, string key)
    {
        if (el.TryGetProperty(key, out var v))
        {
            if (v.ValueKind == JsonValueKind.Number) return v.GetDecimal();
            if (v.ValueKind == JsonValueKind.String &&
                decimal.TryParse(v.GetString(), NumberStyles.Any, CultureInfo.InvariantCulture, out var r))
                return r;
        }
        return 0m;
    }
}
