using Exchange.Application.Interfaces;
using Exchange.Domain.Entities;
using Exchange.Domain.Enums;
using Exchange.Infrastructure.Data;
using Exchange.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Exchange.Infrastructure.BackgroundServices;

/// <summary>
/// Matching Engine: watches real-time prices and fills open Spot &amp; Futures Limit orders.
/// Runs every 500ms. Uses DB transactions with row-level FOR UPDATE locking.
/// </summary>
public class MatchingEngineService : BackgroundService
{
    private readonly ILogger<MatchingEngineService> _logger;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IPriceCache _priceCache;
    private readonly INotificationService _notifications;
    private const decimal MMR = 0.005m;

    public MatchingEngineService(
        ILogger<MatchingEngineService> logger,
        IServiceScopeFactory scopeFactory,
        IPriceCache priceCache,
        INotificationService notifications)
    {
        _logger = logger;
        _scopeFactory = scopeFactory;
        _priceCache = priceCache;
        _notifications = notifications;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(500));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try { await ProcessOpenOrdersAsync(stoppingToken); }
            catch (Exception ex) { _logger.LogError(ex, "Matching engine error"); }
        }
    }

    private async Task ProcessOpenOrdersAsync(CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var openOrders = await db.Orders
            .Include(o => o.TradingPair)
                .ThenInclude(p => p.BaseAsset)
            .Include(o => o.TradingPair)
                .ThenInclude(p => p.QuoteAsset)
            .Where(o => o.Status == OrderStatus.Open && o.OrderType == OrderType.Limit)
            .ToListAsync(ct);

        foreach (var order in openOrders)
        {
            var currentPrice = _priceCache.GetPrice(order.TradingPair.Symbol);
            if (currentPrice == null || currentPrice <= 0 || !order.Price.HasValue) continue;

            bool shouldFill = order.Side == OrderSide.Buy
                ? currentPrice.Value <= order.Price.Value
                : currentPrice.Value >= order.Price.Value;

            if (shouldFill)
                await FillOrderAsync(db, order, currentPrice.Value, ct);
        }
    }

    private async Task FillOrderAsync(AppDbContext db, Order order, decimal fillPrice, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var locked = await db.Orders
                .FromSqlRaw("SELECT * FROM orders WHERE id = {0} FOR UPDATE", order.Id)
                .FirstOrDefaultAsync(ct);
            if (locked == null || locked.Status != OrderStatus.Open)
            {
                await tx.RollbackAsync(ct);
                return;
            }

            var pair = await db.TradingPairs
                .Include(p => p.BaseAsset)
                .Include(p => p.QuoteAsset)
                .FirstAsync(p => p.Id == locked.TradingPairId, ct);

            decimal notional = fillPrice * locked.Quantity;

            if (locked.MarketType == MarketType.Futures)
            {
                int lev = locked.Leverage ?? 10;
                Direction dir = locked.Direction ?? (locked.Side == OrderSide.Buy ? Direction.Long : Direction.Short);
                decimal fee = notional * pair.FuturesMakerFee;
                decimal initialMargin = notional / lev;
                decimal maintenanceMargin = notional * MMR;
                decimal liqPrice = FuturesService.CalculateLiquidationPrice(fillPrice, lev, dir);

                locked.Status = OrderStatus.Filled;
                locked.FilledQuantity = locked.Quantity;
                locked.AvgFillPrice = fillPrice;
                locked.Commission = fee;
                locked.FilledAt = DateTime.UtcNow;
                locked.UpdatedAt = DateTime.UtcNow;

                var futuresWallet = await GetWalletAsync(db, locked.UserId, WalletType.Futures, pair.QuoteAssetId, ct);
                futuresWallet.LockedBalance = Math.Max(0m, futuresWallet.LockedBalance - locked.LockedAmount);
                decimal actualRequired = initialMargin + fee;
                decimal refund = locked.LockedAmount - actualRequired;
                if (refund > 0) futuresWallet.AvailableBalance += refund;
                futuresWallet.UpdatedAt = DateTime.UtcNow;

                var pos = new FuturesPosition
                {
                    UserId = locked.UserId,
                    TradingPairId = pair.Id,
                    Direction = dir,
                    Leverage = lev,
                    EntryPrice = fillPrice,
                    Quantity = locked.Quantity,
                    InitialMargin = initialMargin,
                    MaintenanceMargin = maintenanceMargin,
                    LiquidationPrice = liqPrice,
                    TakeProfit = locked.TakeProfit,
                    StopLoss = locked.StopLoss,
                    Commission = fee
                };
                db.FuturesPositions.Add(pos);

                db.Trades.Add(new Trade
                {
                    OrderId = locked.Id,
                    UserId = locked.UserId,
                    TradingPairId = pair.Id,
                    MarketType = MarketType.Futures,
                    Side = locked.Side,
                    Direction = dir,
                    Price = fillPrice,
                    Quantity = locked.Quantity,
                    Total = notional,
                    Commission = fee,
                    CommissionAsset = pair.QuoteAsset.Symbol
                });
            }
            else
            {
                decimal fee = notional * pair.MakerFee;

                locked.Status = OrderStatus.Filled;
                locked.FilledQuantity = locked.Quantity;
                locked.AvgFillPrice = fillPrice;
                locked.Commission = fee;
                locked.FilledAt = DateTime.UtcNow;
                locked.UpdatedAt = DateTime.UtcNow;

                db.Trades.Add(new Trade
                {
                    OrderId = locked.Id,
                    UserId = locked.UserId,
                    TradingPairId = locked.TradingPairId,
                    MarketType = MarketType.Spot,
                    Side = locked.Side,
                    Price = fillPrice,
                    Quantity = locked.Quantity,
                    Total = notional,
                    Commission = fee,
                    CommissionAsset = pair.QuoteAsset.Symbol
                });

                if (locked.Side == OrderSide.Buy)
                {
                    var quoteWallet = await GetWalletAsync(db, locked.UserId, WalletType.Spot, pair.QuoteAssetId, ct);
                    var baseWallet = await GetOrCreateWalletAsync(db, locked.UserId, WalletType.Spot, pair.BaseAssetId, ct);
                    quoteWallet.LockedBalance = Math.Max(0m, quoteWallet.LockedBalance - locked.LockedAmount);
                    var actualCost = notional + fee;
                    var refund = locked.LockedAmount - actualCost;
                    if (refund > 0) quoteWallet.AvailableBalance += refund;
                    quoteWallet.UpdatedAt = DateTime.UtcNow;
                    baseWallet.AvailableBalance += locked.Quantity;
                    baseWallet.UpdatedAt = DateTime.UtcNow;
                }
                else
                {
                    var baseWallet = await GetWalletAsync(db, locked.UserId, WalletType.Spot, pair.BaseAssetId, ct);
                    var quoteWallet = await GetOrCreateWalletAsync(db, locked.UserId, WalletType.Spot, pair.QuoteAssetId, ct);
                    baseWallet.LockedBalance = Math.Max(0m, baseWallet.LockedBalance - locked.LockedAmount);
                    baseWallet.UpdatedAt = DateTime.UtcNow;
                    quoteWallet.AvailableBalance += notional - fee;
                    quoteWallet.UpdatedAt = DateTime.UtcNow;
                }
            }

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            await _notifications.NotifyOrderFilledAsync(locked.UserId, locked.Id, pair.Symbol, fillPrice);
            if (locked.MarketType == MarketType.Futures)
                await _notifications.NotifyPositionUpdateAsync(locked.UserId, pair.Symbol);

            _logger.LogInformation("Limit order {id} ({market}) filled at {price}", locked.Id, locked.MarketType, fillPrice);
        }
        catch (Exception ex)
        {
            await tx.RollbackAsync(ct);
            _logger.LogError(ex, "Failed to fill order {id}", order.Id);
        }
    }

    private static async Task<Wallet> GetWalletAsync(AppDbContext db, Guid userId, WalletType type, Guid assetId, CancellationToken ct)
        => await db.Wallets.FirstAsync(w => w.UserId == userId && w.WalletType == type && w.AssetId == assetId, ct);

    private static async Task<Wallet> GetOrCreateWalletAsync(AppDbContext db, Guid userId, WalletType type, Guid assetId, CancellationToken ct)
    {
        var w = await db.Wallets.FirstOrDefaultAsync(x => x.UserId == userId && x.WalletType == type && x.AssetId == assetId, ct);
        if (w == null)
        {
            w = new Wallet { UserId = userId, WalletType = type, AssetId = assetId };
            db.Wallets.Add(w);
        }
        return w;
    }
}
