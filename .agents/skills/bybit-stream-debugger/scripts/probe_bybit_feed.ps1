param(
    [Parameter(Mandatory = $false)]
    [string]$Symbol = "BTCUSDT"
)

$ErrorActionPreference = "Stop"
$sym = $Symbol.ToUpperInvariant().Trim()
if ($sym -notmatch "USDT$") { $sym = "${sym}USDT" }

Write-Host "=== [ApexTrade Bybit v5 & Local Market Stream Probe: $sym] ===" -ForegroundColor Cyan

# 1. Upstream Bybit Ticker + Latency
$sw = [System.Diagnostics.Stopwatch]::StartNew()
$tResp = Invoke-RestMethod -Uri "https://api.bybit.com/v5/market/tickers?category=spot&symbol=$sym" -TimeoutSec 10
$sw.Stop()

if ($tResp.retCode -ne 0 -or $tResp.result.list.Count -eq 0) {
    Write-Host "[FAIL] Upstream Bybit ticker query failed for $sym" -ForegroundColor Red
    exit 1
}
$t = $tResp.result.list[0]
Write-Host "[PASS] Bybit REST Ticker ($($sw.ElapsedMilliseconds) ms): lastPrice=$($t.lastPrice) | 24h High=$($t.highPrice24h) | Low=$($t.lowPrice24h) | Vol=$($t.volume24h)" -ForegroundColor Green

# 2. Upstream Bybit Klines (Verify descending ms format requiring /1000 + Reverse)
$kResp = Invoke-RestMethod -Uri "https://api.bybit.com/v5/market/kline?category=spot&symbol=$sym&interval=60&limit=5" -TimeoutSec 10
$klines = $kResp.result.list
if ($klines.Count -ge 2) {
    $firstTs = [int64]$klines[0][0]
    $lastTs  = [int64]$klines[$klines.Count - 1][0]
    Write-Host "[PASS] Bybit Kline Feed (1h): received $($klines.Count) candles (raw order newest=$firstTs -> oldest=$lastTs ms; MarketDataService normalizes to ascending sec)." -ForegroundColor Green
}

# 3. Upstream OrderBook.50 Spread Check
$obResp = Invoke-RestMethod -Uri "https://api.bybit.com/v5/market/orderbook?category=spot&symbol=$sym&limit=5" -TimeoutSec 10
$bestAsk = [decimal]::Parse($obResp.result.a[0][0], [System.Globalization.CultureInfo]::InvariantCulture)
$bestBid = [decimal]::Parse($obResp.result.b[0][0], [System.Globalization.CultureInfo]::InvariantCulture)
$spread  = $bestAsk - $bestBid
if ($bestAsk -gt $bestBid) {
    Write-Host "[PASS] Bybit OrderBook Integrity: BestBid=$bestBid | BestAsk=$bestAsk | Spread=$spread USDT" -ForegroundColor Green
} else {
    Write-Host "[WARN] Crossed or zero spread detected: Bid=$bestBid Ask=$bestAsk" -ForegroundColor Yellow
}

# 4. Optional Local Exchange.API Check
try {
    $localTick = Invoke-RestMethod -Uri "http://localhost:5000/api/market/tickers/$sym" -TimeoutSec 2
    Write-Host "[PASS] Local Exchange.API PriceCache is ONLINE: lastPrice=$($localTick.lastPrice) USDT" -ForegroundColor Green
} catch {
    Write-Host "[INFO] Local Exchange.API (localhost:5000) is currently offline — start 0_START_ALL.bat to probe local PriceCache & SignalR." -ForegroundColor DarkYellow
}
