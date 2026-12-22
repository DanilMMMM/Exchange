---
name: coin-listing
description: >-
  Guides end-to-end listing of a new cryptocurrency asset and its USDT trading
  pair on the ApexTrade exchange. Use this skill whenever the user asks to add,
  list, or verify a new coin, token, or trading pair across Bybit v5 feeds,
  PostgreSQL seed tables, deposit address generators, and frontend coin badges.
---

# Coin & Trading Pair Listing Skill (`coin-listing`)

Follow this deterministic 5-step procedure to list a new cryptocurrency `<SYMBOL>` and its `<SYMBOL>USDT` pair without breaking quote feeds, wallet address uniqueness, or UI rendering.

## Step 1: Verify Live Bybit v5 Instrument & Precision

Before touching database scripts or code, verify that `<SYMBOL>USDT` actively trades on **Bybit v5 Spot** and extract its exact tick size and lot precision by running:

* Script: [inspect_bybit_pair.ps1](./scripts/inspect_bybit_pair.ps1)
* Command:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\.agents\skills\coin-listing\scripts\inspect_bybit_pair.ps1 -Symbol <SYMBOL> -Name "<Full Coin Name>"
  ```
* If Bybit returns `status != Trading`, abort and inform the user that real-time quotes are unavailable for that ticker.

## Step 2: Register Asset & Pair in PostgreSQL

1. Append the idempotent `INSERT INTO assets` and `INSERT INTO trading_pairs` statements output by Step 1 into `database/init_db.sql` (Sections 12 and 13).
2. Always keep `ON CONFLICT (symbol) DO NOTHING;` so re-running `init_db.sql` remains safe.
3. If the local `crypto_exchange_db` database is running, execute the generated SQL against PostgreSQL so the new pair becomes immediately tradeable without dropping existing user accounts.

## Step 3: Map Deposit Blockchain Network Format

Check `backend/Exchange.Infrastructure/Services/AuthService.cs` (`GenerateAddressesForSymbol`) against [network_formats.md](./references/network_formats.md):

* If the coin uses a native non-EVM chain (e.g., `Solana`, `Cosmos`, `Sui`, `Aptos`, `TON`, `TRC20`, `UTXO`), add an explicit switch arm in `GenerateAddressesForSymbol` so newly registered users receive a realistic, globally unique deposit address.
* Standard `ERC20` tokens automatically fall through to the default `("ERC20", NewEvm())` arm, which generates 20 cryptographically random bytes (`0x...`) satisfying the `UNIQUE` index on `crypto_addresses.address`.

## Step 4: Add Frontend Visual Badge

Open `frontend/src/components/common/CoinBadge.tsx` and add an entry to `COIN_META` with distinct dark-theme background/accent hex colors and a 1–2 character glyph:

```ts
INJ: { bg: '#172A3A', text: '#38BDF8', glyph: 'I' },
```

## Step 5: Verification Checklist

1. Run `dotnet test backend/CryptoExchange.sln` — ensure `GenerateAddressesForSymbol_ProducesGloballyUniqueAddressesAcrossAllAssets` passes.
2. Run `npm.cmd run build` inside `frontend/` — ensure zero TypeScript errors.
3. Restart `Exchange.API` (or let `BybitWebSocketService` re-read `TradingPairs`) and confirm `GET http://localhost:5000/api/market/tickers/<SYMBOL>USDT` returns a live `lastPrice > 0`.
