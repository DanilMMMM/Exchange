using System.Globalization;
using System.Text;
using Exchange.Application.Common;
using Exchange.Application.DTOs.Orders;
using Exchange.Application.Interfaces;
using Exchange.Domain.Entities;
using Exchange.Domain.Enums;
using Exchange.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace Exchange.Infrastructure.Services;

public class OrderService : IOrderService
{
    private readonly AppDbContext _db;
    private readonly IPriceCache _priceCache;
    private readonly IMarketDataService _marketData;
    private readonly INotificationService _notifications;

    public OrderService(
        AppDbContext db,
        IPriceCache priceCache,
        IMarketDataService marketData,
        INotificationService notifications)
    {
        _db = db;
        _priceCache = priceCache;
        _marketData = marketData;
        _notifications = notifications;
    }

    public async Task<Result<OrderDto>> PlaceOrderAsync(Guid userId, PlaceOrderRequest req, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(req.Symbol))
            return Result<OrderDto>.Failure("Не указана торговая пара");
        if (req.Quantity <= 0)
            return Result<OrderDto>.Failure("Количество ордера должно быть больше 0");
        if (req.OrderType == OrderType.Limit && (!req.Price.HasValue || req.Price.Value <= 0))
            return Result<OrderDto>.Failure("Для лимитного ордера укажите корректную цену больше 0");

        var pair = await _db.TradingPairs
            .Include(p => p.BaseAsset)
            .Include(p => p.QuoteAsset)
            .FirstOrDefaultAsync(p => p.Symbol == req.Symbol && p.IsSpotActive, ct);
        if (pair == null)
            return Result<OrderDto>.Failure("Торговая пара не найдена или недоступна для спотовой торговли");

        if (req.Quantity < pair.MinQty)
            return Result<OrderDto>.Failure($"Минимальное количество: {pair.MinQty:G29} {pair.BaseAsset.Symbol}");
        if (req.Quantity > pair.MaxQty)
            return Result<OrderDto>.Failure($"Превышено максимальное количество ордера ({pair.MaxQty:G29})");

        var currentPrice = _priceCache.GetPrice(req.Symbol);
        if (currentPrice == null || currentPrice <= 0)
        {
            var tickerRes = await _marketData.GetTickerAsync(req.Symbol, ct);
            if (!tickerRes.IsSuccess || tickerRes.Data == null || tickerRes.Data.LastPrice <= 0)
                return Result<OrderDto>.Failure($"Котировки для {req.Symbol} временно недоступны");
            currentPrice = tickerRes.Data.LastPrice;
        }

        decimal fillPrice = req.OrderType == OrderType.Market ? currentPrice.Value : req.Price!.Value;
        decimal notional = fillPrice * req.Quantity;

        if (notional < pair.MinNotional)
            return Result<OrderDto>.Failure($"Минимальная сумма ордера: {pair.MinNotional:F2} USDT (сейчас {notional:F2} USDT)");

        var tpslErr = ValidationHelper.ValidateTpSl(req.Side == OrderSide.Buy, fillPrice, req.TakeProfit, req.StopLoss);
        if (tpslErr != null)
            return Result<OrderDto>.Failure(tpslErr);

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var feeRate = req.OrderType == OrderType.Market ? pair.TakerFee : pair.MakerFee;
            var fee = notional * feeRate;
            decimal lockedAmount;

            if (req.Side == OrderSide.Buy)
            {
                lockedAmount = notional + fee;
                var quoteWallet = await _db.Wallets.FirstOrDefaultAsync(
                    w => w.UserId == userId && w.WalletType == WalletType.Spot && w.AssetId == pair.QuoteAssetId, ct);
                if (quoteWallet == null || quoteWallet.AvailableBalance < lockedAmount)
                    return Result<OrderDto>.Failure($"Недостаточно средств на Спотовом счёте. Требуется {lockedAmount:F2} USDT");
                quoteWallet.AvailableBalance -= lockedAmount;
                quoteWallet.LockedBalance += lockedAmount;
                quoteWallet.UpdatedAt = DateTime.UtcNow;
            }
            else
            {
                lockedAmount = req.Quantity;
                var baseWallet = await _db.Wallets.FirstOrDefaultAsync(
                    w => w.UserId == userId && w.WalletType == WalletType.Spot && w.AssetId == pair.BaseAssetId, ct);
                if (baseWallet == null || baseWallet.AvailableBalance < lockedAmount)
                    return Result<OrderDto>.Failure($"Недостаточно {pair.BaseAsset.Symbol} на Спотовом счёте");
                baseWallet.AvailableBalance -= lockedAmount;
                baseWallet.LockedBalance += lockedAmount;
                baseWallet.UpdatedAt = DateTime.UtcNow;
            }

            var order = new Order
            {
                UserId = userId,
                TradingPairId = pair.Id,
                OrderType = req.OrderType,
                MarketType = MarketType.Spot,
                Side = req.Side,
                Price = req.OrderType == OrderType.Market ? null : req.Price,
                Quantity = req.Quantity,
                TakeProfit = req.TakeProfit,
                StopLoss = req.StopLoss,
                LockedAmount = lockedAmount,
                ClientOrderId = req.ClientOrderId
            };

            if (req.OrderType == OrderType.Market)
            {
                order.Status = OrderStatus.Filled;
                order.FilledQuantity = req.Quantity;
                order.AvgFillPrice = fillPrice;
                order.Commission = fee;
                order.FilledAt = DateTime.UtcNow;

                decimal? realizedPnl = null;
                if (req.Side == OrderSide.Sell)
                {
                    // Estimate realized PnL based on weighted average buy price on Spot
                    var buyTrades = await _db.Trades
                        .Where(t => t.UserId == userId && t.TradingPairId == pair.Id && t.MarketType == MarketType.Spot && t.Side == OrderSide.Buy)
                        .ToListAsync(ct);
                    var totalBoughtQty = buyTrades.Sum(t => t.Quantity);
                    if (totalBoughtQty > 0)
                    {
                        var avgBuyPrice = buyTrades.Sum(t => t.Total) / totalBoughtQty;
                        realizedPnl = (fillPrice - avgBuyPrice) * req.Quantity - fee;
                    }
                }

                var trade = new Trade
                {
                    OrderId = order.Id,
                    UserId = userId,
                    TradingPairId = pair.Id,
                    MarketType = MarketType.Spot,
                    Side = req.Side,
                    Price = fillPrice,
                    Quantity = req.Quantity,
                    Total = notional,
                    Commission = fee,
                    CommissionAsset = "USDT",
                    RealizedPnl = realizedPnl
                };
                _db.Trades.Add(trade);
                _db.Orders.Add(order);

                if (req.Side == OrderSide.Buy)
                {
                    var quoteWallet = await _db.Wallets.FirstAsync(
                        w => w.UserId == userId && w.WalletType == WalletType.Spot && w.AssetId == pair.QuoteAssetId, ct);
                    var baseWallet = await EnsureWalletAsync(userId, WalletType.Spot, pair.BaseAssetId, ct);
                    quoteWallet.LockedBalance -= lockedAmount;
                    baseWallet.AvailableBalance += req.Quantity;
                    baseWallet.UpdatedAt = DateTime.UtcNow;
                }
                else
                {
                    var baseWallet = await _db.Wallets.FirstAsync(
                        w => w.UserId == userId && w.WalletType == WalletType.Spot && w.AssetId == pair.BaseAssetId, ct);
                    var quoteWallet = await EnsureWalletAsync(userId, WalletType.Spot, pair.QuoteAssetId, ct);
                    baseWallet.LockedBalance -= lockedAmount;
                    quoteWallet.AvailableBalance += notional - fee;
                    quoteWallet.UpdatedAt = DateTime.UtcNow;
                }
            }
            else
            {
                _db.Orders.Add(order);
            }

            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            if (order.Status == OrderStatus.Filled)
                await _notifications.NotifyOrderFilledAsync(userId, order.Id, pair.Symbol, fillPrice);

            return Result<OrderDto>.Success(MapOrder(order, pair.Symbol), 201);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<Result> CancelOrderAsync(Guid userId, Guid orderId, CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var order = await _db.Orders
                .Include(o => o.TradingPair).ThenInclude(p => p.BaseAsset)
                .Include(o => o.TradingPair).ThenInclude(p => p.QuoteAsset)
                .FirstOrDefaultAsync(o => o.Id == orderId && o.UserId == userId, ct);
            if (order == null) return Result.Failure("Ордер не найден", 404);
            if (order.Status != OrderStatus.Open) return Result.Failure("Ордер уже исполнен или отменён");

            order.Status = OrderStatus.Cancelled;
            order.UpdatedAt = DateTime.UtcNow;

            if (order.MarketType == MarketType.Futures)
            {
                var usdtWallet = await _db.Wallets.FirstAsync(
                    w => w.UserId == userId && w.WalletType == WalletType.Futures && w.AssetId == order.TradingPair.QuoteAssetId, ct);
                usdtWallet.LockedBalance = Math.Max(0, usdtWallet.LockedBalance - order.LockedAmount);
                usdtWallet.AvailableBalance += order.LockedAmount;
                usdtWallet.UpdatedAt = DateTime.UtcNow;
            }
            else if (order.Side == OrderSide.Buy)
            {
                var quoteWallet = await _db.Wallets.FirstAsync(
                    w => w.UserId == userId && w.WalletType == WalletType.Spot && w.AssetId == order.TradingPair.QuoteAssetId, ct);
                quoteWallet.LockedBalance = Math.Max(0, quoteWallet.LockedBalance - order.LockedAmount);
                quoteWallet.AvailableBalance += order.LockedAmount;
                quoteWallet.UpdatedAt = DateTime.UtcNow;
            }
            else
            {
                var baseWallet = await _db.Wallets.FirstAsync(
                    w => w.UserId == userId && w.WalletType == WalletType.Spot && w.AssetId == order.TradingPair.BaseAssetId, ct);
                baseWallet.LockedBalance = Math.Max(0, baseWallet.LockedBalance - order.LockedAmount);
                baseWallet.AvailableBalance += order.LockedAmount;
                baseWallet.UpdatedAt = DateTime.UtcNow;
            }

            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return Result.Success();
        }
        catch { await tx.RollbackAsync(ct); throw; }
    }

    public async Task<Result<List<OrderDto>>> GetOpenOrdersAsync(Guid userId, CancellationToken ct = default)
    {
        var orders = await _db.Orders
            .Include(o => o.TradingPair)
            .Where(o => o.UserId == userId && o.Status == OrderStatus.Open)
            .OrderByDescending(o => o.CreatedAt)
            .ToListAsync(ct);
        return Result<List<OrderDto>>.Success(orders.Select(o => MapOrder(o, o.TradingPair.Symbol)).ToList());
    }

    public async Task<Result<List<OrderDto>>> GetOrderHistoryAsync(Guid userId, int page = 1, int pageSize = 50, CancellationToken ct = default)
    {
        var orders = await _db.Orders
            .Include(o => o.TradingPair)
            .Where(o => o.UserId == userId)
            .OrderByDescending(o => o.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(ct);
        return Result<List<OrderDto>>.Success(orders.Select(o => MapOrder(o, o.TradingPair.Symbol)).ToList());
    }

    public async Task<Result<List<TradeDto>>> GetTradeHistoryAsync(Guid userId, int page = 1, int pageSize = 50, CancellationToken ct = default)
    {
        var trades = await _db.Trades
            .Include(t => t.TradingPair)
            .Where(t => t.UserId == userId)
            .OrderByDescending(t => t.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(ct);
        return Result<List<TradeDto>>.Success(trades.Select(MapTrade).ToList());
    }

    public async Task<Result<byte[]>> ExportTradesToCsvAsync(Guid userId, CancellationToken ct = default)
    {
        var trades = await _db.Trades
            .Include(t => t.TradingPair)
            .Where(t => t.UserId == userId)
            .OrderByDescending(t => t.CreatedAt)
            .ToListAsync(ct);

        var sb = new StringBuilder();
        sb.AppendLine("Date,Symbol,MarketType,Side,Direction,Price,Quantity,TotalUSDT,CommissionUSDT,RealizedPnLUSDT");
        foreach (var t in trades)
        {
            sb.AppendLine(string.Join(",",
                t.CreatedAt.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
                t.TradingPair.Symbol,
                t.MarketType,
                t.Side,
                t.Direction?.ToString() ?? "",
                t.Price.ToString("F6", CultureInfo.InvariantCulture),
                t.Quantity.ToString("F6", CultureInfo.InvariantCulture),
                t.Total.ToString("F4", CultureInfo.InvariantCulture),
                t.Commission.ToString("F6", CultureInfo.InvariantCulture),
                t.RealizedPnl?.ToString("F4", CultureInfo.InvariantCulture) ?? ""));
        }

        return Result<byte[]>.Success(Encoding.UTF8.GetBytes(sb.ToString()));
    }

    private async Task<Wallet> EnsureWalletAsync(Guid userId, WalletType type, Guid assetId, CancellationToken ct)
    {
        var w = await _db.Wallets.FirstOrDefaultAsync(x =>
            x.UserId == userId && x.WalletType == type && x.AssetId == assetId, ct);
        if (w == null)
        {
            w = new Wallet { UserId = userId, WalletType = type, AssetId = assetId };
            _db.Wallets.Add(w);
        }
        return w;
    }

    private static OrderDto MapOrder(Order o, string symbol) => new(
        o.Id, symbol, o.OrderType.ToString(), o.MarketType.ToString(),
        o.Side.ToString(), o.Direction?.ToString(), o.Status.ToString(),
        o.Price, o.Quantity, o.FilledQuantity, o.AvgFillPrice,
        o.Leverage, o.TakeProfit, o.StopLoss, o.Commission,
        o.CreatedAt, o.FilledAt);

    private static TradeDto MapTrade(Trade t) => new(
        t.Id, t.TradingPair?.Symbol ?? "", t.MarketType.ToString(), t.Side.ToString(),
        t.Direction?.ToString(), t.Price, t.Quantity, t.Total,
        t.Commission, t.RealizedPnl, t.CreatedAt);
}
