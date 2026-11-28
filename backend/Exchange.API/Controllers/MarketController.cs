using System.Security.Claims;
using Exchange.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Exchange.API.Controllers;

[ApiController]
[Route("api/market")]
public class MarketController : ControllerBase
{
    private readonly IMarketDataService _market;
    public MarketController(IMarketDataService market) => _market = market;

    private Guid CurrentUserId => Guid.Parse(
        User.FindFirst(ClaimTypes.NameIdentifier)?.Value
        ?? throw new UnauthorizedAccessException("Not authenticated"));

    /// <summary>Get all trading pairs</summary>
    [HttpGet("pairs")]
    public async Task<IActionResult> GetPairs(CancellationToken ct)
    {
        var result = await _market.GetTradingPairsAsync(ct);
        return Ok(result.Data);
    }

    /// <summary>Get all live tickers</summary>
    [HttpGet("tickers")]
    public async Task<IActionResult> GetTickers(CancellationToken ct)
    {
        var result = await _market.GetAllTickersAsync(ct);
        return Ok(result.Data);
    }

    /// <summary>Get single ticker</summary>
    [HttpGet("tickers/{symbol}")]
    public async Task<IActionResult> GetTicker(string symbol, CancellationToken ct)
    {
        var result = await _market.GetTickerAsync(symbol, ct);
        return result.IsSuccess ? Ok(result.Data) : NotFound(new { error = result.Error });
    }

    /// <summary>Get kline/candlestick data (intervals: 1m, 5m, 15m, 1h, 4h, 1d)</summary>
    [HttpGet("klines/{symbol}")]
    public async Task<IActionResult> GetKlines(string symbol,
        [FromQuery] string interval = "1h",
        [FromQuery] int limit = 300,
        CancellationToken ct = default)
    {
        var result = await _market.GetKlinesAsync(symbol, interval, limit, ct);
        return result.IsSuccess ? Ok(result.Data) : BadRequest(new { error = result.Error });
    }

    /// <summary>Get live order book snapshot</summary>
    [HttpGet("orderbook/{symbol}")]
    public async Task<IActionResult> GetOrderBook(string symbol, CancellationToken ct)
    {
        var result = await _market.GetOrderBookAsync(symbol, ct);
        return result.IsSuccess ? Ok(result.Data) : BadRequest(new { error = result.Error });
    }

    /// <summary>Get recent market trades</summary>
    [HttpGet("trades/{symbol}")]
    public async Task<IActionResult> GetTrades(string symbol,
        [FromQuery] int limit = 50, CancellationToken ct = default)
    {
        var result = await _market.GetRecentTradesAsync(symbol, limit, ct);
        return Ok(result.Data ?? new());
    }

    /// <summary>Get authenticated user's favorite trading pair symbols</summary>
    [HttpGet("favorites")]
    [Authorize]
    public async Task<IActionResult> GetFavorites(CancellationToken ct)
    {
        var result = await _market.GetUserFavoritesAsync(CurrentUserId, ct);
        return Ok(result.Data);
    }

    /// <summary>Toggle a trading pair in user's favorites</summary>
    [HttpPost("favorites/{symbol}")]
    [Authorize]
    public async Task<IActionResult> ToggleFavorite(string symbol, CancellationToken ct)
    {
        var result = await _market.ToggleFavoriteAsync(CurrentUserId, symbol, ct);
        return result.IsSuccess ? Ok(result.Data) : StatusCode(result.StatusCode, new { error = result.Error });
    }
}

[ApiController]
[Route("api/analytics")]
[Authorize]
public class AnalyticsController : BaseController
{
    private readonly IMarketDataService _market;
    public AnalyticsController(IMarketDataService market) => _market = market;

    /// <summary>Get portfolio analytics and equity curve</summary>
    [HttpGet("portfolio")]
    public async Task<IActionResult> GetPortfolio(CancellationToken ct)
    {
        var result = await _market.GetPortfolioAnalyticsAsync(CurrentUserId, ct);
        return Ok(result.Data);
    }
}
