using Exchange.Application.DTOs.Auth;
using Exchange.Application.Common;

namespace Exchange.Application.Interfaces;

public interface IAuthService
{
    Task<Result<AuthResponse>> RegisterAsync(RegisterRequest request, CancellationToken ct = default);
    Task<Result<AuthResponse>> LoginAsync(LoginRequest request, CancellationToken ct = default);
    Task<Result<AuthResponse>> RefreshTokenAsync(string refreshToken, CancellationToken ct = default);
    Task<Result> RevokeTokenAsync(string refreshToken, CancellationToken ct = default);

    // Profile & Security
    Task<Result<UserProfileDto>> GetProfileAsync(Guid userId, CancellationToken ct = default);
    Task<Result<UserDto>> UpdateProfileAsync(Guid userId, UpdateProfileRequest request, CancellationToken ct = default);
    Task<Result> ChangePasswordAsync(Guid userId, ChangePasswordRequest request, CancellationToken ct = default);
    Task<Result<TwoFaSetupResponse>> SetupTwoFaAsync(Guid userId, CancellationToken ct = default);
    Task<Result> EnableTwoFaAsync(Guid userId, string code, CancellationToken ct = default);
    Task<Result> DisableTwoFaAsync(Guid userId, DisableTwoFaRequest request, CancellationToken ct = default);
}
