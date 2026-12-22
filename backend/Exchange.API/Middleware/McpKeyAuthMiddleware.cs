using System.Security.Claims;
using System.Text.Json;
using Exchange.Application.Interfaces;

namespace Exchange.API.Middleware;

public class McpKeyAuthMiddleware
{
    private readonly RequestDelegate _next;
    public const string HeaderName = "X-Mcp-Key";

    public McpKeyAuthMiddleware(RequestDelegate next) => _next = next;

    public async Task InvokeAsync(HttpContext ctx, IMcpKeyService mcpKeyService)
    {
        if (ctx.Request.Headers.TryGetValue(HeaderName, out var headerValues))
        {
            var rawKey = headerValues.FirstOrDefault()?.Trim();
            if (!string.IsNullOrEmpty(rawKey))
            {
                var validated = await mcpKeyService.ValidateKeyAsync(rawKey, ctx.RequestAborted);
                if (validated == null)
                {
                    ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    ctx.Response.ContentType = "application/json";
                    await ctx.Response.WriteAsync(
                        JsonSerializer.Serialize(new { error = "Недействительный или отозванный MCP-ключ (X-Mcp-Key)" }));
                    return;
                }

                // Prevent Read-Only MCP keys from calling mutating endpoints
                var method = ctx.Request.Method;
                var isMutating = HttpMethods.IsPost(method)
                                 || HttpMethods.IsPut(method)
                                 || HttpMethods.IsPatch(method)
                                 || HttpMethods.IsDelete(method);

                if (isMutating && !validated.AllowTrading)
                {
                    ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                    ctx.Response.ContentType = "application/json";
                    await ctx.Response.WriteAsync(
                        JsonSerializer.Serialize(new
                        {
                            error = "Данный MCP-ключ имеет права только на чтение (Read-Only). Торговые операции запрещены."
                        }));
                    return;
                }

                var claims = new[]
                {
                    new Claim(ClaimTypes.NameIdentifier, validated.UserId.ToString()),
                    new Claim("auth_method", "mcp_key"),
                    new Claim("mcp_key_id", validated.KeyId.ToString())
                };
                ctx.User = new ClaimsPrincipal(new ClaimsIdentity(claims, "McpKey"));
            }
        }

        await _next(ctx);
    }
}
