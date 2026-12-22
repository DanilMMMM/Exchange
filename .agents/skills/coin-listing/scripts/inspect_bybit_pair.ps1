param(
    [Parameter(Mandatory = $true)]
    [string]$Symbol,

    [Parameter(Mandatory = $false)]
    [string]$Name = ""
)

$ErrorActionPreference = "Stop"
$baseSymbol = ($Symbol.ToUpperInvariant() -replace "USDT$", "").Trim()
$pairSymbol = "${baseSymbol}USDT"
if ([string]::IsNullOrWhiteSpace($Name)) { $Name = $baseSymbol }

Write-Host "=== [ApexTrade Coin-Listing Inspector] ===" -ForegroundColor Cyan
Write-Host "Querying Bybit v5 Spot API for $pairSymbol ..." -ForegroundColor Gray

$instUrl = "https://api.bybit.com/v5/market/instruments-info?category=spot&symbol=$pairSymbol"
$tickUrl = "https://api.bybit.com/v5/market/tickers?category=spot&symbol=$pairSymbol"

$instResp = Invoke-RestMethod -Uri $instUrl -Method Get -TimeoutSec 15
if ($instResp.retCode -ne 0 -or $instResp.result.list.Count -eq 0) {
    Write-Host "[ERROR] Pair $pairSymbol was NOT found on Bybit v5 Spot!" -ForegroundColor Red
    exit 1
}

$inst = $instResp.result.list[0]
$tickResp = Invoke-RestMethod -Uri $tickUrl -Method Get -TimeoutSec 15
$ticker = if ($tickResp.result.list.Count -gt 0) { $tickResp.result.list[0] } else { $null }

function Get-DecimalPlaces([string]$val) {
    $clean = $val.TrimEnd('0')
    if ($clean -match "\.(\d+)") { return $Matches[1].Length }
    return 0
}

$tickSize  = [string]$inst.priceFilter.tickSize
$basePrec  = [string]$inst.lotSizeFilter.basePrecision
$minQty    = [string]$inst.lotSizeFilter.minOrderQty
$precPrice = [Math]::Max(2, (Get-DecimalPlaces $tickSize))
$precQty   = Get-DecimalPlaces $basePrec

Write-Host "[OK] Bybit v5 Status : $($inst.status)" -ForegroundColor Green
if ($ticker) {
    Write-Host "[OK] Live Last Price : $($ticker.lastPrice) USDT (24h Turnover: $($ticker.turnover24h) USDT)" -ForegroundColor Green
}
Write-Host "     tickSize        : $tickSize -> precision_price = $precPrice"
Write-Host "     basePrecision   : $basePrec -> precision_qty   = $precQty"
Write-Host "     minOrderQty     : $minQty"
Write-Host ""
Write-Host "--- Ready-to-Run Idempotent PostgreSQL SQL ---" -ForegroundColor Yellow

$sql = @"
INSERT INTO assets (symbol, name, is_base_currency, precision_price, precision_qty)
VALUES ('$baseSymbol', '$Name', FALSE, $precPrice, $precQty)
ON CONFLICT (symbol) DO NOTHING;

INSERT INTO trading_pairs (symbol, base_asset_id, quote_asset_id, min_qty, step_size, min_notional)
SELECT '$pairSymbol', a.id, u.id, $minQty, $basePrec, 1
FROM assets a, assets u
WHERE a.symbol = '$baseSymbol' AND u.symbol = 'USDT'
ON CONFLICT (symbol) DO NOTHING;
"@

Write-Output $sql
