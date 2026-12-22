# Blockchain Deposit Address Network Reference

`AuthService.GenerateAddressesForSymbol(string symbol)` generates unique off-chain/deposit addresses stored in `crypto_addresses` (`UNIQUE (address)` and `UNIQUE (user_id, asset_id, network)`).

| Blockchain / Standard | Network Label | Prefix & Format | Total Length | Generator Helper in `AuthService.cs` |
| :--- | :--- | :--- | :--- | :--- |
| Ethereum / EVM (`ERC20`, `BEP20`, `Arbitrum`, `Optimism`) | `ERC20` / `BEP20` | `0x` + 40 lowercase hex chars | 42 chars | `NewEvm()` (`RandomNumberGenerator.GetBytes(20)`) |
| TRON (`TRC20`) | `TRC20` | `T` + 33 Base58 chars | 34 chars | `NewTrc()` |
| Bitcoin (`Bech32`) | `BTC` | `bc1q` + 38 lowercase chars | 42 chars | `NewBtc()` |
| Solana (`SPL`) | `SOL` | 44 Base58 chars | 44 chars | `NewSol()` |
| TON (`Jetton` / Native) | `TON` | `UQ` + 46 URL-safe Base64 chars | 48 chars | `NewTon()` |
| Move Chains (`Sui`, `Aptos`) | `SUI` / `Aptos` | `0x` + 64 lowercase hex chars | 66 chars | `"0x" + Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant()` |
| Cosmos SDK (`ATOM`, `TIA`, `INJ`, `SEI`) | `Cosmos` | `<hrp>1` + 38 lowercase chars | 43–45 chars | `"cosmos1" + GenerateBase58Chars(38).ToLowerInvariant()` |

## Critical Rule
Never return a static/hardcoded string from `GenerateAddressesForSymbol`. Every call MUST draw fresh entropy from `RandomNumberGenerator` so two users (or two tokens on the same user) never collide on the `crypto_addresses_address_key` unique constraint.
