using System.Security.Claims;
using Exchange.Application.DTOs.Auth;
using Exchange.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Exchange.API.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly IAuthService _auth;
    public AuthController(IAuthService auth) => _auth = auth;

    private Guid CurrentUserId => Guid.Parse(
        User.FindFirst(ClaimTypes.NameIdentifier)?.Value
        ?? throw new UnauthorizedAccessException("Not authenticated"));

    /// <summary>Register a new user (creates demo balance 25,000 USDT)</summary>
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest req, CancellationToken ct)
    {
        var result = await _auth.RegisterAsync(req, ct);
        return result.IsSuccess
            ? StatusCode(result.StatusCode, result.Data)
            : StatusCode(result.StatusCode, new { error = result.Error });
    }

    /// <summary>Login and receive JWT + refresh token (supports 2FA)</summary>
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest req, CancellationToken ct)
    {
        var result = await _auth.LoginAsync(req, ct);
        return result.IsSuccess
            ? Ok(result.Data)
            : StatusCode(result.StatusCode, new { error = result.Error });
    }

    /// <summary>Refresh access token using refresh token</summary>
    [HttpPost("refresh")]
    public async Task<IActionResult> Refresh([FromBody] RefreshTokenRequest req, CancellationToken ct)
    {
        var result = await _auth.RefreshTokenAsync(req.RefreshToken, ct);
        return result.IsSuccess
            ? Ok(result.Data)
            : StatusCode(result.StatusCode, new { error = result.Error });
    }

    /// <summary>Revoke refresh token (logout)</summary>
    [HttpPost("revoke")]
    [Authorize]
    public async Task<IActionResult> Revoke([FromBody] RefreshTokenRequest req, CancellationToken ct)
    {
        var result = await _auth.RevokeTokenAsync(req.RefreshToken, ct);
        return result.IsSuccess
            ? Ok()
            : StatusCode(result.StatusCode, new { error = result.Error });
    }

    /// <summary>Get current user full profile, VIP status, and security metrics</summary>
    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> GetMe(CancellationToken ct)
    {
        var result = await _auth.GetProfileAsync(CurrentUserId, ct);
        return result.IsSuccess
            ? Ok(result.Data)
            : StatusCode(result.StatusCode, new { error = result.Error });
    }

    /// <summary>Update username and email</summary>
    [HttpPut("profile")]
    [Authorize]
    public async Task<IActionResult> UpdateProfile([FromBody] UpdateProfileRequest req, CancellationToken ct)
    {
        var result = await _auth.UpdateProfileAsync(CurrentUserId, req, ct);
        return result.IsSuccess
            ? Ok(result.Data)
            : StatusCode(result.StatusCode, new { error = result.Error });
    }

    /// <summary>Change account password</summary>
    [HttpPost("change-password")]
    [Authorize]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest req, CancellationToken ct)
    {
        var result = await _auth.ChangePasswordAsync(CurrentUserId, req, ct);
        return result.IsSuccess
            ? Ok(new { message = "Пароль успешно изменён" })
            : StatusCode(result.StatusCode, new { error = result.Error });
    }

    /// <summary>Generate TOTP 2FA secret and QR URI</summary>
    [HttpPost("2fa/setup")]
    [Authorize]
    public async Task<IActionResult> SetupTwoFa(CancellationToken ct)
    {
        var result = await _auth.SetupTwoFaAsync(CurrentUserId, ct);
        return result.IsSuccess
            ? Ok(result.Data)
            : StatusCode(result.StatusCode, new { error = result.Error });
    }

    /// <summary>Verify 6-digit code and enable 2FA</summary>
    [HttpPost("2fa/enable")]
    [Authorize]
    public async Task<IActionResult> EnableTwoFa([FromBody] VerifyTwoFaRequest req, CancellationToken ct)
    {
        var result = await _auth.EnableTwoFaAsync(CurrentUserId, req.Code, ct);
        return result.IsSuccess
            ? Ok(new { message = "Двухфакторная аутентификация включена" })
            : StatusCode(result.StatusCode, new { error = result.Error });
    }

    /// <summary>Disable 2FA using password (+ optional code)</summary>
    [HttpPost("2fa/disable")]
    [Authorize]
    public async Task<IActionResult> DisableTwoFa([FromBody] DisableTwoFaRequest req, CancellationToken ct)
    {
        var result = await _auth.DisableTwoFaAsync(CurrentUserId, req, ct);
        return result.IsSuccess
            ? Ok(new { message = "Двухфакторная аутентификация отключена" })
            : StatusCode(result.StatusCode, new { error = result.Error });
    }
}
