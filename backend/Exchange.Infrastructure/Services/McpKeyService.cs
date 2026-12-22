using System.Security.Cryptography;
using System.Text;
using Exchange.Application.Common;
using Exchange.Application.DTOs.Auth;
using Exchange.Application.Interfaces;
using Exchange.Domain.Entities;
using Exchange.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace Exchange.Infrastructure.Services;

public class McpKeyService : IMcpKeyService
{
    private readonly AppDbContext _db;
    private static volatile bool _tableEnsured;
    private static readonly SemaphoreSlim _schemaLock = new(1, 1);

    public McpKeyService(AppDbContext db) => _db = db;

    private async Task EnsureTableAsync(CancellationToken ct)
    {
        if (_tableEnsured) return;
        await _schemaLock.WaitAsync(ct);
        try
        {
            if (_tableEnsured) return;
            const string ddl = @"
                CREATE TABLE IF NOT EXISTS mcp_api_keys (
                    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
                    user_id         UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    name            VARCHAR(80)  NOT NULL,
                    key_prefix      VARCHAR(24)  NOT NULL,
                    key_hash        VARCHAR(64)  NOT NULL UNIQUE,
                    allow_trading   BOOLEAN      NOT NULL DEFAULT TRUE,
                    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
                    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
                    last_used_at    TIMESTAMPTZ
                );
                CREATE INDEX IF NOT EXISTS idx_mcp_api_keys_user ON mcp_api_keys(user_id);
                CREATE INDEX IF NOT EXISTS idx_mcp_api_keys_hash ON mcp_api_keys(key_hash);";
            await _db.Database.ExecuteSqlRawAsync(ddl, ct);
            _tableEnsured = true;
        }
        finally
        {
            _schemaLock.Release();
        }
    }

    public async Task<Result<List<McpKeyDto>>> GetUserKeysAsync(Guid userId, CancellationToken ct = default)
    {
        await EnsureTableAsync(ct);
        var keys = await _db.McpApiKeys
            .Where(k => k.UserId == userId && k.IsActive)
            .OrderByDescending(k => k.CreatedAt)
            .Select(k => new McpKeyDto(
                k.Id,
                k.Name,
                k.KeyPrefix,
                k.AllowTrading,
                k.IsActive,
                k.CreatedAt,
                k.LastUsedAt))
            .ToListAsync(ct);

        return Result<List<McpKeyDto>>.Success(keys);
    }

    public async Task<Result<CreatedMcpKeyResponse>> CreateKeyAsync(Guid userId, CreateMcpKeyRequest req, CancellationToken ct = default)
    {
        await EnsureTableAsync(ct);

        var cleanName = (req.Name ?? "").Trim();
        if (string.IsNullOrWhiteSpace(cleanName))
            cleanName = "AI-Agent MCP Key";
        if (cleanName.Length > 75)
            cleanName = cleanName[..75];

        var activeCount = await _db.McpApiKeys.CountAsync(k => k.UserId == userId && k.IsActive, ct);
        if (activeCount >= 10)
            return Result<CreatedMcpKeyResponse>.Failure("Достигнут лимит активных MCP-ключей (максимум 10). Отзовите старый ключ.", 400);

        var rawToken = "apx_mcp_" + Convert.ToHexString(RandomNumberGenerator.GetBytes(20)).ToLowerInvariant();
        var prefix = rawToken[..16] + "...";
        var hash = ComputeSha256Hex(rawToken);

        var entity = new McpApiKey
        {
            UserId = userId,
            Name = cleanName,
            KeyPrefix = prefix,
            KeyHash = hash,
            AllowTrading = req.AllowTrading,
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };

        _db.McpApiKeys.Add(entity);
        await _db.SaveChangesAsync(ct);

        var dto = new McpKeyDto(
            entity.Id,
            entity.Name,
            entity.KeyPrefix,
            entity.AllowTrading,
            entity.IsActive,
            entity.CreatedAt,
            entity.LastUsedAt);

        return Result<CreatedMcpKeyResponse>.Success(new CreatedMcpKeyResponse(dto, rawToken), 201);
    }

    public async Task<Result> RevokeKeyAsync(Guid userId, Guid keyId, CancellationToken ct = default)
    {
        await EnsureTableAsync(ct);

        var entity = await _db.McpApiKeys
            .FirstOrDefaultAsync(k => k.Id == keyId && k.UserId == userId, ct);
        if (entity == null)
            return Result.Failure("MCP-ключ не найден", 404);

        entity.IsActive = false;
        await _db.SaveChangesAsync(ct);
        return Result.Success();
    }

    public async Task<ValidatedMcpKeyUser?> ValidateKeyAsync(string rawKey, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(rawKey) || !rawKey.StartsWith("apx_mcp_", StringComparison.Ordinal))
            return null;

        await EnsureTableAsync(ct);

        var hash = ComputeSha256Hex(rawKey.Trim());
        var entity = await _db.McpApiKeys
            .Include(k => k.User)
            .FirstOrDefaultAsync(k => k.KeyHash == hash && k.IsActive && k.User.IsActive, ct);

        if (entity == null)
            return null;

        entity.LastUsedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return new ValidatedMcpKeyUser(entity.UserId, entity.Id, entity.AllowTrading);
    }

    public static string ComputeSha256Hex(string input)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(input));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
