using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Exchange.Application.Common;
using Exchange.Application.DTOs.Auth;
using Exchange.Application.Interfaces;
using Exchange.Domain.Entities;
using Exchange.Domain.Enums;
using Exchange.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;

namespace Exchange.Infrastructure.Services;

public class AuthService : IAuthService
{
    private readonly AppDbContext _db;
    private readonly IConfiguration _config;
    private const decimal InitialUsdtBalance = 25000m;

    public AuthService(AppDbContext db, IConfiguration config)
    {
        _db = db;
        _config = config;
    }

    public async Task<Result<AuthResponse>> RegisterAsync(RegisterRequest req, CancellationToken ct = default)
    {
        var validationError = ValidationHelper.ValidateRegistration(req.Email, req.Username, req.Password);
        if (validationError != null)
            return Result<AuthResponse>.Failure(validationError, 400);

        var normalizedEmail = req.Email.Trim().ToLowerInvariant();
        var normalizedUsername = req.Username.Trim();
        var lowerUsername = normalizedUsername.ToLowerInvariant();

        if (await _db.Users.AnyAsync(u => u.Email.ToLower() == normalizedEmail, ct))
            return Result<AuthResponse>.Failure("Этот Email уже зарегистрирован", 409);
        if (await _db.Users.AnyAsync(u => u.Username.ToLower() == lowerUsername, ct))
            return Result<AuthResponse>.Failure("Это имя пользователя уже занято", 409);

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var user = new User
            {
                Email = normalizedEmail,
                Username = normalizedUsername,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.Password),
                IsEmailVerified = true,
                LastLoginAt = DateTime.UtcNow
            };
            _db.Users.Add(user);
            await _db.SaveChangesAsync(ct);

            // Create Spot + Futures wallets with initial 25,000 USDT
            var usdt = await _db.Assets.FirstAsync(a => a.Symbol == "USDT", ct);
            _db.Wallets.Add(new Wallet
            {
                UserId = user.Id,
                WalletType = WalletType.Spot,
                AssetId = usdt.Id,
                AvailableBalance = InitialUsdtBalance
            });
            _db.Wallets.Add(new Wallet
            {
                UserId = user.Id,
                WalletType = WalletType.Futures,
                AssetId = usdt.Id,
                AvailableBalance = 0
            });

            // Generate Spot wallets for all non-USDT active assets
            var assets = await _db.Assets.Where(a => !a.IsBaseCurrency && a.IsActive).ToListAsync(ct);
            foreach (var asset in assets)
            {
                _db.Wallets.Add(new Wallet
                {
                    UserId = user.Id,
                    WalletType = WalletType.Spot,
                    AssetId = asset.Id,
                    AvailableBalance = 0
                });
            }

            // Generate unique multi-chain crypto deposit addresses
            GenerateCryptoAddresses(user.Id, assets, usdt, _db);

            var tokens = CreateTokens(user);
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return Result<AuthResponse>.Success(
                BuildAuthResponse(user, tokens.jwt, tokens.refresh, tokens.expiresAt), 201);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<Result<AuthResponse>> LoginAsync(LoginRequest req, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.Password))
            return Result<AuthResponse>.Failure("Введите Email/логин и пароль", 400);

        var input = req.Email.Trim().ToLowerInvariant();
        var user = await _db.Users.FirstOrDefaultAsync(
            u => u.Email.ToLower() == input || u.Username.ToLower() == input, ct);

        if (user == null || !BCrypt.Net.BCrypt.Verify(req.Password, user.PasswordHash))
            return Result<AuthResponse>.Failure("Неверный Email/логин или пароль", 401);

        if (!user.IsActive)
            return Result<AuthResponse>.Failure("Аккаунт заблокирован", 403);

        if (user.TwoFaEnabled)
        {
            if (string.IsNullOrWhiteSpace(req.TwoFaCode))
            {
                return Result<AuthResponse>.Success(
                    new AuthResponse(string.Empty, string.Empty, DateTime.UtcNow, MapUser(user), RequiresTwoFa: true));
            }

            if (!TotpHelper.VerifyCode(user.TwoFaSecret, req.TwoFaCode))
                return Result<AuthResponse>.Failure("Неверный 6-значный код 2FA аутентификатора", 401);
        }

        user.LastLoginAt = DateTime.UtcNow;
        var tokens = CreateTokens(user);
        await _db.SaveChangesAsync(ct);

        return Result<AuthResponse>.Success(BuildAuthResponse(user, tokens.jwt, tokens.refresh, tokens.expiresAt));
    }

    public async Task<Result<AuthResponse>> RefreshTokenAsync(string refreshToken, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(refreshToken))
            return Result<AuthResponse>.Failure("Токен обновления не указан", 400);

        var rt = await _db.RefreshTokens
            .Include(r => r.User)
            .FirstOrDefaultAsync(r => r.Token == refreshToken && !r.IsRevoked, ct);

        if (rt == null || rt.ExpiresAt < DateTime.UtcNow)
            return Result<AuthResponse>.Failure("Сессия истекла, войдите снова", 401);

        rt.IsRevoked = true;
        var tokens = CreateTokens(rt.User);
        rt.ReplacedBy = tokens.refresh;
        await _db.SaveChangesAsync(ct);

        return Result<AuthResponse>.Success(BuildAuthResponse(rt.User, tokens.jwt, tokens.refresh, tokens.expiresAt));
    }

    public async Task<Result> RevokeTokenAsync(string refreshToken, CancellationToken ct = default)
    {
        var rt = await _db.RefreshTokens.FirstOrDefaultAsync(r => r.Token == refreshToken, ct);
        if (rt == null) return Result.Failure("Токен не найден", 404);
        rt.IsRevoked = true;
        await _db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<UserProfileDto>> GetProfileAsync(Guid userId, CancellationToken ct = default)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return Result<UserProfileDto>.Failure("Пользователь не найден", 404);

        var since30d = DateTime.UtcNow.AddDays(-30);
        var volume30d = await _db.Trades
            .Where(t => t.UserId == userId && t.CreatedAt >= since30d)
            .SumAsync(t => (decimal?)t.Total, ct) ?? 0m;

        var totalTrades = await _db.Trades.CountAsync(t => t.UserId == userId, ct);
        var activeSessions = await _db.RefreshTokens.CountAsync(
            r => r.UserId == userId && !r.IsRevoked && r.ExpiresAt > DateTime.UtcNow, ct);

        var (vipTier, makerRate, takerRate) = CalculateVipTier(volume30d);
        int securityScore = 60 + (user.TwoFaEnabled ? 40 : 0);

        return Result<UserProfileDto>.Success(new UserProfileDto(
            user.Id,
            ValidationHelper.ComputeUid(user.Id),
            user.Email,
            user.Username,
            user.IsEmailVerified,
            user.TwoFaEnabled,
            user.CreatedAt,
            user.LastLoginAt,
            vipTier,
            volume30d,
            makerRate,
            takerRate,
            totalTrades,
            Math.Max(1, activeSessions),
            securityScore));
    }

    public async Task<Result<UserDto>> UpdateProfileAsync(Guid userId, UpdateProfileRequest req, CancellationToken ct = default)
    {
        var emailErr = ValidationHelper.ValidateEmail(req.Email);
        if (emailErr != null) return Result<UserDto>.Failure(emailErr, 400);

        var userErr = ValidationHelper.ValidateUsername(req.Username);
        if (userErr != null) return Result<UserDto>.Failure(userErr, 400);

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return Result<UserDto>.Failure("Пользователь не найден", 404);

        var normalizedEmail = req.Email.Trim().ToLowerInvariant();
        var normalizedUsername = req.Username.Trim();
        var lowerUsername = normalizedUsername.ToLowerInvariant();

        if (await _db.Users.AnyAsync(u => u.Id != userId && u.Email.ToLower() == normalizedEmail, ct))
            return Result<UserDto>.Failure("Этот Email уже используется другим аккаунтом", 409);

        if (await _db.Users.AnyAsync(u => u.Id != userId && u.Username.ToLower() == lowerUsername, ct))
            return Result<UserDto>.Failure("Это имя пользователя уже занято", 409);

        user.Email = normalizedEmail;
        user.Username = normalizedUsername;
        user.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Result<UserDto>.Success(MapUser(user));
    }

    public async Task<Result> ChangePasswordAsync(Guid userId, ChangePasswordRequest req, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(req.CurrentPassword))
            return Result.Failure("Введите текущий пароль", 400);

        var pwdErr = ValidationHelper.ValidatePassword(req.NewPassword);
        if (pwdErr != null) return Result.Failure(pwdErr, 400);

        if (req.CurrentPassword == req.NewPassword)
            return Result.Failure("Новый пароль должен отличаться от текущего", 400);

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return Result.Failure("Пользователь не найден", 404);

        if (!BCrypt.Net.BCrypt.Verify(req.CurrentPassword, user.PasswordHash))
            return Result.Failure("Текущий пароль введён неверно", 400);

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.NewPassword);
        user.UpdatedAt = DateTime.UtcNow;

        // Revoke older refresh tokens for security
        var activeTokens = await _db.RefreshTokens
            .Where(r => r.UserId == userId && !r.IsRevoked)
            .ToListAsync(ct);
        foreach (var t in activeTokens) t.IsRevoked = true;

        await _db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result<TwoFaSetupResponse>> SetupTwoFaAsync(Guid userId, CancellationToken ct = default)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return Result<TwoFaSetupResponse>.Failure("Пользователь не найден", 404);

        var secret = TotpHelper.GenerateSecret();
        user.TwoFaSecret = secret;
        user.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        var uri = TotpHelper.BuildOtpAuthUri(user.Email, secret);
        return Result<TwoFaSetupResponse>.Success(
            new TwoFaSetupResponse(secret, uri, TotpHelper.FormatManualKey(secret)));
    }

    public async Task<Result> EnableTwoFaAsync(Guid userId, string code, CancellationToken ct = default)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return Result.Failure("Пользователь не найден", 404);
        if (string.IsNullOrWhiteSpace(user.TwoFaSecret))
            return Result.Failure("Сначала сгенерируйте секретный ключ 2FA", 400);

        if (!TotpHelper.VerifyCode(user.TwoFaSecret, code))
            return Result.Failure("Неверный 6-значный код подтверждения. Проверьте время на устройстве.", 400);

        user.TwoFaEnabled = true;
        user.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<Result> DisableTwoFaAsync(Guid userId, DisableTwoFaRequest req, CancellationToken ct = default)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return Result.Failure("Пользователь не найден", 404);

        if (!BCrypt.Net.BCrypt.Verify(req.Password ?? "", user.PasswordHash))
            return Result.Failure("Неверный пароль аккаунта", 400);

        if (user.TwoFaEnabled && !string.IsNullOrWhiteSpace(req.Code) && !TotpHelper.VerifyCode(user.TwoFaSecret, req.Code))
            return Result.Failure("Неверный код 2FA", 400);

        user.TwoFaEnabled = false;
        user.TwoFaSecret = null;
        user.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return Result.Success();
    }

    private (string jwt, string refresh, DateTime expiresAt) CreateTokens(User user)
    {
        var key = _config["Jwt:Secret"] ?? throw new InvalidOperationException("JWT secret missing");
        var expiresAt = DateTime.UtcNow.AddHours(12);
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Email, user.Email),
            new Claim(ClaimTypes.Name, user.Username)
        };
        var tokenDescriptor = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity(claims),
            Expires = expiresAt,
            Issuer = _config["Jwt:Issuer"],
            Audience = _config["Jwt:Audience"],
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)),
                SecurityAlgorithms.HmacSha256)
        };
        var handler = new JwtSecurityTokenHandler();
        var jwt = handler.WriteToken(handler.CreateToken(tokenDescriptor));

        var refreshToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        _db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            Token = refreshToken,
            ExpiresAt = DateTime.UtcNow.AddDays(30)
        });

        return (jwt, refreshToken, expiresAt);
    }

    private static (string tier, decimal maker, decimal taker) CalculateVipTier(decimal volume30d) => volume30d switch
    {
        >= 5_000_000m => ("VIP PRO", 0.0002m, 0.0004m),
        >= 1_000_000m => ("VIP 3", 0.0004m, 0.0006m),
        >= 250_000m   => ("VIP 2", 0.0006m, 0.0008m),
        >= 50_000m    => ("VIP 1", 0.0008m, 0.0009m),
        _             => ("VIP 0", 0.0010m, 0.0010m)
    };

    private static UserDto MapUser(User user) => new(
        user.Id,
        ValidationHelper.ComputeUid(user.Id),
        user.Email,
        user.Username,
        user.IsEmailVerified,
        user.TwoFaEnabled,
        user.CreatedAt,
        user.LastLoginAt);

    private static AuthResponse BuildAuthResponse(User user, string jwt, string refresh, DateTime expiresAt)
        => new(jwt, refresh, expiresAt, MapUser(user), RequiresTwoFa: false);

    public static void GenerateCryptoAddresses(Guid userId, List<Asset> assets, Asset usdt, AppDbContext db)
    {
        var allAssets = new List<Asset>(assets) { usdt };
        foreach (var asset in allAssets)
        {
            foreach (var (network, address) in GenerateAddressesForSymbol(asset.Symbol))
            {
                db.CryptoAddresses.Add(new CryptoAddress
                {
                    UserId = userId,
                    AssetId = asset.Id,
                    Network = network,
                    Address = address
                });
            }
        }
    }

    public static List<(string network, string address)> GenerateAddressesForSymbol(string symbol)
    {
        string NewEvm() => "0x" + Convert.ToHexString(RandomNumberGenerator.GetBytes(20)).ToLowerInvariant();
        string NewBtc() => "bc1q" + GenerateBase58Chars(38).ToLowerInvariant();
        string NewTrc() => "T" + GenerateBase58Chars(33);
        string NewSol() => GenerateBase58Chars(44);
        string NewTon() => "UQ" + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');

        if (symbol == "USDT")
        {
            return new List<(string, string)>
            {
                ("TRC20", NewTrc()),
                ("ERC20", NewEvm()),
                ("SOL", NewSol()),
                ("TON", NewTon())
            };
        }

        var single = symbol switch
        {
            "BTC"  => ("BTC", NewBtc()),
            "ETH"  => ("ERC20", NewEvm()),
            "SOL"  => ("SOL", NewSol()),
            "BNB"  => ("BEP20", NewEvm()),
            "XRP"  => ("XRP", "r" + GenerateBase58Chars(33)),
            "TON"  => ("TON", NewTon()),
            "DOGE" => ("DOGE", "D" + GenerateBase58Chars(33)),
            "ADA"  => ("ADA", "addr1" + GenerateBase58Chars(53).ToLowerInvariant()),
            "DOT"  => ("DOT", "1" + GenerateBase58Chars(46)),
            "LTC"  => ("LTC", "ltc1q" + GenerateBase58Chars(38).ToLowerInvariant()),
            "TRX"  => ("TRC20", NewTrc()),
            "NEAR" => ("NEAR", Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant()),
            "SUI"  => ("SUI", "0x" + Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant()),
            "ARB"  => ("Arbitrum One", NewEvm()),
            "OP"   => ("Optimism", NewEvm()),
            "ATOM" => ("Cosmos", "cosmos1" + GenerateBase58Chars(38).ToLowerInvariant()),
            "APT"  => ("Aptos", "0x" + Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant()),
            "WIF"  => ("SOL", NewSol()),
            "NOT"  => ("TON", NewTon()),
            _      => ("ERC20", NewEvm())
        };

        return new List<(string, string)> { single };
    }

    private static readonly char[] Base58Chars = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz".ToCharArray();
    private static string GenerateBase58Chars(int length)
    {
        var bytes = RandomNumberGenerator.GetBytes(length);
        return new string(bytes.Select(b => Base58Chars[b % Base58Chars.Length]).ToArray());
    }
}
