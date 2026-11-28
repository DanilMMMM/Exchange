using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Exchange.Domain.Enums;

namespace Exchange.Infrastructure.Services;

/// <summary>
/// Pure RFC 6238 TOTP (Google Authenticator / Authy compatible) implementation.
/// Zero external dependencies — uses standard .NET HMACSHA1 &amp; Base32.
/// </summary>
public static class TotpHelper
{
    private const string Base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    public static string GenerateSecret(int byteLength = 20)
    {
        var bytes = RandomNumberGenerator.GetBytes(byteLength);
        return ToBase32(bytes);
    }

    public static string FormatManualKey(string secret)
    {
        var sb = new StringBuilder();
        for (int i = 0; i < secret.Length; i++)
        {
            if (i > 0 && i % 4 == 0) sb.Append(' ');
            sb.Append(secret[i]);
        }
        return sb.ToString();
    }

    public static string BuildOtpAuthUri(string email, string secret, string issuer = "ApexTrade")
    {
        var safeIssuer = Uri.EscapeDataString(issuer);
        var safeEmail = Uri.EscapeDataString(email);
        return $"otpauth://totp/{safeIssuer}:{safeEmail}?secret={secret}&issuer={safeIssuer}&algorithm=SHA1&digits=6&period=30";
    }

    public static string ComputeCode(string base32Secret, long timeStep)
    {
        var key = FromBase32(base32Secret);
        var stepBytes = BitConverter.GetBytes(timeStep);
        if (BitConverter.IsLittleEndian) Array.Reverse(stepBytes);

        using var hmac = new HMACSHA1(key);
        var hash = hmac.ComputeHash(stepBytes);
        int offset = hash[^1] & 0x0F;
        int binaryCode =
            ((hash[offset] & 0x7F) << 24) |
            ((hash[offset + 1] & 0xFF) << 16) |
            ((hash[offset + 2] & 0xFF) << 8) |
            (hash[offset + 3] & 0xFF);

        int otp = binaryCode % 1_000_000;
        return otp.ToString("D6");
    }

    public static bool VerifyCode(string? base32Secret, string? code, DateTime? utcNow = null)
    {
        if (string.IsNullOrWhiteSpace(base32Secret) || string.IsNullOrWhiteSpace(code))
            return false;

        var cleanCode = code.Trim().Replace(" ", "");
        if (cleanCode.Length != 6 || !cleanCode.All(char.IsDigit))
            return false;

        var now = utcNow ?? DateTime.UtcNow;
        long unixSeconds = new DateTimeOffset(now, TimeSpan.Zero).ToUnixTimeSeconds();
        long currentStep = unixSeconds / 30;

        // Allow +-1 step (30s skew tolerance)
        for (long offset = -1; offset <= 1; offset++)
        {
            if (ComputeCode(base32Secret, currentStep + offset) == cleanCode)
                return true;
        }
        return false;
    }

    public static string ToBase32(byte[] data)
    {
        if (data.Length == 0) return string.Empty;
        var output = new StringBuilder((data.Length * 8 + 4) / 5);
        int buffer = data[0];
        int next = 1;
        int bitsLeft = 8;

        while (bitsLeft > 0 || next < data.Length)
        {
            if (bitsLeft < 5)
            {
                if (next < data.Length)
                {
                    buffer <<= 8;
                    buffer |= data[next++] & 0xFF;
                    bitsLeft += 8;
                }
                else
                {
                    int pad = 5 - bitsLeft;
                    buffer <<= pad;
                    bitsLeft += pad;
                }
            }
            int index = 0x1F & (buffer >> (bitsLeft - 5));
            bitsLeft -= 5;
            output.Append(Base32Alphabet[index]);
        }
        return output.ToString();
    }

    public static byte[] FromBase32(string base32)
    {
        var clean = base32.Trim().Replace(" ", "").Replace("=", "").ToUpperInvariant();
        if (clean.Length == 0) return Array.Empty<byte>();

        var bytes = new List<byte>(clean.Length * 5 / 8);
        int buffer = 0;
        int bitsLeft = 0;

        foreach (char c in clean)
        {
            int val = Base32Alphabet.IndexOf(c);
            if (val < 0) throw new FormatException($"Invalid Base32 character: {c}");
            buffer = (buffer << 5) | val;
            bitsLeft += 5;
            if (bitsLeft >= 8)
            {
                bytes.Add((byte)((buffer >> (bitsLeft - 8)) & 0xFF));
                bitsLeft -= 8;
            }
        }
        return bytes.ToArray();
    }
}

public static partial class ValidationHelper
{
    private static readonly Regex EmailRegex = new(@"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);
    private static readonly Regex UsernameRegex = new(@"^[a-zA-Z0-9_.-]{3,30}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static string? ValidateEmail(string? email)
    {
        if (string.IsNullOrWhiteSpace(email)) return "Введите корректный Email адрес";
        var trimmed = email.Trim();
        if (trimmed.Length > 254 || !EmailRegex.IsMatch(trimmed))
            return "Некорректный формат Email адреса";
        return null;
    }

    public static string? ValidateUsername(string? username)
    {
        if (string.IsNullOrWhiteSpace(username)) return "Введите имя пользователя (Username)";
        var trimmed = username.Trim();
        if (trimmed.Length < 3 || trimmed.Length > 30)
            return "Имя пользователя должно содержать от 3 до 30 символов";
        if (!UsernameRegex.IsMatch(trimmed))
            return "Имя пользователя может содержать только латинские буквы, цифры и символы _ . -";
        return null;
    }

    public static string? ValidatePassword(string? password)
    {
        if (string.IsNullOrWhiteSpace(password)) return "Введите пароль";
        if (password.Length < 6) return "Пароль должен содержать минимум 6 символов";
        if (password.Length > 100) return "Пароль слишком длинный (максимум 100 символов)";
        return null;
    }

    public static string? ValidateRegistration(string? email, string? username, string? password)
        => ValidateEmail(email) ?? ValidateUsername(username) ?? ValidatePassword(password);

    public static string? ValidateTpSl(bool isLongOrBuy, decimal referencePrice, decimal? tp, decimal? sl, decimal? liquidationPrice = null)
    {
        if (tp.HasValue)
        {
            if (tp.Value <= 0) return "Take Profit должен быть больше 0";
            if (isLongOrBuy && tp.Value <= referencePrice)
                return $"Для покупки/Long цена Take Profit ({tp.Value:F2}) должна быть выше цены входа ({referencePrice:F2})";
            if (!isLongOrBuy && tp.Value >= referencePrice)
                return $"Для продажи/Short цена Take Profit ({tp.Value:F2}) должна быть ниже цены входа ({referencePrice:F2})";
        }

        if (sl.HasValue)
        {
            if (sl.Value <= 0) return "Stop Loss должен быть больше 0";
            if (isLongOrBuy && sl.Value >= referencePrice)
                return $"Для покупки/Long цена Stop Loss ({sl.Value:F2}) должна быть ниже цены входа ({referencePrice:F2})";
            if (!isLongOrBuy && sl.Value <= referencePrice)
                return $"Для продажи/Short цена Stop Loss ({sl.Value:F2}) должна быть выше цены входа ({referencePrice:F2})";

            if (liquidationPrice.HasValue && liquidationPrice.Value > 0)
            {
                if (isLongOrBuy && sl.Value <= liquidationPrice.Value)
                    return $"Stop Loss ({sl.Value:F2}) должен быть выше цены ликвидации ({liquidationPrice.Value:F2})";
                if (!isLongOrBuy && sl.Value >= liquidationPrice.Value)
                    return $"Stop Loss ({sl.Value:F2}) должен быть ниже цены ликвидации ({liquidationPrice.Value:F2})";
            }
        }

        return null;
    }

    public static string ComputeUid(Guid userId)
    {
        var bytes = userId.ToByteArray();
        uint raw = BitConverter.ToUInt32(bytes, 0);
        uint uid = (raw % 90_000_000u) + 10_000_000u;
        return uid.ToString();
    }
}
