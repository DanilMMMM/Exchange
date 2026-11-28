import { create } from 'zustand';
import { User, UserProfile } from '../types';
import { endpoints } from '../api/client';
import { signalRService } from '../api/signalr';

interface AuthState {
  user: User | null;
  profile: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  authModalOpen: boolean;
  authModalMode: 'login' | 'register';

  openAuthModal: (mode?: 'login' | 'register') => void;
  closeAuthModal: () => void;
  login: (email: string, password: string, twoFaCode?: string) => Promise<{ requiresTwoFa: boolean }>;
  register: (email: string, username: string, password: string) => Promise<void>;
  fetchProfile: () => Promise<void>;
  updateUserInfo: (username: string, email: string) => Promise<void>;
  logout: () => void;
  initAuth: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  profile: null,
  token: localStorage.getItem('token'),
  isAuthenticated: !!localStorage.getItem('token'),
  authModalOpen: false,
  authModalMode: 'login',

  openAuthModal: (mode = 'login') => set({ authModalOpen: true, authModalMode: mode }),
  closeAuthModal: () => set({ authModalOpen: false }),

  initAuth: () => {
    const token = localStorage.getItem('token');
    const userJson = localStorage.getItem('user');
    if (token && userJson) {
      try {
        const user = JSON.parse(userJson);
        set({ user, token, isAuthenticated: true });
        signalRService.connect().then(() => {
          signalRService.subscribeUser(user.id);
        });
        get().fetchProfile();
      } catch {
        localStorage.removeItem('token');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
        set({ user: null, profile: null, token: null, isAuthenticated: false });
      }
    }
  },

  login: async (email, password, twoFaCode) => {
    const { data } = await endpoints.login({ email, password, twoFaCode });
    if (data.requiresTwoFa) {
      return { requiresTwoFa: true };
    }
    localStorage.setItem('token', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    localStorage.setItem('user', JSON.stringify(data.user));
    set({ user: data.user, token: data.accessToken, isAuthenticated: true });
    await signalRService.connect();
    await signalRService.subscribeUser(data.user.id);
    get().fetchProfile();
    return { requiresTwoFa: false };
  },

  register: async (email, username, password) => {
    const { data } = await endpoints.register({ email, username, password });
    localStorage.setItem('token', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    localStorage.setItem('user', JSON.stringify(data.user));
    set({ user: data.user, token: data.accessToken, isAuthenticated: true });
    await signalRService.connect();
    await signalRService.subscribeUser(data.user.id);
    get().fetchProfile();
  },

  fetchProfile: async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const { data } = await endpoints.getMe();
      localStorage.setItem('user', JSON.stringify(data));
      set({ profile: data, user: data });
    } catch {}
  },

  updateUserInfo: async (username, email) => {
    const { data } = await endpoints.updateProfile({ username, email });
    localStorage.setItem('user', JSON.stringify(data));
    set({ user: data });
    await get().fetchProfile();
  },

  logout: () => {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      endpoints.revokeToken({ refreshToken }).catch(() => {});
    }
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    set({ user: null, profile: null, token: null, isAuthenticated: false });
  },
}));
