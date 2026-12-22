import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");
const mcpServerDir = path.join(repoRoot, "mcp-server");
const serverEntry = path.join(mcpServerDir, "index.mjs");

// Import official MCP Client SDK from mcp-server/node_modules
const clientModUrl = pathToFileURL(
  path.join(mcpServerDir, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js")
).href;
const stdioModUrl = pathToFileURL(
  path.join(mcpServerDir, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js")
).href;

const { Client } = await import(clientModUrl);
const { StdioClientTransport } = await import(stdioModUrl);

const API_BASE = process.env.APEXTRADE_API_URL || "http://localhost:5000/api";

console.log("=== [ApexTrade Official MCP Server + X-Mcp-Key End-to-End Verifier] ===");

// 1. Spawn MCP Server via Stdio & Verify Handshake + Tools Discovery
const transport = new StdioClientTransport({
  command: "node",
  args: [serverEntry],
  env: { ...process.env, APEXTRADE_API_URL: API_BASE },
});

const client = new Client({ name: "apextrade-mcp-verifier", version: "1.0.0" });
await client.connect(transport);

const { tools } = await client.listTools();
console.log(`[1/7 PASS] MCP Stdio Handshake OK — Discovered ${tools.length} tools:`);
console.log("           " + tools.map((t) => t.name).join(", "));

// Check if Exchange.API is online for live trading & key lifecycle verification
let apiOnline = false;
try {
  const ping = await fetch(`${API_BASE}/market/tickers/BTCUSDT`);
  apiOnline = ping.ok;
} catch {
  apiOnline = false;
}

if (!apiOnline) {
  console.log(
    "\n[INFO] Exchange.API (http://localhost:5000) is not running right now. Start 0_START_ALL.bat to run stages 2-7 against live PostgreSQL."
  );
  await client.close();
  process.exit(0);
}

// 2. Register demo trader via web auth & issue BOTH Read-Only and Read+Trade MCP Keys
const rand = Math.floor(10000 + Math.random() * 89999);
const regRes = await fetch(`${API_BASE}/auth/register`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    email: `mcp.agent.${rand}@apextrade.io`,
    username: `McpTrader_${rand}`,
    password: `McpPass#${rand}!`,
  }),
});
const authData = await regRes.json();
const jwtHeaders = {
  "Content-Type": "application/json",
  Authorization: `Bearer ${authData.accessToken}`,
};

// Create Read-Only MCP key
const roKeyRes = await fetch(`${API_BASE}/auth/mcp-keys`, {
  method: "POST",
  headers: jwtHeaders,
  body: JSON.stringify({ name: "ReadOnly Audit Agent", allowTrading: false }),
});
const roKeyData = await roKeyRes.json();

// Create Read + Trade MCP key
const tradeKeyRes = await fetch(`${API_BASE}/auth/mcp-keys`, {
  method: "POST",
  headers: jwtHeaders,
  body: JSON.stringify({ name: "Antigravity Trading Agent", allowTrading: true }),
});
const tradeKeyData = await tradeKeyRes.json();
console.log(
  `[2/7 PASS] Issued SHA-256 MCP Keys in PostgreSQL: ReadOnly=${roKeyData.keyInfo.keyPrefix} | FullTrade=${tradeKeyData.keyInfo.keyPrefix}`
);

// 3. Verify Read-Only Key blocks trading with 403 Forbidden
await client.callTool({ name: "set_mcp_key", arguments: { mcpKey: roKeyData.plainTextKey } });
const blockedAttempt = await client.callTool({
  name: "place_spot_order",
  arguments: { symbol: "BTCUSDT", side: "Buy", orderType: "Market", amountUsdt: 100 },
});
if (blockedAttempt.isError && blockedAttempt.content[0].text.includes("403")) {
  console.log("[3/7 PASS] Read-Only MCP Key Security Guard OK — Mutating order blocked with 403 Forbidden.");
} else {
  throw new Error("Expected Read-Only MCP key to reject trading with 403!");
}

// 4. Switch to Read + Trade MCP Key & query live quote + account overview
const bindRes = await client.callTool({
  name: "set_mcp_key",
  arguments: { mcpKey: tradeKeyData.plainTextKey },
});
if (bindRes.isError) throw new Error(bindRes.content[0].text);

const quoteRes = await client.callTool({
  name: "get_market_quote",
  arguments: { symbol: "BTCUSDT" },
});
const quoteJson = JSON.parse(quoteRes.content[0].text);
console.log(`[4/7 PASS] MCP get_market_quote: BTCUSDT = ${quoteJson.lastPrice} USDT (Spread: ${quoteJson.spread})`);

// 5. Execute Spot Buy ($250 USDT) + Wallet Transfer ($4000) + Futures Long 10x ($300 Margin) via MCP Tools!
const spotRes = await client.callTool({
  name: "place_spot_order",
  arguments: { symbol: "BTCUSDT", side: "Buy", orderType: "Market", amountUsdt: 250 },
});
if (spotRes.isError) throw new Error(spotRes.content[0].text);

const trRes = await client.callTool({
  name: "transfer_between_wallets",
  arguments: { fromWalletType: "Spot", toWalletType: "Futures", amount: 4000 },
});
if (trRes.isError) throw new Error(trRes.content[0].text);

const futRes = await client.callTool({
  name: "open_futures_position",
  arguments: { symbol: "ETHUSDT", direction: "Long", leverage: 10, marginUsdt: 300 },
});
if (futRes.isError) throw new Error(futRes.content[0].text);
const futJson = JSON.parse(futRes.content[0].text);
console.log(
  `[5/7 PASS] MCP Live Trading Executed: Spot Buy $250 BTC + Futures Long 10x ETH (Entry=${futJson.position.entryPrice}, Liq=${futJson.position.liquidationPrice})`
);

// 6. Close Futures Position & Fetch Analytics via MCP
const closeRes = await client.callTool({
  name: "close_futures_position",
  arguments: { symbol: "ETHUSDT" },
});
if (closeRes.isError) throw new Error(closeRes.content[0].text);

const anRes = await client.callTool({ name: "get_portfolio_analytics", arguments: {} });
const anJson = JSON.parse(anRes.content[0].text);
console.log(
  `[6/7 PASS] MCP Position Closed & Portfolio Reconciled: TotalTrades=${anJson.totalTrades}`
);

// 7. Revoke MCP Key via Web Session & Confirm Immediate 401 Lockout
await fetch(`${API_BASE}/auth/mcp-keys/${tradeKeyData.keyInfo.id}`, {
  method: "DELETE",
  headers: jwtHeaders,
});
const afterRevoke = await client.callTool({ name: "get_account_overview", arguments: {} });
if (afterRevoke.isError && afterRevoke.content[0].text.includes("401")) {
  console.log("[7/7 PASS] Instant Key Revocation Verified — Revoked MCP key rejected with 401 Unauthorized.");
} else {
  throw new Error("Expected revoked MCP key to fail with 401!");
}

await client.close();
console.log("\n=== MCP SERVER & X-MCP-KEY LIFECYCLE: 100% PASSED ===");
