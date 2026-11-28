using System.Collections.Concurrent;
using System.Globalization;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Exchange.Application.DTOs.Market;
using Exchange.Application.Interfaces;
using Exchange.Infrastructure.Data;
using Exchange.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Exchange.Infrastructure.BackgroundServices;

/// <summary>
/// Connects to Bybit WebSocket v5 (spot), pre-warms PriceCache via REST,
/// maintains subscriptions for tickers, trades, and orderbooks,
/// sends heartbeat ping every 20s, auto-reconnects with exponential back-off,
/// and broadcasts real-time updates to SignalR clients.
/// </summary>
public class BybitWebSocketService : BackgroundService
{
    private readonly ILogger<BybitWebSocketService> _logger;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly PriceCache _priceCache;
    private readonly IHttpClientFactory _httpFactory;
    private readonly INotificationService _notifications;

    private static readonly Uri WsUri = new("wss://stream.bybit.com/v5/public/spot");
    private const int HeartbeatIntervalMs = 20_000;
    private const int MaxRetryDelayMs = 30_000;

    private readonly ConcurrentDictionary<string, long> _lastTickerBroadcastMs = new();
    private readonly ConcurrentDictionary<string, long> _lastBookBroadcastMs = new();

    private readonly object _bookLock = new();
    private readonly Dictionary<string, SortedDictionary<decimal, decimal>> _bids = new();
    private readonly Dictionary<string, SortedDictionary<decimal, decimal>> _asks = new();

    public event Action<string, decimal>? PriceUpdated;
    public event Action<string, MarketTradeDto>? TradeOccurred;

    public BybitWebSocketService(
        ILogger<BybitWebSocketService> logger,
        IServiceScopeFactory scopeFactory,
        PriceCache priceCache,
        IHttpClientFactory httpFactory,
        INotificationService notifications)
    {
        _logger = logger;
        _scopeFactory = scopeFactory;
        _priceCache = priceCache;
        _httpFactory = httpFactory;
        _notifications = notifications;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await WarmUpTickersFromRestAsync(stoppingToken);

        int retryDelay = 1000;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ConnectAndListenAsync(stoppingToken);
                retryDelay = 1000;
            }
            catch (OperationCanceledException) { break; }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Bybit WS disconnected. Reconnecting in {delay}ms", retryDelay);
                await Task.Delay(retryDelay, stoppingToken);
                retryDelay = Math.Min(retryDelay * 2, MaxRetryDelayMs);
            }
        }
    }

    private async Task WarmUpTickersFromRestAsync(CancellationToken ct)
    {
        try
        {
            var client = _httpFactory.CreateClient("Bybit");
            var json = await client.GetStringAsync("https://api.bybit.com/v5/market/tickers?category=spot", ct);
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("result", out var res) ||
                !res.TryGetProperty("list", out var list)) return;

            foreach (var item in list.EnumerateArray())
            {
                var symbol = ParseString(item, "symbol");
                if (!symbol.EndsWith("USDT", StringComparison.Ordinal)) continue;

                var lastPrice = ParseDecimal(item, "lastPrice");
                if (lastPrice <= 0) continue;

                _priceCache.UpdateFullTicker(new TickerData(
                    symbol,
                    lastPrice,
                    ParseDecimal(item, "price24hPcnt") * 100m,
                    ParseDecimal(item, "highPrice24h"),
                    ParseDecimal(item, "lowPrice24h"),
                    ParseDecimal(item, "volume24h"),
                    ParseDecimal(item, "turnover24h"),
                    ParseDecimal(item, "bid1Price", lastPrice),
                    ParseDecimal(item, "ask1Price", lastPrice),
                    DateTime.UtcNow));
            }
            _logger.LogInformation("Bybit REST warm-up loaded {count} tickers", _priceCache.GetAll().Count);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Initial Bybit REST warm-up failed; relying on WS stream");
        }
    }

    private async Task ConnectAndListenAsync(CancellationToken ct)
    {
        using var ws = new ClientWebSocket();
        ws.Options.KeepAliveInterval = TimeSpan.FromSeconds(25);
        await ws.ConnectAsync(WsUri, ct);
        _logger.LogInformation("Bybit WS v5 connected");

        var symbols = await GetActiveSymbolsAsync(ct);

        var args = symbols.SelectMany(s => new[]
        {
            $"tickers.{s}",
            $"publicTrade.{s}",
            $"orderbook.50.{s}"
        }).ToList();

        foreach (var chunk in args.Chunk(10))
        {
            await SendJsonAsync(ws, new { op = "subscribe", args = chunk }, ct);
        }

        using var pingTimer = new PeriodicTimer(TimeSpan.FromMilliseconds(HeartbeatIntervalMs));
        var buffer = new byte[1024 * 64];
        var readTask = ReadLoopAsync(ws, buffer, ct);
        var pingTask = PingLoopAsync(ws, pingTimer, ct);
        await Task.WhenAny(readTask, pingTask);
    }

    private async Task ReadLoopAsync(ClientWebSocket ws, byte[] buffer, CancellationToken ct)
    {
        var sb = new StringBuilder();
        while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
        {
            sb.Clear();
            WebSocketReceiveResult result;
            do
            {
                result = await ws.ReceiveAsync(buffer, ct);
                sb.Append(Encoding.UTF8.GetString(buffer, 0, result.Count));
            } while (!result.EndOfMessage);

            if (result.MessageType == WebSocketMessageType.Close) break;
            ProcessMessage(sb.ToString());
        }
    }

    private static async Task PingLoopAsync(ClientWebSocket ws, PeriodicTimer timer, CancellationToken ct)
    {
        while (await timer.WaitForNextTickAsync(ct))
        {
            if (ws.State != WebSocketState.Open) break;
            await SendJsonAsync(ws, new { op = "ping" }, ct);
        }
    }

    private void ProcessMessage(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;

            if (root.TryGetProperty("op", out var op))
            {
                var opStr = op.ValueKind == JsonValueKind.String ? op.GetString() : "";
                if (opStr == "pong" || opStr == "subscribe") return;
            }

            if (!root.TryGetProperty("topic", out var topicEl)) return;
            var topic = topicEl.GetString() ?? "";

            if (topic.StartsWith("tickers.", StringComparison.Ordinal))
            {
                ProcessTicker(root);
            }
            else if (topic.StartsWith("publicTrade.", StringComparison.Ordinal))
            {
                ProcessPublicTrade(root, topic);
            }
            else if (topic.StartsWith("orderbook.50.", StringComparison.Ordinal))
            {
                ProcessOrderBook(root, topic);
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Error parsing WS message");
        }
    }

    private void ProcessTicker(JsonElement root)
    {
        if (!root.TryGetProperty("data", out var data)) return;
        var symbol = ParseString(data, "symbol");
        if (string.IsNullOrEmpty(symbol)) return;

        var existing = _priceCache.GetAll().GetValueOrDefault(symbol);

        var lastPrice = HasProperty(data, "lastPrice") ? ParseDecimal(data, "lastPrice") : (existing?.LastPrice ?? 0m);
        if (lastPrice <= 0) return;

        var changePct = HasProperty(data, "price24hPcnt")
            ? ParseDecimal(data, "price24hPcnt") * 100m
            : (existing?.PriceChangePercent ?? 0m);
        var high24h = HasProperty(data, "highPrice24h") ? ParseDecimal(data, "highPrice24h") : (existing?.High24h ?? lastPrice);
        var low24h = HasProperty(data, "lowPrice24h") ? ParseDecimal(data, "lowPrice24h") : (existing?.Low24h ?? lastPrice);
        var vol24h = HasProperty(data, "volume24h") ? ParseDecimal(data, "volume24h") : (existing?.Volume24h ?? 0m);
        var turn24h = HasProperty(data, "turnover24h") ? ParseDecimal(data, "turnover24h") : (existing?.QuoteVolume24h ?? 0m);
        var bid1 = HasProperty(data, "bid1Price") ? ParseDecimal(data, "bid1Price") : (existing?.BidPrice ?? lastPrice);
        var ask1 = HasProperty(data, "ask1Price") ? ParseDecimal(data, "ask1Price") : (existing?.AskPrice ?? lastPrice);

        var ticker = new TickerData(
            symbol, lastPrice, changePct, high24h, low24h, vol24h, turn24h, bid1, ask1, DateTime.UtcNow);

        _priceCache.UpdateFullTicker(ticker);
        PriceUpdated?.Invoke(symbol, lastPrice);

        long nowMs = Environment.TickCount64;
        var prevMs = _lastTickerBroadcastMs.GetOrAdd(symbol, 0);
        if (nowMs - prevMs >= 250)
        {
            _lastTickerBroadcastMs[symbol] = nowMs;
            _ = _notifications.BroadcastTickerUpdateAsync(symbol, lastPrice, changePct);
        }
    }

    private void ProcessPublicTrade(JsonElement root, string topic)
    {
        var symbol = topic.Replace("publicTrade.", "");
        if (!root.TryGetProperty("data", out var dataArray) || dataArray.ValueKind != JsonValueKind.Array) return;

        foreach (var item in dataArray.EnumerateArray())
        {
            var side = ParseString(item, "S", "Buy");
            var price = ParseDecimal(item, "p");
            var qty = ParseDecimal(item, "v");
            var ts = ParseLong(item, "T");
            if (price <= 0 || qty <= 0) continue;

            var trade = new MarketTradeDto(
                symbol, price, qty, side,
                ts > 0 ? ts / 1000 : DateTimeOffset.UtcNow.ToUnixTimeSeconds());

            TradeOccurred?.Invoke(symbol, trade);
            _ = _notifications.BroadcastMarketTradeAsync(symbol, trade);
        }
    }

    private void ProcessOrderBook(JsonElement root, string topic)
    {
        var symbol = topic.Replace("orderbook.50.", "");
        var msgType = ParseString(root, "type", "snapshot");
        if (!root.TryGetProperty("data", out var data)) return;

        OrderBookDto? snapshotDto = null;
        lock (_bookLock)
        {
            if (msgType == "snapshot" || !_bids.ContainsKey(symbol))
            {
                _bids[symbol] = new SortedDictionary<decimal, decimal>(Comparer<decimal>.Create((a, b) => b.CompareTo(a)));
                _asks[symbol] = new SortedDictionary<decimal, decimal>();
            }

            var bidBook = _bids[symbol];
            var askBook = _asks[symbol];

            if (data.TryGetProperty("b", out var bArr) && bArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var entry in bArr.EnumerateArray())
                {
                    if (entry.ValueKind != JsonValueKind.Array) continue;
                    var list = entry.EnumerateArray().ToList();
                    if (list.Count < 2) continue;
                    decimal p = ParseElementDecimal(list[0]);
                    decimal q = ParseElementDecimal(list[1]);
                    if (p <= 0) continue;
                    if (q <= 0) bidBook.Remove(p);
                    else bidBook[p] = q;
                }
            }

            if (data.TryGetProperty("a", out var aArr) && aArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var entry in aArr.EnumerateArray())
                {
                    if (entry.ValueKind != JsonValueKind.Array) continue;
                    var list = entry.EnumerateArray().ToList();
                    if (list.Count < 2) continue;
                    decimal p = ParseElementDecimal(list[0]);
                    decimal q = ParseElementDecimal(list[1]);
                    if (p <= 0) continue;
                    if (q <= 0) askBook.Remove(p);
                    else askBook[p] = q;
                }
            }

            long nowMs = Environment.TickCount64;
            var prevMs = _lastBookBroadcastMs.GetOrAdd(symbol, 0);
            if (nowMs - prevMs >= 350)
            {
                _lastBookBroadcastMs[symbol] = nowMs;
                var topBids = bidBook.Take(25).Select(kv => new OrderBookLevel(kv.Key, kv.Value)).ToList();
                var topAsks = askBook.Take(25).Select(kv => new OrderBookLevel(kv.Key, kv.Value)).ToList();
                var lastP = _priceCache.GetPrice(symbol) ?? (topBids.FirstOrDefault()?.Price ?? 0m);
                snapshotDto = new OrderBookDto(symbol, topBids, topAsks, lastP);
            }
        }

        if (snapshotDto != null)
            _ = _notifications.BroadcastOrderBookAsync(symbol, snapshotDto);
    }

    private static bool HasProperty(JsonElement el, string key)
        => el.TryGetProperty(key, out var p) && p.ValueKind != JsonValueKind.Null && p.ValueKind != JsonValueKind.Undefined;

    private static decimal ParseElementDecimal(JsonElement prop)
    {
        if (prop.ValueKind == JsonValueKind.Number) return prop.GetDecimal();
        if (prop.ValueKind == JsonValueKind.String &&
            decimal.TryParse(prop.GetString(), NumberStyles.Any, CultureInfo.InvariantCulture, out var val))
            return val;
        return 0m;
    }

    private static decimal ParseDecimal(JsonElement el, string key, decimal fallback = 0m)
    {
        if (!el.TryGetProperty(key, out var prop)) return fallback;
        var val = ParseElementDecimal(prop);
        return val == 0m && fallback != 0m ? fallback : val;
    }

    private static long ParseLong(JsonElement el, string key)
    {
        if (!el.TryGetProperty(key, out var prop)) return 0;
        if (prop.ValueKind == JsonValueKind.Number) return prop.GetInt64();
        if (prop.ValueKind == JsonValueKind.String && long.TryParse(prop.GetString(), out var val)) return val;
        return 0;
    }

    private static string ParseString(JsonElement el, string key, string defaultVal = "")
    {
        if (!el.TryGetProperty(key, out var prop)) return defaultVal;
        if (prop.ValueKind == JsonValueKind.String) return prop.GetString() ?? defaultVal;
        return prop.ToString() ?? defaultVal;
    }

    private async Task<List<string>> GetActiveSymbolsAsync(CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.TradingPairs
            .Where(p => p.IsSpotActive || p.IsFuturesActive)
            .Select(p => p.Symbol)
            .ToListAsync(ct);
    }

    private static async Task SendJsonAsync(ClientWebSocket ws, object payload, CancellationToken ct)
    {
        var json = JsonSerializer.Serialize(payload);
        var bytes = Encoding.UTF8.GetBytes(json);
        await ws.SendAsync(bytes, WebSocketMessageType.Text, true, ct);
    }
}
