import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KEY_CACHE_FILE = path.join(__dirname, ".mcp-key");
const API_BASE = (process.env.APEXTRADE_API_URL || "http://localhost:5000/api").replace(/\/+$/, "");

function resolveMcpKey(explicitKey) {
  if (explicitKey && explicitKey.trim().startsWith("apx_mcp_")) {
    return explicitKey.trim();
  }
  if (process.env.APEXTRADE_MCP_KEY && process.env.APEXTRADE_MCP_KEY.trim().startsWith("apx_mcp_")) {
    return process.env.APEXTRADE_MCP_KEY.trim();
  }
  if (fs.existsSync(KEY_CACHE_FILE)) {
    const saved = fs.readFileSync(KEY_CACHE_FILE, "utf8").trim();
    if (saved.startsWith("apx_mcp_")) return saved;
  }
  return null;
}

async function callExchangeApi(endpoint, { method = "GET", body, requireKey = true, explicitKey } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (requireKey) {
    const key = resolveMcpKey(explicitKey);
    if (!key) {
      throw new Error(
        "MCP-ключ не настроен! Выпустите ключ в веб-интерфейсе биржи (Профиль -> Выпустить MCP-ключ) и передайте его через инструмент set_mcp_key или переменную окружения APEXTRADE_MCP_KEY."
      );
    }
    headers["X-Mcp-Key"] = key;
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new Error(
      `Сервер биржи Exchange.API недоступен по адресу ${API_BASE}. Запустите 0_START_ALL.bat (или 1_run_backend.bat). Детали: ${err.message}`
    );
  }

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    const errMsg = json?.error || json?.detail || `HTTP ${res.status}`;
    throw new Error(`Ошибка биржи (${res.status}): ${errMsg}`);
  }
  return json;
}

function okText(obj) {
  return {
    content: [
      {
        type: "text",
        text: typeof obj === "string" ? obj : JSON.stringify(obj, null, 2),
      },
    ],
  };
}

function errText(err) {
  return {
    isError: true,
    content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
  };
}

const server = new McpServer({
  name: "apextrade-exchange",
  version: "1.0.0",
});

// 1. Set & Verify Personal MCP Key
server.tool(
  "set_mcp_key",
  "Привязать и сохранить персональный MCP-ключ трейдера (apx_mcp_...), выпущенный в разделе Профиль на бирже ApexTrade, и проверить подключение к аккаунту.",
  {
    mcpKey: z.string().describe("Персональный ключ формата apx_mcp_... из личного кабинета биржи"),
  },
  async ({ mcpKey }) => {
    try {
      const clean = mcpKey.trim();
      if (!clean.startsWith("apx_mcp_")) {
        throw new Error("Неверный формат ключа. Ключ должен начинаться с 'apx_mcp_'.");
      }
      const profile = await callExchangeApi("/auth/me", { explicitKey: clean });
      fs.writeFileSync(KEY_CACHE_FILE, clean, "utf8");
      return okText({
        status: "MCP-ключ успешно привязан и сохранён локально",
        account: {
          uid: profile.uid,
          username: profile.username,
          email: profile.email,
          vipTier: profile.vipTier,
        },
      });
    } catch (e) {
      return errText(e);
    }
  }
);

// 2. Get Account Profile & Wallets
server.tool(
  "get_account_overview",
  "Получить профиль авторизованного по MCP-ключу трейдера и актуальные балансы всех его Спотовых и Фьючерсных кошельков.",
  {},
  async () => {
    try {
      const [profile, wallets] = await Promise.all([
        callExchangeApi("/auth/me"),
        callExchangeApi("/wallet"),
      ]);
      const nonZeroWallets = wallets.filter((w) => Number(w.totalBalance) > 0 || w.assetSymbol === "USDT");
      return okText({
        trader: {
          uid: profile.uid,
          username: profile.username,
          vipTier: profile.vipTier,
          securityScore: profile.securityScore,
          totalTrades: profile.totalTrades,
        },
        wallets: nonZeroWallets,
      });
    } catch (e) {
      return errText(e);
    }
  }
);

// 3. Get Live Market Quote & OrderBook Spread
server.tool(
  "get_market_quote",
  "Получить живую рыночную котировку с Bybit v5 / PriceCache (цена, изменение за 24ч, максимум/минимум, объём) и спред стакана по торговой паре (например BTCUSDT, ETHUSDT, SOLUSDT).",
  {
    symbol: z.string().default("BTCUSDT").describe("Символ торговой пары, например BTCUSDT или ETHUSDT"),
  },
  async ({ symbol }) => {
    try {
      const sym = symbol.toUpperCase().endsWith("USDT")
        ? symbol.toUpperCase()
        : `${symbol.toUpperCase()}USDT`;
      const [ticker, book] = await Promise.all([
        callExchangeApi(`/market/tickers/${sym}`, { requireKey: false }),
        callExchangeApi(`/market/orderbook/${sym}`, { requireKey: false }),
      ]);
      const bestBid = book?.bids?.[0]?.price ?? ticker.bidPrice;
      const bestAsk = book?.asks?.[0]?.price ?? ticker.askPrice;
      return okText({
        symbol: sym,
        lastPrice: ticker.lastPrice,
        priceChangePercent24h: ticker.priceChangePercent,
        high24h: ticker.high24h,
        low24h: ticker.low24h,
        volume24h: ticker.volume24h,
        bestBid,
        bestAsk,
        spread: bestAsk && bestBid ? Number((bestAsk - bestBid).toFixed(6)) : 0,
      });
    } catch (e) {
      return errText(e);
    }
  }
);

// 4. Get Open Futures Positions & Limit Orders
server.tool(
  "get_open_positions_and_orders",
  "Получить все активные фьючерсные позиции (с живым PnL, ROE %, ценой ликвидации, TP/SL) и открытые лимитные ордера трейдера.",
  {},
  async () => {
    try {
      const [positions, openOrders] = await Promise.all([
        callExchangeApi("/futures/positions"),
        callExchangeApi("/orders/open"),
      ]);
      return okText({ openFuturesPositions: positions, openLimitOrders: openOrders });
    } catch (e) {
      return errText(e);
    }
  }
);

// 5. Place Spot Order (supports Coin qty OR Dollar amountUsdt!)
server.tool(
  "place_spot_order",
  "Выставить спотовый ордер (Market или Limit) на покупку (Buy) или продажу (Sell). Можно указать количество в монетах (quantity) ИЛИ сумму сделки в долларах (amountUsdt).",
  {
    symbol: z.string().describe("Торговая пара, например BTCUSDT"),
    side: z.enum(["Buy", "Sell"]).describe("Buy (покупка) или Sell (продажа)"),
    orderType: z.enum(["Market", "Limit"]).default("Market"),
    quantity: z.number().positive().optional().describe("Количество базовой монеты (например 0.01 BTC)"),
    amountUsdt: z.number().positive().optional().describe("Альтернатива quantity: сумма сделки в долларах USDT (например 200)"),
    price: z.number().positive().optional().describe("Лимитная цена в USDT (обязательна для Limit ордера)"),
    takeProfit: z.number().positive().optional(),
    stopLoss: z.number().positive().optional(),
  },
  async ({ symbol, side, orderType, quantity, amountUsdt, price, takeProfit, stopLoss }) => {
    try {
      const sym = symbol.toUpperCase().endsWith("USDT")
        ? symbol.toUpperCase()
        : `${symbol.toUpperCase()}USDT`;

      let finalQty = quantity;
      if (!finalQty && amountUsdt) {
        let refPrice = price;
        if (!refPrice || orderType === "Market") {
          const ticker = await callExchangeApi(`/market/tickers/${sym}`, { requireKey: false });
          refPrice = Number(ticker.lastPrice);
        }
        if (!refPrice || refPrice <= 0) throw new Error(`Не удалось определить курс для ${sym}`);
        finalQty = Number((amountUsdt / refPrice).toFixed(6));
      }
      if (!finalQty || finalQty <= 0) {
        throw new Error("Укажите либо quantity (в монетах), либо amountUsdt (в долларах USDT).");
      }

      const order = await callExchangeApi("/orders", {
        method: "POST",
        body: {
          symbol: sym,
          orderType,
          marketType: "Spot",
          side,
          quantity: finalQty,
          price: orderType === "Limit" ? price : null,
          takeProfit: takeProfit ?? null,
          stopLoss: stopLoss ?? null,
        },
      });
      return okText({ message: "Спотовый ордер успешно размещён через MCP", order });
    } catch (e) {
      return errText(e);
    }
  }
);

// 6. Transfer USDT between Spot & Futures Wallets
server.tool(
  "transfer_between_wallets",
  "Мгновенно перевести USDT между Спотовым (Spot) и Фьючерсным (Futures) кошельками пользователя без комиссии.",
  {
    fromWalletType: z.enum(["Spot", "Futures"]),
    toWalletType: z.enum(["Spot", "Futures"]),
    amount: z.number().positive().describe("Сумма перевода в USDT"),
  },
  async ({ fromWalletType, toWalletType, amount }) => {
    try {
      const transfer = await callExchangeApi("/wallet/transfer/accounts", {
        method: "POST",
        body: { fromWalletType, toWalletType, amount },
      });
      return okText({ message: `Переведено ${amount} USDT (${fromWalletType} -> ${toWalletType})`, transfer });
    } catch (e) {
      return errText(e);
    }
  }
);

// 7. Open Isolated Perpetual Futures Position (supports Coin qty OR Margin in $)
server.tool(
  "open_futures_position",
  "Открыть фьючерсную позицию с изолированной маржой (Long или Short, плечо 1x–50x). Размер можно задать в монетах (quantity) ИЛИ через сумму собственных средств маржи в долларах (marginUsdt).",
  {
    symbol: z.string().describe("Торговая пара, например BTCUSDT или ETHUSDT"),
    direction: z.enum(["Long", "Short"]).describe("Long (на рост) или Short (на падение)"),
    leverage: z.number().int().min(1).max(50).default(10).describe("Кредитное плечо от 1 до 50"),
    orderType: z.enum(["Market", "Limit"]).default("Market"),
    quantity: z.number().positive().optional().describe("Размер позиции в монетах"),
    marginUsdt: z.number().positive().optional().describe("Альтернатива quantity: сумма вашей маржи в долларах USDT (объём позиции = marginUsdt * leverage)"),
    price: z.number().positive().optional().describe("Цена входа для Limit ордера"),
    takeProfit: z.number().positive().optional().describe("Уровень фиксации прибыли Take Profit"),
    stopLoss: z.number().positive().optional().describe("Уровень ограничения убытка Stop Loss"),
  },
  async ({ symbol, direction, leverage, orderType, quantity, marginUsdt, price, takeProfit, stopLoss }) => {
    try {
      const sym = symbol.toUpperCase().endsWith("USDT")
        ? symbol.toUpperCase()
        : `${symbol.toUpperCase()}USDT`;

      let finalQty = quantity;
      if (!finalQty && marginUsdt) {
        let refPrice = price;
        if (!refPrice || orderType === "Market") {
          const ticker = await callExchangeApi(`/market/tickers/${sym}`, { requireKey: false });
          refPrice = Number(ticker.lastPrice);
        }
        if (!refPrice || refPrice <= 0) throw new Error(`Не удалось определить курс для ${sym}`);
        finalQty = Number(((marginUsdt * leverage) / refPrice).toFixed(6));
      }
      if (!finalQty || finalQty <= 0) {
        throw new Error("Укажите либо quantity (в монетах), либо marginUsdt (сумму маржи в долларах).");
      }

      const pos = await callExchangeApi("/futures/positions", {
        method: "POST",
        body: {
          symbol: sym,
          orderType,
          marketType: "Futures",
          side: direction === "Long" ? "Buy" : "Sell",
          direction,
          leverage,
          quantity: finalQty,
          price: orderType === "Limit" ? price : null,
          takeProfit: takeProfit ?? null,
          stopLoss: stopLoss ?? null,
        },
      });
      return okText({ message: `Открыта фьючерсная позиция ${direction} ${leverage}x по ${sym}`, position: pos });
    } catch (e) {
      return errText(e);
    }
  }
);

// 8. Close Futures Position (full or partial)
server.tool(
  "close_futures_position",
  "Закрыть открытую фьючерсную позицию полностью или частично по её ID (positionId) либо по названию пары (symbol).",
  {
    positionId: z.string().optional().describe("UUID открытой позиции"),
    symbol: z.string().optional().describe("Если positionId не указан — закроет активную позицию по этой паре, например BTCUSDT"),
    quantity: z.number().positive().optional().describe("Количество для частичного закрытия (если не указано — закрывается 100% позиции)"),
  },
  async ({ positionId, symbol, quantity }) => {
    try {
      let targetId = positionId;
      if (!targetId && symbol) {
        const sym = symbol.toUpperCase().endsWith("USDT")
          ? symbol.toUpperCase()
          : `${symbol.toUpperCase()}USDT`;
        const openList = await callExchangeApi("/futures/positions");
        const found = openList.find((p) => p.symbol === sym);
        if (!found) throw new Error(`Открытая позиция по паре ${sym} не найдена.`);
        targetId = found.id;
      }
      if (!targetId) throw new Error("Укажите positionId или symbol позиции для закрытия.");

      const res = await callExchangeApi("/futures/positions/close", {
        method: "POST",
        body: { positionId: targetId, quantity: quantity ?? null },
      });
      return okText({ message: "Фьючерсная позиция закрыта через MCP", result: res });
    } catch (e) {
      return errText(e);
    }
  }
);

// 9. Get Portfolio Analytics
server.tool(
  "get_portfolio_analytics",
  "Получить сводную аналитику торгового счёта: общий капитал в USDT, реализованный PnL, Win Rate %, структуру распределения активов и точки кривой доходности.",
  {},
  async () => {
    try {
      const analytics = await callExchangeApi("/analytics/portfolio");
      return okText(analytics);
    } catch (e) {
      return errText(e);
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
