---
name: bybit-stream-debugger
description: >-
  Diagnoses and troubleshoots real-time market data feeds between Bybit v5
  Public REST/WebSocket API, the in-memory PriceCache, SignalR ExchangeHub, and
  TradingView Lightweight Charts. Use this skill when chart candles, 24h ticker
  stats, order book depth, or live WebSocket updates are missing, delayed, or
  malformed.
---

# Bybit v5 Feed & SignalR Stream Debugger (`bybit-stream-debugger`)

Follow this diagnostic workflow whenever candlesticks, live prices, 24h volumes, or order books behave unexpectedly.

## Step 1: Probe Upstream Bybit v5 & Local API Latency

Run the live feed probe script from the `Exchange/` root:

* Script: [probe_bybit_feed.ps1](./scripts/probe_bybit_feed.ps1)
* Command:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\.agents\skills\bybit-stream-debugger\scripts\probe_bybit_feed.ps1 -Symbol BTCUSDT
  ```

This checks upstream Bybit REST reachability (`tickers`, `kline`, `orderbook`), validates `BestAsk > BestBid` spread integrity, measures round-trip latency in milliseconds, and checks local `http://localhost:5000/api/market/tickers` if `Exchange.API` is running.

## Step 2: Check Critical Bybit <-> Lightweight Charts Rules

When editing `MarketDataService.cs`, `BybitWebSocketService.cs`, or `TradingChart.tsx`, enforce these four protocol invariants:

1. **Reverse Kline Order & Unix Seconds (`MarketDataService.GetKlinesAsync`):**
   * Bybit `GET /v5/market/kline` returns candles **newest-first** in **milliseconds**.
   * `TradingView Lightweight Charts` (`series.setData()`) crashes if timestamps are not **strictly ascending Unix seconds**. Always divide `startTime` by `1000` and call `.Reverse()`.
2. **Merge `delta` Ticker Packets (`BybitWebSocketService`):**
   * On `wss://stream.bybit.com/v5/public/spot`, only the initial `tickers.{SYMBOL}` frame is a full `snapshot`; subsequent frames are partial `delta` packets (often containing only `lastPrice`).
   * Always merge incoming fields with `_priceCache.GetFullTicker(symbol)` so `High24h`, `Low24h`, `Volume24h`, and `Turnover24h` never reset to `0`.
3. **Subscription Batching & Heartbeat:**
   * Bybit rejects `subscribe` frames containing more than 10 `args`. Keep `.Chunk(10)` when subscribing to `tickers.*`, `publicTrade.*`, and `orderbook.50.*`, and send `{"op":"ping"}` every 20 seconds.
4. **Broadcast Throttling & Startup Warm-Up:**
   * Keep `WarmUpTickersFromRestAsync()` on service startup so `PriceCache` is populated for all 25 pairs immediately before first WebSocket ticks arrive.
   * Keep SignalR broadcast throttling (`250 ms` for `TickerUpdate`, `350 ms` for `OrderBookUpdate`) to prevent React DOM thrashing.
