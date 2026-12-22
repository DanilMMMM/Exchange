using Exchange.Application.Common;
using Exchange.Application.DTOs.Auth;

namespace Exchange.Application.Interfaces;

public interface IMcpKeyService
{
    Task<Result<List<McpKeyDto>>> GetUserKeysAsync(Guid userId, CancellationToken ct = default);
    Task<Result<CreatedMcpKeyResponse>> CreateKeyAsync(Guid userId, CreateMcpKeyRequest req, CancellationToken ct = default);
    Task<Result> RevokeKeyAsync(Guid userId, Guid keyId, CancellationToken ct = default);
    Task<ValidatedMcpKeyUser?> ValidateKeyAsync(string rawKey, CancellationToken ct = default);
}
