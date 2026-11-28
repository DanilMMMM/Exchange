import { create } from 'zustand';
import { Order, FuturesPosition, Trade, Wallet } from '../types';
import { endpoints } from '../api/client';

export interface ToastItem {
  id: string;
  text: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

interface TradeState {
  wallets: Wallet[];
  openOrders: Order[];
  orderHistory: Order[];
  tradeHistory: Trade[];
  positions: FuturesPosition[];
  positionHistory: FuturesPosition[];
  toasts: ToastItem[];
  quickTransferOpen: boolean;

  setQuickTransferOpen: (open: boolean) => void;
  fetchAllUserTradingData: () => Promise<void>;
  fetchWallets: () => Promise<void>;
  fetchOpenOrders: () => Promise<void>;
  fetchOrderHistory: () => Promise<void>;
  fetchTradeHistory: () => Promise<void>;
  fetchPositions: () => Promise<void>;
  fetchPositionHistory: () => Promise<void>;
  cancelOrder: (orderId: string) => Promise<void>;
  closePosition: (positionId: string, quantity?: number) => Promise<void>;
  editTpSl: (positionId: string, tp?: number, sl?: number) => Promise<void>;
  showToast: (text: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  removeToast: (id: string) => void;
  resetUserData: () => void;
}

export const useTradeStore = create<TradeState>((set, get) => ({
  wallets: [],
  openOrders: [],
  orderHistory: [],
  tradeHistory: [],
  positions: [],
  positionHistory: [],
  toasts: [],
  quickTransferOpen: false,

  setQuickTransferOpen: (open) => set({ quickTransferOpen: open }),

  fetchAllUserTradingData: async () => {
    if (!localStorage.getItem('token')) return;
    await Promise.all([
      get().fetchWallets(),
      get().fetchOpenOrders(),
      get().fetchOrderHistory(),
      get().fetchTradeHistory(),
      get().fetchPositions(),
      get().fetchPositionHistory(),
    ]);
  },

  fetchWallets: async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const { data } = await endpoints.getWallets();
      set({ wallets: data });
    } catch {}
  },

  fetchOpenOrders: async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const { data } = await endpoints.getOpenOrders();
      set({ openOrders: data });
    } catch {}
  },

  fetchOrderHistory: async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const { data } = await endpoints.getOrderHistory();
      set({ orderHistory: data });
    } catch {}
  },

  fetchTradeHistory: async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const { data } = await endpoints.getTradeHistory();
      set({ tradeHistory: data });
    } catch {}
  },

  fetchPositions: async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const { data } = await endpoints.getOpenPositions();
      set({ positions: data });
    } catch {}
  },

  fetchPositionHistory: async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const { data } = await endpoints.getPositionHistory();
      set({ positionHistory: data });
    } catch {}
  },

  cancelOrder: async (orderId: string) => {
    try {
      await endpoints.cancelOrder(orderId);
      get().showToast('Лимитный ордер отменён, средства разблокированы', 'info');
      await Promise.all([
        get().fetchOpenOrders(),
        get().fetchOrderHistory(),
        get().fetchWallets(),
      ]);
    } catch (err: any) {
      get().showToast(err.response?.data?.error || 'Не удалось отменить ордер', 'error');
    }
  },

  closePosition: async (positionId: string, quantity?: number) => {
    try {
      await endpoints.closePosition({ positionId, quantity });
      get().showToast(
        quantity ? 'Часть позиции успешно закрыта' : 'Позиция закрыта по рыночной цене',
        'success'
      );
      await Promise.all([
        get().fetchPositions(),
        get().fetchPositionHistory(),
        get().fetchTradeHistory(),
        get().fetchOrderHistory(),
        get().fetchWallets(),
      ]);
    } catch (err: any) {
      get().showToast(err.response?.data?.error || 'Ошибка закрытия позиции', 'error');
    }
  },

  editTpSl: async (positionId: string, tp?: number, sl?: number) => {
    try {
      await endpoints.editTpSl({ positionId, takeProfit: tp, stopLoss: sl });
      get().showToast('Уровни Take Profit / Stop Loss обновлены', 'success');
      await get().fetchPositions();
    } catch (err: any) {
      get().showToast(err.response?.data?.error || 'Некорректные значения TP / SL', 'error');
    }
  },

  showToast: (text: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, text, type }],
    }));
    setTimeout(() => {
      get().removeToast(id);
    }, 4500);
  },

  removeToast: (id: string) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),

  resetUserData: () =>
    set({
      wallets: [],
      openOrders: [],
      orderHistory: [],
      tradeHistory: [],
      positions: [],
      positionHistory: [],
    }),
}));
