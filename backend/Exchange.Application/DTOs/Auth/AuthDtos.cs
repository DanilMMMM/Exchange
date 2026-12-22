namespace Exchange.Application.DTOs.Auth;

public record RegisterRequest(string Email, string Username, string Password);
public record LoginRequest(string Email, string Password, string? TwoFaCode = null);
public record RefreshTokenRequest(string RefreshToken);

public record UpdateProfileRequest(string Username, string Email);
public record ChangePasswordRequest(string CurrentPassword, string NewPassword);
public record VerifyTwoFaRequest(string Code);
public record DisableTwoFaRequest(string Password, string? Code = null);

public record TwoFaSetupResponse(
    string Secret,
    string OtpAuthUri,
    string ManualEntryKey);

public record AuthResponse(
    string AccessToken,
    string RefreshToken,
    DateTime ExpiresAt,
    UserDto User,
    bool RequiresTwoFa = false);

public record UserDto(
    Guid Id,
    string Uid,
    string Email,
    string Username,
    bool IsEmailVerified,
    bool TwoFaEnabled,
    DateTime CreatedAt,
    DateTime? LastLoginAt = null);

public record UserProfileDto(
    Guid Id,
    string Uid,
    string Email,
    string Username,
    bool IsEmailVerified,
    bool TwoFaEnabled,
    DateTime CreatedAt,
    DateTime? LastLoginAt,
    string VipTier,
    decimal Volume30dUsdt,
    decimal MakerFeeRate,
    decimal TakerFeeRate,
    int TotalTrades,
    int ActiveSessions,
    int SecurityScore);

// MCP API Keys for AI-Native Agents
public record CreateMcpKeyRequest(string Name, bool AllowTrading = true);

public record McpKeyDto(
    Guid Id,
    string Name,
    string KeyPrefix,
    bool AllowTrading,
    bool IsActive,
    DateTime CreatedAt,
    DateTime? LastUsedAt);

public record CreatedMcpKeyResponse(
    McpKeyDto KeyInfo,
    string PlainTextKey);

public record ValidatedMcpKeyUser(
    Guid UserId,
    Guid KeyId,
    bool AllowTrading);
