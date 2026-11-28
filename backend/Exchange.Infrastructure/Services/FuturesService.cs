using Exchange.Application.Common;
using Exchange.Application.DTOs.Orders;
using Exchange.Application.Interfaces;
using Exchange.Domain.Entities;
using Exchange.Domain.Enums;
using Exchange.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace Exchange.Infrastructure.Services;

public class FuturesService : IFuturesService
{
    private readonly AppDbContext _db;
    private readonly IPriceCache _priceCache;
    private readonly IMarketDataService _marketData;
    private readonly INotificationService _notifications;
    private const decimal MMR = 0.005m;

    public FuturesService(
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

    public async Task<Result<FuturesPositionDto>> OpenPositionAsync(Guid userId, PlaceOrderRequest req, CancellationToken ct = default)
    {
        if (req.Direction == null)
            return Result<FuturesPositionDto>.Failure("Укажите направление позиции (Long или Short)");
        if (req.Leverage == null || req.Leverage < 1 || req.Leverage > 50)
            return Result<FuturesPositionDto>.Failure("Кредитное плечо должно быть в диапазоне от 1x до 50x");
        if (req.Quantity <= 0)
            return Result<FuturesPositionDto>.Failure("Объём позиции должен быть больше 0");
        if (req.OrderType == OrderType.Limit && (!req.Price.HasValue || req.Price.Value <= 0))
            return Result<FuturesPositionDto>.Failure("Для лимитного ордера укажите корректную цену");

        var pair = await _db.TradingPairs
            .Include(p => p.BaseAsset).Include(p => p.QuoteAsset)
            .FirstOrDefaultAsync(p => p.Symbol == req.Symbol && p.IsFuturesActive, ct);
        if (pair == null)
            return Result<FuturesPositionDto>.Failure("Торговая пара не найдена или фьючерсы отключены");

        if (req.Leverage > pair.MaxLeverage)
            return Result<FuturesPositionDto>.Failure($"Максимальное плечо для {pair.Symbol}: {pair.MaxLeverage}x");
        if (req.Quantity < pair.MinQty)
            return Result<FuturesPositionDto>.Failure($"Минимальный размер позиции: {pair.MinQty:G29} {pair.BaseAsset.Symbol}");

        var currentPrice = _priceCache.GetPrice(req.Symbol);
        if (currentPrice == null || currentPrice <= 0)
        {
            var tickerRes = await _marketData.GetTickerAsync(req.Symbol, ct);
            if (!tickerRes.IsSuccess || tickerRes.Data == null || tickerRes.Data.LastPrice <= 0)
                return Result<FuturesPositionDto>.Failure($"Котировки для {req.Symbol} временно недоступны");
            currentPrice = tickerRes.Data.LastPrice;
        }

        var fillPrice = req.OrderType == OrderType.Market ? currentPrice.Value : req.Price!.Value;
        var notional = fillPrice * req.Quantity;

        if (notional < pair.MinNotional)
            return Result<FuturesPositionDto>.Failure($"Минимальный объём позиции: {pair.MinNotional:F2} USDT");

        var liqPrice = CalculateLiquidationPrice(fillPrice, req.Leverage.Value, req.Direction.Value);
        var tpslErr = ValidationHelper.ValidateTpSl(
            req.Direction.Value == Direction.Long,
            fillPrice,
            req.TakeProfit,
            req.StopLoss,
            liqPrice);
        if (tpslErr != null)
            return Result<FuturesPositionDto>.Failure(tpslErr);

        var initialMargin = notional / req.Leverage.Value;
        var maintenanceMargin = notional * MMR;
        var feeRate = req.OrderType == OrderType.Market ? pair.FuturesTakerFee : pair.FuturesMakerFee;
        var fee = notional * feeRate;
        var totalRequired = initialMargin + fee;

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var usdtAsset = await _db.Assets.FirstAsync(a => a.Symbol == "USDT", ct);
            var wallet = await _db.Wallets.FirstOrDefaultAsync(
                w => w.UserId == userId && w.WalletType == WalletType.Futures && w.AssetId == usdtAsset.Id, ct);
            if (wallet == null || wallet.AvailableBalance < totalRequired)
                return Result<FuturesPositionDto>.Failure(
                    $"Недостаточно маржи на Фьючерсном счёте. Требуется {totalRequired:F2} USDT (доступно {(wallet?.AvailableBalance ?? 0m):F2} USDT). Переведите USDT со Спота!");

            if (req.OrderType == OrderType.Limit)
            {
                // Lock margin in Futures wallet & create open Limit Order for MatchingEngine
                wallet.AvailableBalance -= totalRequired;
                wallet.LockedBalance += totalRequired;
                wallet.UpdatedAt = DateTime.UtcNow;

                var limitOrder = new Order
                {
                    UserId = userId,
                    TradingPairId = pair.Id,
                    OrderType = OrderType.Limit,
                    MarketType = MarketType.Futures,
                    Side = req.Direction == Direction.Long ? OrderSide.Buy : OrderSide.Sell,
                    Direction = req.Direction,
                    Leverage = req.Leverage,
                    Price = req.Price,
                    Quantity = req.Quantity,
                    TakeProfit = req.TakeProfit,
                    StopLoss = req.StopLoss,
                    Status = OrderStatus.Open,
                    LockedAmount = totalRequired,
                    ClientOrderId = req.ClientOrderId
                };
                _db.Orders.Add(limitOrder);

                await _db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);

                var pendingDto = new FuturesPositionDto(
                    limitOrder.Id, pair.Symbol, req.Direction.Value.ToString(), "LimitPending",
                    req.Leverage.Value, fillPrice, req.Quantity, initialMargin, liqPrice,
                    req.TakeProfit, req.StopLoss, fee, 0m, 0m, currentPrice.Value, DateTime.UtcNow);
                return Result<FuturesPositionDto>.Success(pendingDto, 201);
            }

            // Market Order: open position immediately
            wallet.AvailableBalance -= totalRequired;
            wallet.UpdatedAt = DateTime.UtcNow;

            var position = new FuturesPosition
            {
                UserId = userId,
                TradingPairId = pair.Id,
                Direction = req.Direction.Value,
                Leverage = req.Leverage.Value,
                EntryPrice = fillPrice,
                Quantity = req.Quantity,
                InitialMargin = initialMargin,
                MaintenanceMargin = maintenanceMargin,
                LiquidationPrice = liqPrice,
                TakeProfit = req.TakeProfit,
                StopLoss = req.StopLoss,
                Commission = fee,
                TradingPair = pair
            };
            _db.FuturesPositions.Add(position);

            var order = new Order
            {
                UserId = userId,
                TradingPairId = pair.Id,
                OrderType = OrderType.Market,
                MarketType = MarketType.Futures,
                Side = req.Direction == Direction.Long ? OrderSide.Buy : OrderSide.Sell,
                Direction = req.Direction,
                Leverage = req.Leverage,
                Price = null,
                Quantity = req.Quantity,
                TakeProfit = req.TakeProfit,
                StopLoss = req.StopLoss,
                Status = OrderStatus.Filled,
                FilledQuantity = req.Quantity,
                AvgFillPrice = fillPrice,
                Commission = fee,
                FilledAt = DateTime.UtcNow
            };
            _db.Orders.Add(order);

            var openTrade = new Trade
            {
                OrderId = order.Id,
                UserId = userId,
                TradingPairId = pair.Id,
                MarketType = MarketType.Futures,
                Side = order.Side,
                Direction = req.Direction,
                Price = fillPrice,
                Quantity = req.Quantity,
                Total = notional,
                Commission = fee,
                CommissionAsset = "USDT",
                RealizedPnl = null
            };
            _db.Trades.Add(openTrade);

            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            var dto = MapPosition(position, _priceCache.GetPrice(pair.Symbol) ?? fillPrice);
            return Result<FuturesPositionDto>.Success(dto, 201);
        }
        catch { await tx.RollbackAsync(ct); throw; }
    }

    public async Task<Result> ClosePositionAsync(Guid userId, ClosePositionRequest req, CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var pos = await _db.FuturesPositions
                .Include(p => p.TradingPair)
                .FirstOrDefaultAsync(p => p.Id == req.PositionId && p.UserId == userId, ct);
            if (pos == null) return Result.Failure("Позиция не найдена", 404);
            if (pos.Status != PositionStatus.Open) return Result.Failure("Позиция уже закрыта");

            var closePrice = _priceCache.GetPrice(pos.TradingPair.Symbol);
            if (closePrice == null || closePrice <= 0)
            {
                var tRes = await _marketData.GetTickerAsync(pos.TradingPair.Symbol, ct);
                closePrice = tRes.Data?.LastPrice ?? pos.EntryPrice;
            }

            var closeQty = req.Quantity ?? pos.Quantity;
            if (closeQty <= 0 || closeQty > pos.Quantity)
                return Result.Failure("Некорректный объём для закрытия позиции");

            var isPartial = closeQty < pos.Quantity;
            var closeNotional = closePrice.Value * closeQty;
            var closeFee = closeNotional * pos.TradingPair.FuturesTakerFee;

            var grossPnl = pos.Direction == Direction.Long
                ? (closePrice.Value - pos.EntryPrice) * closeQty
                : (pos.EntryPrice - closePrice.Value) * closeQty;
            var netPnl = grossPnl - closeFee;

            var marginToReturn = isPartial
                ? pos.InitialMargin * (closeQty / pos.Quantity)
                : pos.InitialMargin;

            var usdtAsset = await _db.Assets.FirstAsync(a => a.Symbol == "USDT", ct);
            var wallet = await _db.Wallets.FirstAsync(
                w => w.UserId == userId && w.WalletType == WalletType.Futures && w.AssetId == usdtAsset.Id, ct);

            var payout = Math.Max(0m, marginToReturn + netPnl);
            wallet.AvailableBalance += payout;
            wallet.UpdatedAt = DateTime.UtcNow;

            var closeSide = pos.Direction == Direction.Long ? OrderSide.Sell : OrderSide.Buy;
            var closeOrder = new Order
            {
                UserId = userId,
                TradingPairId = pos.TradingPairId,
                OrderType = OrderType.Market,
                MarketType = MarketType.Futures,
                Side = closeSide,
                Direction = pos.Direction,
                Leverage = pos.Leverage,
                Quantity = closeQty,
                Status = OrderStatus.Filled,
                FilledQuantity = closeQty,
                AvgFillPrice = closePrice.Value,
                Commission = closeFee,
                FilledAt = DateTime.UtcNow
            };
            _db.Orders.Add(closeOrder);

            var closeTrade = new Trade
            {
                OrderId = closeOrder.Id,
                UserId = userId,
                TradingPairId = pos.TradingPairId,
                MarketType = MarketType.Futures,
                Side = closeSide,
                Direction = pos.Direction,
                Price = closePrice.Value,
                Quantity = closeQty,
                Total = closeNotional,
                Commission = closeFee,
                CommissionAsset = "USDT",
                RealizedPnl = netPnl
            };
            _db.Trades.Add(closeTrade);

            if (isPartial)
            {
                pos.Quantity -= closeQty;
                pos.InitialMargin -= marginToReturn;
                pos.MaintenanceMargin = pos.Quantity * closePrice.Value * MMR;
                pos.Commission += closeFee;
                pos.RealizedPnl += netPnl;
                pos.UpdatedAt = DateTime.UtcNow;
                pos.Version++;
            }
            else
            {
                pos.Status = PositionStatus.Closed;
                pos.ClosePrice = closePrice.Value;
                pos.CloseReason = CloseReason.Manual;
                pos.Commission += closeFee;
                pos.RealizedPnl += netPnl;
                pos.ClosedAt = DateTime.UtcNow;
                pos.UpdatedAt = DateTime.UtcNow;
                pos.Version++;
            }

            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            await _notifications.NotifyPositionClosedAsync(
                userId, pos.Id, pos.TradingPair.Symbol, closePrice.Value, netPnl,
                isPartial ? CloseReason.PartialClose : CloseReason.Manual);
            return Result.Success();
        }
        catch { await tx.RollbackAsync(ct); throw; }
    }

    public async Task<Result> EditTpSlAsync(Guid userId, EditPositionTpSlRequest req, CancellationToken ct = default)
    {
        var pos = await _db.FuturesPositions
            .Include(p => p.TradingPair)
            .FirstOrDefaultAsync(p => p.Id == req.PositionId && p.UserId == userId, ct);
        if (pos == null) return Result.Failure("Позиция не найдена", 404);
        if (pos.Status != PositionStatus.Open) return Result.Failure("Позиция уже закрыта");

        var currentPrice = _priceCache.GetPrice(pos.TradingPair.Symbol) ?? pos.EntryPrice;
        var err = ValidationHelper.ValidateTpSl(
            pos.Direction == Direction.Long,
            currentPrice,
            req.TakeProfit,
            req.StopLoss,
            pos.LiquidationPrice);
        if (err != null) return Result.Failure(err);

        pos.TakeProfit = req.TakeProfit;
        pos.StopLoss = req.StopLoss;
        pos.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<List<FuturesPositionDto>>> GetOpenPositionsAsync(Guid userId, CancellationToken ct = default)
    {
        var positions = await _db.FuturesPositions
            .Include(p => p.TradingPair)
            .Where(p => p.UserId == userId && p.Status == PositionStatus.Open)
            .OrderByDescending(p => p.OpenedAt)
            .ToListAsync(ct);
        var dtos = positions.Select(p => MapPosition(p, _priceCache.GetPrice(p.TradingPair.Symbol) ?? p.EntryPrice)).ToList();
        return Result<List<FuturesPositionDto>>.Success(dtos);
    }

    public async Task<Result<List<FuturesPositionDto>>> GetPositionHistoryAsync(Guid userId, CancellationToken ct = default)
    {
        var positions = await _db.FuturesPositions
            .Include(p => p.TradingPair)
            .Where(p => p.UserId == userId && p.Status != PositionStatus.Open)
            .OrderByDescending(p => p.ClosedAt)
            .Take(100)
            .ToListAsync(ct);
        var dtos = positions.Select(p => MapPosition(p, p.ClosePrice ?? p.EntryPrice)).ToList();
        return Result<List<FuturesPositionDto>>.Success(dtos);
    }

    public static decimal CalculateLiquidationPrice(decimal entryPrice, int leverage, Direction direction)
    {
        const decimal mmr = 0.005m;
        return direction == Direction.Long
            ? entryPrice * (1m - 1m / leverage + mmr)
            : entryPrice * (1m + 1m / leverage - mmr);
    }

    private static FuturesPositionDto MapPosition(FuturesPosition p, decimal markPrice) => new(
        p.Id, p.TradingPair?.Symbol ?? "", p.Direction.ToString(), p.Status.ToString(),
        p.Leverage, p.EntryPrice, p.Quantity, p.InitialMargin, p.LiquidationPrice,
        p.TakeProfit, p.StopLoss, p.Commission,
        p.Status == PositionStatus.Open ? p.CalculateUnrealizedPnl(markPrice) : p.RealizedPnl,
        p.Status == PositionStatus.Open ? p.CalculateRoe(markPrice) : (p.InitialMargin > 0 ? p.RealizedPnl / p.InitialMargin * 100m : 0m),
        markPrice, p.OpenedAt,
        p.ClosePrice, p.CloseReason?.ToString(), p.RealizedPnl, p.ClosedAt);
}
