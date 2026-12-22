# Canonical Financial Formulas & Balance Invariants

All variables below are C# `decimal` mapped to PostgreSQL `NUMERIC(28,10)`.

## 1. Position Sizing & Margin
* **Notional Value:** `Notional = EntryPrice * Quantity`
* **Initial Margin (Collateral):** `InitialMargin = Notional / Leverage` (`1 <= Leverage <= 50`)
* **Maintenance Margin (`MMR = 0.005m`):** `MaintenanceMargin = Notional * 0.005m`
* **Trading Commissions:**
  * Spot Market / Limit: `Fee = Notional * 0.001m` (`0.10%`)
  * Futures Market / Limit: `Fee = Notional * 0.0005m` (`0.05%`)

## 2. Isolated Liquidation Price (`MMR = 0.005m`)
* **Long Position:**
  `LiquidationPrice = EntryPrice * (1m - (1m / Leverage) + 0.005m)`
* **Short Position:**
  `LiquidationPrice = EntryPrice * (1m + (1m / Leverage) - 0.005m)`

## 3. PnL, ROE % & Negative Balance Protection
* **Unrealized / Gross PnL:**
  * Long: `(CurrentPrice - EntryPrice) * Quantity`
  * Short: `(EntryPrice - CurrentPrice) * Quantity`
* **Return on Equity (`ROE %`):**
  `RoePercent = InitialMargin > 0 ? (UnrealizedPnl / InitialMargin) * 100m : 0m`
* **Position Close Payout to Futures Wallet:**
  `Payout = Math.Max(0m, ReleasedInitialMargin + GrossPnl - ClosingFee)`

## 4. Take Profit / Stop Loss Validation Rules (`ValidationHelper.ValidateTpSl`)
* **Long / Spot Buy:** `TakeProfit > EntryPrice` and `LiquidationPrice < StopLoss < EntryPrice`.
* **Short:** `TakeProfit < EntryPrice` and `EntryPrice < StopLoss < LiquidationPrice`.

## 5. Wallet Conservation & Concurrency Locks
* **Total Balance Identity:** `TotalBalance == AvailableBalance + LockedBalance` (`AvailableBalance >= 0`, `LockedBalance >= 0`).
* **Limit Order Fill (`MatchingEngineService`):** Acquire row lock via `SELECT * FROM orders WHERE id = {0} FOR UPDATE` inside transaction before checking `status == 'Open'`.
* **Liquidation / TP-SL Trigger (`LiquidationEngineService`):** Atomic optimistic update checking `WHERE id = {id} AND status = 'Open' AND version = {version}`.
