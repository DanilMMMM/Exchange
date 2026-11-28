using Exchange.Application.Common;
using Exchange.Application.DTOs.Wallet;
using Exchange.Application.Interfaces;
using Exchange.Domain.Entities;
using Exchange.Domain.Enums;
using Exchange.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace Exchange.Infrastructure.Services;

public class WalletService : IWalletService
{
    private readonly AppDbContext _db;
    private readonly IPriceCache _priceCache;

    public WalletService(AppDbContext db, IPriceCache priceCache)
    {
        _db = db;
        _priceCache = priceCache;
    }

    public async Task<Result<List<WalletDto>>> GetWalletsAsync(Guid userId, CancellationToken ct = default)
    {
        // Auto-provision Spot wallets for any new active asset added via DBeaver
        var activeAssets = await _db.Assets.Where(a => a.IsActive).ToListAsync(ct);
        var existingWallets = await _db.Wallets
            .Include(w => w.Asset)
            .Where(w => w.UserId == userId)
            .ToListAsync(ct);

        var existingSpotAssetIds = existingWallets
            .Where(w => w.WalletType == WalletType.Spot)
            .Select(w => w.AssetId)
            .ToHashSet();

        bool addedAny = false;
        foreach (var asset in activeAssets)
        {
            if (!existingSpotAssetIds.Contains(asset.Id))
            {
                var nw = new Wallet
                {
                    UserId = userId,
                    WalletType = WalletType.Spot,
                    AssetId = asset.Id,
                    Asset = asset,
                    AvailableBalance = 0
                };
                _db.Wallets.Add(nw);
                existingWallets.Add(nw);
                addedAny = true;
            }
        }
        if (addedAny) await _db.SaveChangesAsync(ct);

        var dtos = existingWallets
            .Select(w =>
            {
                decimal usdtValue;
                if (w.Asset.Symbol == "USDT") usdtValue = w.TotalBalance;
                else
                {
                    var price = _priceCache.GetPrice(w.Asset.Symbol + "USDT") ?? 0m;
                    usdtValue = w.TotalBalance * price;
                }
                return new WalletDto(
                    w.Id, w.WalletType.ToString(), w.Asset.Symbol,
                    w.Asset.Name, w.AvailableBalance, w.LockedBalance, w.TotalBalance, usdtValue);
            })
            .OrderByDescending(d => d.AssetSymbol == "USDT")
            .ThenByDescending(d => d.UsdtValue)
            .ThenBy(d => d.AssetSymbol)
            .ToList();

        return Result<List<WalletDto>>.Success(dtos);
    }

    public async Task<Result<List<CryptoAddressDto>>> GetOrCreateAddressesAsync(Guid userId, string assetSymbol, CancellationToken ct = default)
    {
        var symbol = assetSymbol.Trim().ToUpperInvariant();
        var asset = await _db.Assets.FirstOrDefaultAsync(a => a.Symbol == symbol && a.IsActive, ct);
        if (asset == null) return Result<List<CryptoAddressDto>>.Failure("Монета не найдена", 404);

        var addresses = await _db.CryptoAddresses
            .Where(a => a.UserId == userId && a.AssetId == asset.Id)
            .ToListAsync(ct);

        if (addresses.Count == 0)
        {
            foreach (var (network, addr) in AuthService.GenerateAddressesForSymbol(asset.Symbol))
            {
                var ca = new CryptoAddress
                {
                    UserId = userId,
                    AssetId = asset.Id,
                    Network = network,
                    Address = addr
                };
                _db.CryptoAddresses.Add(ca);
                addresses.Add(ca);
            }
            await _db.SaveChangesAsync(ct);
        }

        var dtos = addresses.Select(a => new CryptoAddressDto(a.Id, asset.Symbol, a.Network, a.Address)).ToList();
        return Result<List<CryptoAddressDto>>.Success(dtos);
    }

    public async Task<Result<TransferDto>> InternalTransferAsync(Guid senderId, InternalTransferRequest req, CancellationToken ct = default)
    {
        if (req.Amount <= 0)
            return Result<TransferDto>.Failure("Сумма перевода должна быть больше 0");
        if (string.IsNullOrWhiteSpace(req.ToAddress))
            return Result<TransferDto>.Failure("Укажите крипто-адрес получателя");

        var targetAddr = req.ToAddress.Trim();
        var receiverAddress = await _db.CryptoAddresses
            .Include(a => a.User)
            .Include(a => a.Asset)
            .FirstOrDefaultAsync(a => a.Address == targetAddr, ct);

        if (receiverAddress == null)
            return Result<TransferDto>.Failure("Адрес получателя не найден среди пользователей биржи", 404);
        if (receiverAddress.UserId == senderId)
            return Result<TransferDto>.Failure("Нельзя выполнить перевод на собственный адрес");
        if (!string.Equals(receiverAddress.Asset.Symbol, req.AssetSymbol?.Trim(), StringComparison.OrdinalIgnoreCase))
            return Result<TransferDto>.Failure($"Этот адрес предназначен для монеты {receiverAddress.Asset.Symbol}, а не {req.AssetSymbol}");

        var asset = receiverAddress.Asset;
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var senderWallet = await _db.Wallets.FirstOrDefaultAsync(
                w => w.UserId == senderId && w.WalletType == WalletType.Spot && w.AssetId == asset.Id, ct);
            if (senderWallet == null || senderWallet.AvailableBalance < req.Amount)
                return Result<TransferDto>.Failure($"Недостаточно {asset.Symbol} на Спотовом счёте");

            var receiverWallet = await _db.Wallets.FirstOrDefaultAsync(
                w => w.UserId == receiverAddress.UserId && w.WalletType == WalletType.Spot && w.AssetId == asset.Id, ct);
            if (receiverWallet == null)
            {
                receiverWallet = new Wallet { UserId = receiverAddress.UserId, WalletType = WalletType.Spot, AssetId = asset.Id };
                _db.Wallets.Add(receiverWallet);
            }

            senderWallet.AvailableBalance -= req.Amount;
            senderWallet.UpdatedAt = DateTime.UtcNow;
            receiverWallet.AvailableBalance += req.Amount;
            receiverWallet.UpdatedAt = DateTime.UtcNow;

            var senderAddr = await _db.CryptoAddresses
                .FirstOrDefaultAsync(a => a.UserId == senderId && a.AssetId == asset.Id, ct);

            var transfer = new Transfer
            {
                TransferType = TransferType.Internal,
                SenderUserId = senderId,
                ReceiverUserId = receiverAddress.UserId,
                AssetId = asset.Id,
                Amount = req.Amount,
                FromAddress = senderAddr?.Address,
                ToAddress = targetAddr,
                Note = string.IsNullOrWhiteSpace(req.Note) ? null : req.Note.Trim()
            };
            _db.Transfers.Add(transfer);
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return Result<TransferDto>.Success(MapTransfer(transfer, asset.Symbol, senderId));
        }
        catch { await tx.RollbackAsync(ct); throw; }
    }

    public async Task<Result<TransferDto>> BetweenAccountsTransferAsync(Guid userId, BetweenAccountsTransferRequest req, CancellationToken ct = default)
    {
        if (req.FromWalletType == req.ToWalletType)
            return Result<TransferDto>.Failure("Счёт списания и счёт зачисления должны отличаться");
        if (req.Amount <= 0)
            return Result<TransferDto>.Failure("Сумма перевода должна быть больше 0");

        var usdtAsset = await _db.Assets.FirstAsync(a => a.Symbol == "USDT", ct);
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var fromWallet = await _db.Wallets.FirstOrDefaultAsync(
                w => w.UserId == userId && w.WalletType == req.FromWalletType && w.AssetId == usdtAsset.Id, ct);
            if (fromWallet == null || fromWallet.AvailableBalance < req.Amount)
                return Result<TransferDto>.Failure($"Недостаточно доступных USDT на счёте {req.FromWalletType}");

            var toWallet = await _db.Wallets.FirstOrDefaultAsync(
                w => w.UserId == userId && w.WalletType == req.ToWalletType && w.AssetId == usdtAsset.Id, ct);
            if (toWallet == null)
            {
                toWallet = new Wallet { UserId = userId, WalletType = req.ToWalletType, AssetId = usdtAsset.Id };
                _db.Wallets.Add(toWallet);
            }

            fromWallet.AvailableBalance -= req.Amount;
            fromWallet.UpdatedAt = DateTime.UtcNow;
            toWallet.AvailableBalance += req.Amount;
            toWallet.UpdatedAt = DateTime.UtcNow;

            var transfer = new Transfer
            {
                TransferType = TransferType.BetweenAccounts,
                SenderUserId = userId,
                ReceiverUserId = userId,
                AssetId = usdtAsset.Id,
                Amount = req.Amount,
                FromWalletType = req.FromWalletType,
                ToWalletType = req.ToWalletType,
                Note = $"{req.FromWalletType} → {req.ToWalletType}"
            };
            _db.Transfers.Add(transfer);
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return Result<TransferDto>.Success(MapTransfer(transfer, "USDT", userId));
        }
        catch { await tx.RollbackAsync(ct); throw; }
    }

    public async Task<Result<AddDemoBalanceResponse>> AddDemoBalanceAsync(Guid userId, CancellationToken ct = default)
    {
        const decimal demoAmount = 10000m;
        var usdtAsset = await _db.Assets.FirstAsync(a => a.Symbol == "USDT", ct);
        var wallet = await _db.Wallets.FirstOrDefaultAsync(
            w => w.UserId == userId && w.WalletType == WalletType.Spot && w.AssetId == usdtAsset.Id, ct);
        if (wallet == null) return Result<AddDemoBalanceResponse>.Failure("Кошелёк не найден", 404);

        wallet.AvailableBalance += demoAmount;
        wallet.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return Result<AddDemoBalanceResponse>.Success(new AddDemoBalanceResponse(wallet.AvailableBalance));
    }

    public async Task<Result<List<TransferDto>>> GetTransferHistoryAsync(Guid userId, CancellationToken ct = default)
    {
        var transfers = await _db.Transfers
            .Include(t => t.Asset)
            .Where(t => t.SenderUserId == userId || t.ReceiverUserId == userId)
            .OrderByDescending(t => t.CreatedAt)
            .Take(100)
            .ToListAsync(ct);
        return Result<List<TransferDto>>.Success(transfers.Select(t => MapTransfer(t, t.Asset.Symbol, userId)).ToList());
    }

    private static TransferDto MapTransfer(Transfer t, string assetSymbol, Guid viewerUserId)
    {
        string typeLabel = t.TransferType == TransferType.BetweenAccounts
            ? $"Между счетами ({t.FromWalletType} → {t.ToWalletType})"
            : (t.SenderUserId == viewerUserId ? "Отправлено" : "Получено");

        return new TransferDto(
            t.Id, t.TxHash, typeLabel, assetSymbol,
            t.Amount, t.Status.ToString(), t.FromAddress, t.ToAddress, t.CreatedAt);
    }
}
