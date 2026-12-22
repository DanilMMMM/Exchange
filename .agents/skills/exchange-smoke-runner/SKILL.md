---
name: exchange-smoke-runner
description: >-
  Executes a live end-to-end (E2E) trading smoke test against the running
  ApexTrade backend and PostgreSQL database. Use this skill when asked to test
  the live platform, verify registration, JWT auth, 2FA setup, Spot orders,
  Spot-to-Futures transfers, 10x Futures positions, and portfolio analytics.
---

# Live Exchange End-to-End Smoke Runner (`exchange-smoke-runner`)

Use this skill to prove end-to-end operational readiness of the running `ApexTrade` stack (`PostgreSQL :5432` + `Exchange.API :5000`).

## Prerequisites

1. PostgreSQL service must be running with database `crypto_exchange_db` initialized from `database/init_db.sql`.
2. `Exchange.API` must be listening on `http://localhost:5000` (started via `0_START_ALL.bat`, `1_run_backend.bat`, or `dotnet run --launch-profile http` inside `backend/Exchange.API`).

## Running the Live 7-Stage E2E Smoke Pipeline

Execute the automated smoke script from the `Exchange/` root:

* Script: [run_e2e_smoke.ps1](./scripts/run_e2e_smoke.ps1)
* Command:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\.agents\skills\exchange-smoke-runner\scripts\run_e2e_smoke.ps1
  ```

## What the Pipeline Verifies Automatically

1. **Market Feed Readiness:** Confirms `GET /api/market/tickers/BTCUSDT` returns live Bybit price `> 0`.
2. **Account Provisioning:** Registers a fresh trader via `POST /api/auth/register` and asserts initial `25,000.00 USDT` Spot balance + unique multi-network deposit addresses (`GET /api/wallet/addresses/USDT`).
3. **Security & 2FA RFC 6238:** Calls `GET /api/auth/me` and `POST /api/auth/2fa/setup` to validate `otpauth://totp/ApexTrade` secret generation.
4. **Spot Execution:** Places a live `Market Buy` order on `BTCUSDT` (`POST /api/orders`) and verifies `0.10%` fee deduction and `BTC` wallet credit.
5. **Cross-Wallet Transfer:** Transfers `5,000 USDT` from `Spot` → `Futures` (`POST /api/wallet/transfer/accounts`).
6. **Isolated Futures Lifecycle:** Opens a `Long 10x` `ETHUSDT` position with `TakeProfit` & `StopLoss` (`POST /api/futures/positions`), verifies `LiquidationPrice < EntryPrice`, and closes the position (`POST /api/futures/positions/close`).
7. **Portfolio Analytics Reconciliation:** Queries `GET /api/analytics/portfolio` and verifies positive total equity, recorded trade count, and equity curve generation.
