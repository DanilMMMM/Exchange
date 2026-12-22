import axios from 'axios';
import {
  AuthResponse,
  UserProfile,
  User,
  TwoFaSetup,
  TradingPair,
  Ticker,
  Kline,
  OrderBook,
  MarketTrade,
  Order,
  FuturesPosition,
  Trade,
  Wallet,
  CryptoAddress,
  Transfer,
  PortfolioAnalytics,
  McpKeyItem,
  CreatedMcpKey,
} from '../types';

const API_BASE = 'http://localhost:5000/api';

export const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const reqUrl = err.config?.url || '';
    const isAuthEndpoint =
      reqUrl.includes('/auth/login') ||
      reqUrl.includes('/auth/register') ||
      reqUrl.includes('/auth/refresh');

    if (err.response?.status === 401 && !isAuthEndpoint) {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken && !err.config._retry) {
        err.config._retry = true;
        try {
          const { data } = await axios.post<AuthResponse>(`${API_BASE}/auth/refresh`, {
            refreshToken,
          });
          localStorage.setItem('token', data.accessToken);
          localStorage.setItem('refreshToken', data.refreshToken);
          err.config.headers.Authorization = `Bearer ${data.accessToken}`;
          return api(err.config);
        } catch {
          localStorage.removeItem('token');
          localStorage.removeItem('refreshToken');
          localStorage.removeItem('user');
        }
      }
    }
    return Promise.reject(err);
  }
);

export const endpoints = {
  // Auth & Profile
  register: (body: { email: string; username: string; password: string }) =>
    api.post<AuthResponse>('/auth/register', body),
  login: (body: { email: string; password: string; twoFaCode?: string }) =>
    api.post<AuthResponse>('/auth/login', body),
  refreshToken: (body: { refreshToken: string }) =>
    api.post<AuthResponse>('/auth/refresh', body),
  revokeToken: (body: { refreshToken: string }) =>
    api.post('/auth/revoke', body),
  getMe: () => api.get<UserProfile>('/auth/me'),
  updateProfile: (body: { username: string; email: string }) =>
    api.put<User>('/auth/profile', body),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    api.post<{ message: string }>('/auth/change-password', body),
  setupTwoFa: () => api.post<TwoFaSetup>('/auth/2fa/setup'),
  enableTwoFa: (body: { code: string }) =>
    api.post<{ message: string }>('/auth/2fa/enable', body),
  disableTwoFa: (body: { password: string; code?: string }) =>
    api.post<{ message: string }>('/auth/2fa/disable', body),
  getMcpKeys: () => api.get<McpKeyItem[]>('/auth/mcp-keys'),
  createMcpKey: (body: { name: string; allowTrading: boolean }) =>
    api.post<CreatedMcpKey>('/auth/mcp-keys', body),
  revokeMcpKey: (id: string) => api.delete<{ message: string }>(`/auth/mcp-keys/${id}`),

  // Market
  getPairs: () => api.get<TradingPair[]>('/market/pairs'),
  getTickers: () => api.get<Ticker[]>('/market/tickers'),
  getTicker: (symbol: string) => api.get<Ticker>(`/market/tickers/${symbol}`),
  getKlines: (symbol: string, interval = '1h', limit = 300) =>
    api.get<Kline[]>(`/market/klines/${symbol}?interval=${interval}&limit=${limit}`),
  getOrderBook: (symbol: string) => api.get<OrderBook>(`/market/orderbook/${symbol}`),
  getTrades: (symbol: string, limit = 50) =>
    api.get<MarketTrade[]>(`/market/trades/${symbol}?limit=${limit}`),
  getFavorites: () => api.get<string[]>('/market/favorites'),
  toggleFavorite: (symbol: string) => api.post<string[]>(`/market/favorites/${symbol}`),

  // Orders (Spot & Open Limit Orders)
  placeSpotOrder: (body: any) => api.post<Order>('/orders', body),
  cancelOrder: (orderId: string) => api.delete(`/orders/${orderId}`),
  getOpenOrders: () => api.get<Order[]>('/orders/open'),
  getOrderHistory: (page = 1, pageSize = 50) =>
    api.get<Order[]>(`/orders/history?page=${page}&pageSize=${pageSize}`),
  getTradeHistory: (page = 1, pageSize = 50) =>
    api.get<Trade[]>(`/orders/trades?page=${page}&pageSize=${pageSize}`),
  exportTradesCsv: () => api.get('/orders/trades/export', { responseType: 'blob' }),

  // Futures
  openPosition: (body: any) => api.post<FuturesPosition>('/futures/positions', body),
  closePosition: (body: { positionId: string; quantity?: number }) =>
    api.post('/futures/positions/close', body),
  editTpSl: (body: { positionId: string; takeProfit?: number; stopLoss?: number }) =>
    api.patch('/futures/positions/tpsl', body),
  getOpenPositions: () => api.get<FuturesPosition[]>('/futures/positions'),
  getPositionHistory: () => api.get<FuturesPosition[]>('/futures/positions/history'),

  // Wallet
  getWallets: () => api.get<Wallet[]>('/wallet'),
  getAddresses: (assetSymbol: string) =>
    api.get<CryptoAddress[]>(`/wallet/addresses/${assetSymbol}`),
  internalTransfer: (body: {
    toAddress: string;
    assetSymbol: string;
    amount: number;
    note?: string;
  }) => api.post<Transfer>('/wallet/transfer/internal', body),
  betweenAccountsTransfer: (body: {
    fromWalletType: 'Spot' | 'Futures';
    toWalletType: 'Spot' | 'Futures';
    amount: number;
  }) => api.post<Transfer>('/wallet/transfer/accounts', body),
  addDemoBalance: () => api.post<{ newBalance: number }>('/wallet/demo/topup'),
  getTransfers: () => api.get<Transfer[]>('/wallet/transfers'),

  // Analytics
  getPortfolioAnalytics: () => api.get<PortfolioAnalytics>('/analytics/portfolio'),
};
