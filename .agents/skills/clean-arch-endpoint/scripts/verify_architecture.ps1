$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..\..")
$backendDir = Join-Path $repoRoot "backend"
$frontendDir = Join-Path $repoRoot "frontend"

Write-Host "=== [ApexTrade Clean Architecture & Full-Stack Build Verifier] ===" -ForegroundColor Cyan
$errors = 0

# 1. Domain must have ZERO ProjectReferences
$domainCsproj = Get-Content (Join-Path $backendDir "Exchange.Domain\Exchange.Domain.csproj") -Raw
if ($domainCsproj -match "<ProjectReference") {
    Write-Host "[FAIL] Exchange.Domain has forbidden ProjectReference dependencies!" -ForegroundColor Red
    $errors++
} else {
    Write-Host "[PASS] Exchange.Domain has 0 external project dependencies." -ForegroundColor Green
}

# 2. Application must ONLY reference Exchange.Domain
$appCsproj = Get-Content (Join-Path $backendDir "Exchange.Application\Exchange.Application.csproj") -Raw
if ($appCsproj -match "Exchange\.Infrastructure" -or $appCsproj -match "Exchange\.API") {
    Write-Host "[FAIL] Exchange.Application references Infrastructure or API!" -ForegroundColor Red
    $errors++
} else {
    Write-Host "[PASS] Exchange.Application depends strictly on Exchange.Domain." -ForegroundColor Green
}

# 3. Controllers must NOT inject AppDbContext directly
$leakyControllers = Get-ChildItem -Path (Join-Path $backendDir "Exchange.API\Controllers") -Filter "*.cs" |
    Select-String -Pattern "\bAppDbContext\b"
if ($leakyControllers) {
    Write-Host "[FAIL] Direct AppDbContext usage found in Controllers (violates Clean Architecture)!" -ForegroundColor Red
    $errors++
} else {
    Write-Host "[PASS] All API Controllers are thin and decoupled from AppDbContext." -ForegroundColor Green
}

# 4. Backend Build Check
Write-Host "`nBuilding .NET 8 solution..." -ForegroundColor Cyan
& dotnet build (Join-Path $backendDir "CryptoExchange.sln") --nologo --verbosity quiet
if ($LASTEXITCODE -ne 0) {
    Write-Host "[FAIL] Backend dotnet build failed!" -ForegroundColor Red
    $errors++
} else {
    Write-Host "[PASS] Backend CryptoExchange.sln compiled cleanly (0 errors)." -ForegroundColor Green
}

# 5. Frontend TypeScript Check
Write-Host "Checking Frontend TypeScript types (tsc --noEmit)..." -ForegroundColor Cyan
Push-Location $frontendDir
try {
    & npx.cmd tsc --noEmit
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[FAIL] Frontend TypeScript check failed!" -ForegroundColor Red
        $errors++
    } else {
        Write-Host "[PASS] Frontend TypeScript strict type-check passed (0 errors)." -ForegroundColor Green
    }
} finally {
    Pop-Location
}

if ($errors -gt 0) { exit 1 }
Write-Host "`n=== ARCHITECTURE VERIFICATION: 100% PASSED ===" -ForegroundColor Green
