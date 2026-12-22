---
name: mcp-ai-trading
description: >-
  Guides AI-Native portfolio management, market analysis, and risk-controlled
  Spot and Futures order execution on ApexTrade using the apextrade-exchange MCP
  server and personal X-Mcp-Key authentication. Use this skill when the user
  asks to connect an MCP key, check their live exchange account, or place/close
  trades via MCP.
---

# ApexTrade MCP AI-Trading & Key Management Skill (`mcp-ai-trading`)

Use this workflow whenever interacting with a trader's live **ApexTrade** account through the Model Context Protocol (`apextrade-exchange` MCP server) or verifying the MCP integration.

## Step 1: Authenticate With a Personal MCP Key (`apx_mcp_...`)

1. Traders generate personal MCP keys in the web terminal under **Профиль и безопасность → MCP-ключи для ИИ-агентов → Выпустить MCP-ключ**.
2. Plaintext keys start with `apx_mcp_` (only the `SHA-256` hash is stored in PostgreSQL table `mcp_api_keys`).
3. If the user provides a new `apx_mcp_...` key in chat, call the MCP tool `set_mcp_key` immediately (or configure `APEXTRADE_MCP_KEY` in `mcp_config.json`).
4. Note permissions:
   * **`Read-Only` keys** allow `get_account_overview`, `get_market_quote`, `get_open_positions_and_orders`, and `get_portfolio_analytics`, while `Exchange.API` rejects any mutating order/transfer request with `403 Forbidden`.
   * **`Read + Trade` keys** allow full Spot & Isolated Futures execution.

## Step 2: Mandatory Pre-Trade Risk Protocol

Before calling `place_spot_order` or `open_futures_position`:

1. Call `get_market_quote` for the target symbol to inspect live `lastPrice`, `24h Change %`, and `spread`.
2. Call `get_account_overview` to verify sufficient `availableBalance` on the `Spot` or `Futures` wallet (if `Futures` balance is `0 USDT`, offer or execute `transfer_between_wallets` from `Spot` → `Futures` first).
3. For leveraged futures (`open_futures_position`):
   * Ensure `TakeProfit` and `StopLoss` satisfy liquidation bounds (`LiqPrice < StopLoss < Entry < TakeProfit` for `Long`; `TakeProfit < Entry < StopLoss < LiqPrice` for `Short`).
   * Prefer sizing via `marginUsdt` when the user specifies their collateral in dollars.

## Step 3: Automated MCP Protocol & Key Lifecycle Self-Test

To verify the MCP server (`stdio` JSON-RPC handshake, tool discovery, live key issuance, trade execution, Read-Only `403` guard, and `401` key revocation) from the terminal, run:

* Script: [verify_mcp_end_to_end.mjs](./scripts/verify_mcp_end_to_end.mjs)
* Command:
  ```powershell
  node .\.agents\skills\mcp-ai-trading\scripts\verify_mcp_end_to_end.mjs
  ```
