import { create } from 'zustand';
import { TradingPair, Ticker, OrderBook, MarketTrade, Kline } from '../types';
import { endpoints } from '../api/client';
import { signalRService } from '../api/signalr';

interface MarketState {
  pairs: TradingPair[];
  tickers: Record<string, Ticker>;
  selectedSymbol: string;
  orderBook: OrderBook | null;
  marketTrades: MarketTrade[];
  klines: Kline[];
  klineInterval: string;
  favorites: string[];
  isLoadingPairs: boolean;
  lastDirection: 'up' | 'down' | null;

  fetchPairs: () => Promise<void>;
  fetchTickers: () => Promise<void>;
  fetchFavorites: () => Promise<void>;
  setSelectedSymbol: (symbol: string) => Promise<void>;
  setKlineInterval: (interval: string) => Promise<void>;
  fetchKlines: (symbol: string, interval?: string) => Promise<void>;
  fetchOrderBook: (symbol: string) => Promise<void>;
  fetchTrades: (symbol: string) => Promise<void>;
  toggleFavorite: (symbol: string) => Promise<void>;
  updateTickerPrice: (symbol: string, price: number, changePercent: number) => void;
  updateOrderBook: (book: OrderBook) => void;
  addMarketTrade: (trade: MarketTrade) => void;
}

export const useMarketStore = create<MarketState>((set, get) => ({
  pairs: [],
  tickers: {},
  selectedSymbol: 'BTCUSDT',
  orderBook: null,
  marketTrades: [],
  klines: [],
  klineInterval: '1h',
  favorites: JSON.parse(
    localStorage.getItem('fav_pairs') || '["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "TONUSDT"]'
  ),
  isLoadingPairs: false,
  lastDirection: null,

  fetchPairs: async () => {
    set({ isLoadingPairs: true });
    try {
      const { data } = await endpoints.getPairs();
      set({ pairs: data });
    } catch (err) {
      console.error('Failed to load pairs', err);
    } finally {
      set({ isLoadingPairs: false });
    }
  },

  fetchTickers: async () => {
    try {
      const { data } = await endpoints.getTickers();
      const tickerMap: Record<string, Ticker> = { ...get().tickers };
      data.forEach((t) => {
        tickerMap[t.symbol] = t;
      });
      set({ tickers: tickerMap });
    } catch (err) {
      console.error('Failed to load tickers', err);
    }
  },

  fetchFavorites: async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const { data } = await endpoints.getFavorites();
      if (Array.isArray(data) && data.length > 0) {
        localStorage.setItem('fav_pairs', JSON.stringify(data));
        set({ favorites: data });
      }
    } catch {}
  },

  setSelectedSymbol: async (symbol: string) => {
    set({ selectedSymbol: symbol });
    await signalRService.subscribeMarket(symbol);
    get().fetchKlines(symbol, get().klineInterval);
    get().fetchOrderBook(symbol);
    get().fetchTrades(symbol);
  },

  setKlineInterval: async (interval: string) => {
    set({ klineInterval: interval });
    await get().fetchKlines(get().selectedSymbol, interval);
  },

  fetchKlines: async (symbol: string, interval = '1h') => {
    try {
      const { data } = await endpoints.getKlines(symbol, interval, 300);
      set({ klines: data });
    } catch (err) {
      console.error('Failed to load klines', err);
    }
  },

  fetchOrderBook: async (symbol: string) => {
    try {
      const { data } = await endpoints.getOrderBook(symbol);
      set({ orderBook: data });
    } catch (err) {
      console.error('Failed to load orderbook', err);
    }
  },

  fetchTrades: async (symbol: string) => {
    try {
      const { data } = await endpoints.getTrades(symbol, 50);
      set({ marketTrades: data });
    } catch (err) {
      console.error('Failed to load trades', err);
    }
  },

  toggleFavorite: async (symbol: string) => {
    const current = get().favorites;
    const next = current.includes(symbol)
      ? current.filter((s) => s !== symbol)
      : [...current, symbol];
    localStorage.setItem('fav_pairs', JSON.stringify(next));
    set({ favorites: next });

    if (localStorage.getItem('token')) {
      try {
        const { data } = await endpoints.toggleFavorite(symbol);
        if (Array.isArray(data)) {
          localStorage.setItem('fav_pairs', JSON.stringify(data));
          set({ favorites: data });
        }
      } catch {}
    }
  },

  updateTickerPrice: (symbol: string, price: number, changePercent: number) => {
    const current = get().tickers[symbol];
    const dir =
      symbol === get().selectedSymbol && current
        ? price > current.lastPrice
          ? 'up'
          : price < current.lastPrice
          ? 'down'
          : get().lastDirection
        : get().lastDirection;

    if (current) {
      set({
        lastDirection: dir,
        tickers: {
          ...get().tickers,
          [symbol]: {
            ...current,
            lastPrice: price,
            priceChangePercent: changePercent,
            high24h: Math.max(current.high24h || price, price),
            low24h: current.low24h > 0 ? Math.min(current.low24h, price) : price,
          },
        },
      });
    }
  },

  updateOrderBook: (book: OrderBook) => {
    if (book.symbol === get().selectedSymbol) {
      set({ orderBook: book });
    }
  },

  addMarketTrade: (trade: MarketTrade) => {
    if (trade.symbol && trade.symbol !== get().selectedSymbol) return;
    set((state) => ({
      marketTrades: [trade, ...state.marketTrades.slice(0, 49)],
    }));
  },
}));
