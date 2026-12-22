# ApexTrade CryptoExchange — AI-Native Engineering Rules (`AGENTS.md`)

This repository contains **ApexTrade**, a real-time Paper Trading Cryptocurrency Exchange (Spot & Isolated Perpetual Futures up to `50x`) powered by live **Bybit v5** market feeds. All AI agents operating in this workspace MUST follow the architectural boundaries and fintech invariants below.

---

## 1. Repository & Clean Architecture Map

* `database/init_db.sql` — Canonical PostgreSQL 15+ DDL (11 tables in `snake_case`, indexes, `CHECK` constraints) and idempotent seed data (26 assets, 25 `USDT` pairs).
* `backend/CryptoExchange.sln` — .NET 8 Web API organized strictly by Clean Architecture:
  * `Exchange.Domain` — Entities (`User`, `Wallet`, `Order`, `Trade`, `FuturesPosition`, `Asset`, `TradingPair`, `Transfer`, `CryptoAddress`, `RefreshToken`, `FavoritePair`), enums, and pure domain formulas (`UnrealizedPnl`, `ROE %`). **Zero external project dependencies.**
  * `Exchange.Application` — Service interfaces (`IAuthService`, `IOrderService`, `IFuturesService`, `IWalletService`, `IMarketDataService`, `INotificationService`, `IPriceCache`), DTO records, and `Result<T>` response wrapper. **Depends only on `Exchange.Domain`.**
  * `Exchange.Infrastructure` — EF Core `AppDbContext`, `EntityConfigurations.cs` (Fluent API), business services, RFC 6238 `TotpHelper`, `PriceCache` (`ConcurrentDictionary`), and 3 `BackgroundService` workers (`BybitWebSocketService`, `MatchingEngineService`, `LiquidationEngineService`).
  * `Exchange.API` — Thin REST controllers, `ExchangeHub` (SignalR `/hubs/exchange`), `GlobalExceptionMiddleware`, JWT Bearer & Swagger OpenAPI configuration (`Program.cs`).
  * `Exchange.Tests` — xUnit + FluentAssertions automated test suite (`FinancialCalculationsTests.cs`).
* `frontend/` — React 18 + TypeScript 5 + Vite 5 + Tailwind CSS 3 + Zustand (`useAuthStore`, `useMarketStore`, `useTradeStore`) + `TradingView Lightweight Charts` + `@microsoft/signalr`.

---

## 2. Non-Negotiable Fintech & Database Invariants

1. **Exact Decimal Arithmetic Only:**
   * **NEVER** use `float` or `double` for prices, quantities, balances, margins, fees, or PnL in C#. Always use `decimal`.
   * In PostgreSQL and `EntityConfigurations.cs`, all monetary and quantity columns MUST use `NUMERIC(28,10)` (`HasPrecision(28, 10)`).
2. **Manual SQL Schema Governance:**
   * **NEVER** call `Database.Migrate()` or `Database.EnsureCreated()` in `Program.cs`. Schema changes must be added idempotently to `database/init_db.sql` and mapped explicitly via Fluent API in `EntityConfigurations.cs` (including `b.Ignore(x => x.CreatedAt)` on entities whose table uses `opened_at` instead of `created_at`).
3. **ACID Transactions & Race-Condition Protection:**
   * Every balance, order, transfer, or position mutation MUST run inside `await using var tx = await _db.Database.BeginTransactionAsync(ct);`.
   * Preserve pessimistic row locking (`SELECT ... FOR UPDATE`) in `MatchingEngineService` and optimistic concurrency (`version` token check) in `LiquidationEngineService`.
   * Enforce Negative Balance Protection (`Math.Max(0m, marginToReturn + netPnl)`) on isolated futures settlements.
4. **Real-Time Quote Pipeline:**
   * Live market prices must be read in `O(1)` time from `IPriceCache` (warmed up via Bybit REST on startup and updated continuously by `BybitWebSocketService`), with REST fallback via `IMarketDataService.GetTickerAsync` only on cache miss.
   * Keep SignalR broadcast throttling intact (`250 ms` for tickers, `350 ms` for `orderbook.50`) and merge partial Bybit WebSocket `delta` frames against cached `snapshot` fields so 24h statistics are never zeroed out.
5. **API & Serialization Conventions:**
   * Business failures return `Result<T>.Failure(message, statusCode)` — do not throw exceptions for expected validation errors.
   * Keep `JsonStringEnumConverter` enabled on both MVC Controllers and SignalR JSON protocol so string literals (`"Market"`, `"Limit"`, `"Spot"`, `"Futures"`, `"Long"`, `"Short"`) serialize cleanly.

---

## 3. Specialized Workspace Skills (`.agents/skills/`)

Activate the matching skill before executing any of these workflows:

* **`coin-listing`** (`.agents/skills/coin-listing/SKILL.md`) — Listing a new cryptocurrency asset and `<SYMBOL>USDT` trading pair end-to-end (Bybit v5 verification, SQL seeding, deposit address network rules, frontend badge).
* **`financial-risk-audit`** (`.agents/skills/financial-risk-audit/SKILL.md`) — Auditing or modifying margin, liquidation (`MMR = 0.005`), PnL, ROE %, commission formulas, ACID locks, and running the 35 xUnit financial tests.
* **`bybit-stream-debugger`** (`.agents/skills/bybit-stream-debugger/SKILL.md`) — Diagnosing Bybit v5 REST/WebSocket feeds, `snapshot`/`delta` merging, `Lightweight Charts` ascending Unix timestamps, and SignalR hub streams.
* **`clean-arch-endpoint`** (`.agents/skills/clean-arch-endpoint/SKILL.md`) — Adding new backend endpoints, domain entities, DTOs, and frontend store integrations strictly across the 5 Clean Architecture layers.
* **`exchange-smoke-runner`** (`.agents/skills/exchange-smoke-runner/SKILL.md`) — Running full-stack health checks and end-to-end API trading smoke tests (Registration → Spot → Account Transfer → Futures 10x → Analytics).
* **`mcp-ai-trading`** (`.agents/skills/mcp-ai-trading/SKILL.md`) — Operating the official `apextrade-exchange` Model Context Protocol (`mcp-server/index.mjs`) with personal `SHA-256` `apx_mcp_...` keys (`X-Mcp-Key`), scope checks (`Read-Only` vs `Read + Trade`), and automated MCP JSON-RPC verification.
