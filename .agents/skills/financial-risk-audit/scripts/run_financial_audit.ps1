$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..\..")
$backendDir = Join-Path $repoRoot "backend"

Write-Host "=== [ApexTrade Financial & Risk Engine Audit] ===" -ForegroundColor Cyan
$failures = 0

# 1. Check for forbidden float/double in Domain & Application DTOs
$floatHits = Get-ChildItem -Path (Join-Path $backendDir "Exchange.Domain"), (Join-Path $backendDir "Exchange.Application\DTOs") -Recurse -Filter "*.cs" |
    Select-String -Pattern "\b(float|double)\b"
if ($floatHits) {
    Write-Host "[FAIL] Found forbidden float/double types in financial models:" -ForegroundColor Red
    $floatHits | ForEach-Object { Write-Host "  $($_.Path):$($_.LineNumber) $($_.Line.Trim())" -ForegroundColor Red }
    $failures++
} else {
    Write-Host "[PASS] Zero float/double fields in Exchange.Domain & Exchange.Application/DTOs (strict decimal)." -ForegroundColor Green
}

# 2. Check Program.cs for forbidden auto-migrations (ignoring comments) & required JsonStringEnumConverter
$programCsRaw = Get-Content (Join-Path $backendDir "Exchange.API\Program.cs") -Raw
$programCsNoComments = $programCsRaw -replace "(?m)//.*$", ""
if ($programCsNoComments -match "Database\.Migrate\s*\(" -or $programCsNoComments -match "EnsureCreated\s*\(") {
    Write-Host "[FAIL] Forbidden Database.Migrate/EnsureCreated call detected in Program.cs!" -ForegroundColor Red
    $failures++
} else {
    Write-Host "[PASS] Manual SQL schema governance verified (no Database.Migrate in Program.cs)." -ForegroundColor Green
}

if ($programCsNoComments -match "JsonStringEnumConverter") {
    Write-Host "[PASS] JsonStringEnumConverter is active in Program.cs." -ForegroundColor Green
} else {
    Write-Host "[FAIL] JsonStringEnumConverter missing in Program.cs!" -ForegroundColor Red
    $failures++
}

# 3. Verify ACID transactions in all 5 money-mutating services
$txFiles = @(
    "Exchange.Infrastructure\Services\OrderService.cs",
    "Exchange.Infrastructure\Services\FuturesService.cs",
    "Exchange.Infrastructure\Services\WalletService.cs",
    "Exchange.Infrastructure\BackgroundServices\MatchingEngineService.cs",
    "Exchange.Infrastructure\BackgroundServices\LiquidationEngineService.cs"
)
foreach ($rel in $txFiles) {
    $content = Get-Content (Join-Path $backendDir $rel) -Raw
    if ($content -match "BeginTransactionAsync") {
        Write-Host "[PASS] ACID BeginTransactionAsync verified in $rel" -ForegroundColor Green
    } else {
        Write-Host "[FAIL] Missing BeginTransactionAsync in $rel!" -ForegroundColor Red
        $failures++
    }
}

# 4. Verify NUMERIC(28,10) precision in EntityConfigurations.cs
$entityCfg = Get-Content (Join-Path $backendDir "Exchange.Infrastructure\Data\Configurations\EntityConfigurations.cs") -Raw -ErrorAction SilentlyContinue
if (-not $entityCfg) {
    $cfgFile = Get-ChildItem -Path (Join-Path $backendDir "Exchange.Infrastructure") -Recurse -Filter "EntityConfigurations.cs" | Select-Object -First 1
    if ($cfgFile) { $entityCfg = Get-Content $cfgFile.FullName -Raw }
}
$precMatches = ([regex]::Matches($entityCfg, "HasPrecision\(\s*28\s*,\s*10\s*\)")).Count
if ($precMatches -ge 15) {
    Write-Host "[PASS] NUMERIC(28,10) Fluent API mapping verified ($precMatches precision rules)." -ForegroundColor Green
} else {
    Write-Host "[FAIL] Expected >= 15 HasPrecision(28, 10) mappings, found $precMatches." -ForegroundColor Red
    $failures++
}

# 5. Run xUnit Financial Test Suite
Write-Host "`nRunning xUnit financial test suite (dotnet test)..." -ForegroundColor Cyan
$slnPath = Join-Path $backendDir "CryptoExchange.sln"
& dotnet test $slnPath --nologo --verbosity minimal
if ($LASTEXITCODE -ne 0) {
    Write-Host "[FAIL] xUnit test run reported failures!" -ForegroundColor Red
    $failures++
} else {
    Write-Host "[PASS] All xUnit financial calculations & TOTP tests passed." -ForegroundColor Green
}

if ($failures -gt 0) {
    Write-Host "`nAUDIT FAILED with $failures issue(s)." -ForegroundColor Red
    exit 1
}
Write-Host "`n=== AUDIT RESULT: 100% PASSED ===" -ForegroundColor Green
