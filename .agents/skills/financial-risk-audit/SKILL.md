---
name: financial-risk-audit
description: >-
  Audits financial calculation precision, isolated futures margin and
  liquidation formulas, commission rates, ACID database transactions, and
  concurrency locks across the ApexTrade backend. Use this skill when modifying
  order/position/wallet services or when asked to audit or verify financial
  correctness and run unit tests.
---

# Financial Core & Risk Engine Audit Skill (`financial-risk-audit`)

Use this runbook whenever reviewing, modifying, or verifying money-handling code (`OrderService`, `FuturesService`, `WalletService`, `MatchingEngineService`, `LiquidationEngineService`, `Wallet`, `FuturesPosition`).

## Step 1: Execute Automated Static & Unit-Test Audit

Run the bundled financial audit script from the repository root (`Exchange/`):

* Script: [run_financial_audit.ps1](./scripts/run_financial_audit.ps1)
* Command:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\.agents\skills\financial-risk-audit\scripts\run_financial_audit.ps1
  ```

This script automatically verifies:
1. Absence of `float` / `double` properties in Domain entities and Application DTOs.
2. Absence of forbidden `Database.Migrate()` / `EnsureCreated()` calls in `Exchange.API`.
3. Presence of explicit `BeginTransactionAsync` ACID blocks across all 5 transactional engines.
4. Presence of `HasPrecision(28, 10)` in `EntityConfigurations.cs`.
5. Full execution of all **35 xUnit tests** in `Exchange.Tests`.

## Step 2: Verify Mathematical Formulas Against Canonical Spec

Cross-check any modified calculation against [formulas_and_invariants.md](./references/formulas_and_invariants.md):

* Spot fee = `0.10%` (`0.001m`), Futures fee = `0.05%` (`0.0005m`).
* Maintenance Margin Rate (`MMR`) = `0.50%` (`0.005m`).
* Isolated Futures settlement payout MUST clamp at zero (`Math.Max(0m, initialMargin + netPnl)`) so user wallet balances can never turn negative.
* Locking funds for a Limit order MUST preserve total balance (`AvailableBalance` decreases by exact `lockedAmount`, `LockedBalance` increases by exact `lockedAmount`).

## Step 3: Add Regression Test Coverage

Every bugfix or new formula branch in financial services MUST add or update an `[Fact]` or `[Theory]` test in `backend/Exchange.Tests/FinancialCalculationsTests.cs` using `FluentAssertions` (`Should().BeApproximately(..., 0.0001m)` or exact `decimal` equality).
