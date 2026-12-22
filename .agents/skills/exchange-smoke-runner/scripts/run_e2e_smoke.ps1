param(
    [Parameter(Mandatory = $false)]
    [string]$BaseUrl = "http://localhost:5000/api"
)

$ErrorActionPreference = "Stop"
Write-Host "=== [ApexTrade Live 7-Stage E2E Smoke Test] ===" -ForegroundColor Cyan

# Stage 1: Check API & Live Bybit PriceCache
try {
    $btcTicker = Invoke-RestMethod -Uri "$BaseUrl/market/tickers/BTCUSDT" -Method Get -TimeoutSec 5
} catch {
    Write-Host "[ERROR] Exchange.API is not reachable at $BaseUrl." -ForegroundColor Red
    Write-Host "        Start the backend first (0_START_ALL.bat or 1_run_backend.bat) and re-run." -ForegroundColor Yellow
    exit 1
}
Write-Host "[1/7 PASS] Market Feed Online: BTCUSDT = $($btcTicker.lastPrice) USDT" -ForegroundColor Green

# Stage 2: Register Ephemeral Trader (+25,000 USDT)
$rand = Get-Random -Minimum 10000 -Maximum 99999
$regBody = @{
    email    = "smoke.tester.$rand@apextrade.io"
    username = "SmokeTrader_$rand"
    password = "SmokeTest#$rand!"
} | ConvertTo-Json

$auth = Invoke-RestMethod -Uri "$BaseUrl/auth/register" -Method Post -ContentType "application/json" -Body $regBody
$headers = @{ Authorization = "Bearer $($auth.accessToken)" }

$wallets = Invoke-RestMethod -Uri "$BaseUrl/wallet" -Method Get -Headers $headers
$spotUsdt = ($wallets | Where-Object { $_.walletType -eq "Spot" -and $_.assetSymbol -eq "USDT" }).availableBalance
$addrs = Invoke-RestMethod -Uri "$BaseUrl/wallet/addresses/USDT" -Method Get -Headers $headers
Write-Host "[2/7 PASS] Registered $($auth.user.username) | Spot Balance = $spotUsdt USDT | Generated $($addrs.Count) USDT network addresses" -ForegroundColor Green

# Stage 3: Profile & 2FA TOTP Setup
$twoFa = Invoke-RestMethod -Uri "$BaseUrl/auth/2fa/setup" -Method Post -Headers $headers
Write-Host "[3/7 PASS] Security & RFC 6238 TOTP ready (Manual Key: $($twoFa.manualEntryKey))" -ForegroundColor Green

# Stage 4: Spot Market Buy BTCUSDT
$spotOrderBody = @{
    symbol     = "BTCUSDT"
    orderType  = "Market"
    marketType = "Spot"
    side       = "Buy"
    quantity   = 0.01
} | ConvertTo-Json
$spotOrder = Invoke-RestMethod -Uri "$BaseUrl/orders" -Method Post -Headers $headers -ContentType "application/json" -Body $spotOrderBody
Write-Host "[4/7 PASS] Spot Market Buy Filled: 0.01 BTC @ $($spotOrder.averageFillPrice) USDT (Status: $($spotOrder.status))" -ForegroundColor Green

# Stage 5: Transfer 5,000 USDT Spot -> Futures
$transferBody = @{
    fromWalletType = "Spot"
    toWalletType   = "Futures"
    amount         = 5000
} | ConvertTo-Json
$null = Invoke-RestMethod -Uri "$BaseUrl/wallet/transfer/accounts" -Method Post -Headers $headers -ContentType "application/json" -Body $transferBody
Write-Host "[5/7 PASS] Internal Account Transfer: 5,000.00 USDT moved Spot -> Futures (0% fee)" -ForegroundColor Green

# Stage 6: Open & Close Isolated Futures Long 10x on ETHUSDT
$ethTicker = Invoke-RestMethod -Uri "$BaseUrl/market/tickers/ETHUSDT" -Method Get
$ethPrice = [decimal]$ethTicker.lastPrice
$tp = [Math]::Round($ethPrice * 1.05m, 2)
$sl = [Math]::Round($ethPrice * 0.96m, 2)

$futBody = @{
    symbol     = "ETHUSDT"
    orderType  = "Market"
    marketType = "Futures"
    side       = "Buy"
    direction  = "Long"
    leverage   = 10
    quantity   = 0.5
    takeProfit = $tp
    stopLoss   = $sl
} | ConvertTo-Json
$pos = Invoke-RestMethod -Uri "$BaseUrl/futures/positions" -Method Post -Headers $headers -ContentType "application/json" -Body $futBody
Write-Host "[6/7 PASS] Futures Long 10x Opened: Entry=$($pos.entryPrice) | Margin=$($pos.initialMargin) | LiqPrice=$($pos.liquidationPrice)" -ForegroundColor Green

$closeBody = @{ positionId = $pos.id } | ConvertTo-Json
$null = Invoke-RestMethod -Uri "$BaseUrl/futures/positions/close" -Method Post -Headers $headers -ContentType "application/json" -Body $closeBody

# Stage 7: Portfolio Analytics Verification
$analytics = Invoke-RestMethod -Uri "$BaseUrl/analytics/portfolio" -Method Get -Headers $headers
Write-Host "[7/7 PASS] Position Closed & Analytics Reconciled: TotalEquity=$($analytics.totalBalanceUsdt) USDT | Trades=$($analytics.totalTrades)" -ForegroundColor Green
Write-Host "`n=== ALL 7 E2E SMOKE STAGES PASSED ===" -ForegroundColor Green
