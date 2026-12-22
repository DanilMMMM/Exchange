import React, { useState, useRef, useEffect } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import { formatPrice } from '../../utils/formatters';
import { AuthModal } from './AuthModal';
import { QuickTransferModal } from './QuickTransferModal';
import { endpoints } from '../../api/client';
import {
  TrendingUp,
  Wallet as WalletIcon,
  PieChart,
  BarChart3,
  Layers,
  PlusCircle,
  LogOut,
  User as UserIcon,
  ShieldCheck,
  ChevronDown,
  ArrowRightLeft,
  Copy,
  Check,
  Sun,
  Moon,
} from 'lucide-react';

interface NavbarProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentPage, onNavigate }) => {
  const { user, profile, isAuthenticated, logout, openAuthModal } = useAuthStore();
  const {
    wallets,
    fetchWallets,
    showToast,
    setQuickTransferOpen,
    resetUserData,
  } = useTradeStore();

  const [isToppingUp, setIsToppingUp] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('apextrade_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const isLight = theme === 'light';
    document.documentElement.classList.toggle('light', isLight);
    localStorage.setItem('apextrade_theme', theme);
    window.dispatchEvent(new CustomEvent('apextrade-theme', { detail: theme }));
  }, [theme]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const totalBalanceUsdt = wallets.reduce((acc, w) => acc + (w.usdtValue || 0), 0);

  const handleTopup = async () => {
    if (!isAuthenticated) {
      openAuthModal('register');
      return;
    }
    setIsToppingUp(true);
    try {
      await endpoints.addDemoBalance();
      await fetchWallets();
      showToast('Демо-счёт пополнен на +10 000 USDT!', 'success');
    } catch {
      showToast('Не удалось пополнить демо-баланс', 'error');
    } finally {
      setIsToppingUp(false);
    }
  };

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    resetUserData();
    showToast('Вы вышли из аккаунта', 'info');
    if (currentPage === 'profile') onNavigate('spot');
  };

  const handleCopyUid = (e: React.MouseEvent) => {
    e.stopPropagation();
    const uid = profile?.uid || user?.uid || '';
    if (!uid) return;
    navigator.clipboard.writeText(uid);
    setCopiedUid(true);
    setTimeout(() => setCopiedUid(false), 1800);
  };

  const navItems = [
    { id: 'spot', label: 'Спот', icon: <TrendingUp className="w-3.5 h-3.5" /> },
    { id: 'futures', label: 'Фьючерсы', badge: '50x', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'markets', label: 'Рынки', icon: <BarChart3 className="w-3.5 h-3.5" /> },
    { id: 'wallet', label: 'Кошелёк', icon: <WalletIcon className="w-3.5 h-3.5" /> },
    { id: 'analytics', label: 'Аналитика', icon: <PieChart className="w-3.5 h-3.5" /> },
  ];

  const uidDisplay = profile?.uid || user?.uid || '—';
  const vipDisplay = profile?.vipTier || 'VIP 0';

  return (
    <>
      <header className="h-12 bg-bg-card border-b border-border flex items-center justify-between px-3 lg:px-4 select-none z-40 text-xs shrink-0">
        {/* Left: Brand & Primary Exchange Navigation */}
        <div className="flex items-center space-x-5 h-full">
          <div
            onClick={() => onNavigate('spot')}
            className="flex items-center space-x-2 cursor-pointer group shrink-0"
          >
            <div className="w-6 h-6 rounded bg-accent-gold flex items-center justify-center shadow-sm">
              <span className="font-black text-bg-primary text-xs tracking-tighter">A</span>
            </div>
            <span className="font-extrabold text-sm tracking-tight text-text-primary">
              APEX<span className="text-accent-gold">TRADE</span>
            </span>
            <span className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-bg-panel text-text-secondary border border-border uppercase tracking-wider">
              DEMO PRO
            </span>
          </div>

          <nav className="flex items-center space-x-0.5 h-full">
            {navItems.map((item) => {
              const active = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`relative h-full flex items-center space-x-1.5 px-3 font-semibold transition-colors ${
                    active
                      ? 'text-accent-gold'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-accent-gold/15 text-accent-gold">
                      {item.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-accent-gold rounded-t" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Feed Status, Equity & Profile Dropdown */}
        <div className="flex items-center space-x-2.5">
          {/* Live Bybit Feed Indicator */}
          <div className="hidden xl:flex items-center space-x-1.5 text-[10px] text-text-secondary bg-bg-secondary px-2.5 py-1 rounded border border-border">
            <span className="w-1.5 h-1.5 rounded-full bg-trade-buy animate-pulse" />
            <span>Bybit v5 Live</span>
          </div>

          <button
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="p-1.5 rounded-lg bg-bg-secondary hover:bg-bg-hover border border-border text-text-secondary hover:text-accent-gold transition-colors"
            title={theme === 'light' ? 'Переключить на тёмную тему' : 'Переключить на светлую тему'}
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>

          {isAuthenticated ? (
            <>
              {/* Assets Pill + Quick Transfer + Topup */}
              <div className="hidden md:flex items-center bg-bg-secondary border border-border rounded-lg px-2.5 py-1 space-x-2.5">
                <div
                  onClick={() => onNavigate('wallet')}
                  className="cursor-pointer tabular-nums text-right"
                >
                  <span className="text-[10px] text-text-muted mr-1.5">Капитал:</span>
                  <span className="text-xs font-bold text-text-primary font-mono">
                    ${formatPrice(totalBalanceUsdt)}
                  </span>
                </div>

                <span className="w-px h-3.5 bg-border" />

                <button
                  onClick={() => setQuickTransferOpen(true)}
                  className="flex items-center space-x-1 text-[11px] font-semibold text-text-secondary hover:text-accent-gold transition-colors"
                  title="Мгновенный перевод Спот ⇄ Фьючерсы"
                >
                  <ArrowRightLeft className="w-3 h-3" />
                  <span>Перевод</span>
                </button>
              </div>

              <button
                onClick={handleTopup}
                disabled={isToppingUp}
                className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-accent-gold/12 hover:bg-accent-gold/20 border border-accent-gold/30 text-accent-gold text-[11px] font-bold transition-colors"
                title="Начислить +10 000 USDT на Спотовый демо-счёт"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">+10 000 $</span>
              </button>

              {/* Profile Menu */}
              <div className="relative" ref={menuRef}>
                <button
                  onClick={() => setMenuOpen(!menuOpen)}
                  className={`flex items-center space-x-2 pl-1.5 pr-2.5 py-1 rounded-lg border transition-colors ${
                    menuOpen || currentPage === 'profile'
                      ? 'bg-bg-panel border-accent-gold/50 text-text-primary'
                      : 'bg-bg-panel hover:bg-bg-hover border-border text-text-primary'
                  }`}
                >
                  <div className="w-6 h-6 rounded-full bg-accent-gold/20 border border-accent-gold/40 text-accent-gold flex items-center justify-center font-bold text-[11px] uppercase">
                    {(user?.username || 'U').slice(0, 1)}
                  </div>
                  <div className="hidden sm:flex flex-col items-start leading-tight">
                    <span className="font-semibold text-[11px] text-text-primary max-w-[100px] truncate">
                      {user?.username}
                    </span>
                    <span className="text-[9px] text-accent-gold font-bold">{vipDisplay}</span>
                  </div>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-text-muted transition-transform ${
                      menuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 mt-1.5 w-64 bg-bg-card border border-border rounded-xl shadow-2xl overflow-hidden z-50">
                    {/* Profile Summary Header */}
                    <div className="p-3.5 bg-bg-secondary border-b border-border">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-sm text-text-primary truncate">
                          {user?.username}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-accent-gold/15 text-accent-gold border border-accent-gold/30">
                          {vipDisplay}
                        </span>
                      </div>
                      <div className="text-[11px] text-text-secondary truncate mb-2">
                        {user?.email}
                      </div>
                      <div className="flex items-center justify-between bg-bg-panel px-2 py-1 rounded border border-border text-[10px]">
                        <span className="text-text-muted">
                          UID: <strong className="text-text-primary font-mono">{uidDisplay}</strong>
                        </span>
                        <button
                          onClick={handleCopyUid}
                          className="text-text-muted hover:text-accent-gold"
                          title="Скопировать UID"
                        >
                          {copiedUid ? (
                            <Check className="w-3 h-3 text-trade-buy" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Menu Links */}
                    <div className="p-1.5 space-y-0.5">
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigate('profile');
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-bg-hover text-xs text-text-primary transition-colors"
                      >
                        <span className="flex items-center space-x-2">
                          <UserIcon className="w-3.5 h-3.5 text-accent-gold" />
                          <span>Профиль и безопасность</span>
                        </span>
                        {profile?.twoFaEnabled ? (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-trade-buy/15 text-trade-buy font-bold">
                            2FA ON
                          </span>
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5 text-text-muted" />
                        )}
                      </button>

                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigate('wallet');
                        }}
                        className="w-full flex items-center space-x-2 px-3 py-2 rounded-lg hover:bg-bg-hover text-xs text-text-primary transition-colors"
                      >
                        <WalletIcon className="w-3.5 h-3.5 text-text-secondary" />
                        <span>Кошельки и депозит</span>
                      </button>

                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          setQuickTransferOpen(true);
                        }}
                        className="w-full flex items-center space-x-2 px-3 py-2 rounded-lg hover:bg-bg-hover text-xs text-text-primary transition-colors"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5 text-text-secondary" />
                        <span>Перевод Спот ⇄ Фьючерсы</span>
                      </button>

                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigate('analytics');
                        }}
                        className="w-full flex items-center space-x-2 px-3 py-2 rounded-lg hover:bg-bg-hover text-xs text-text-primary transition-colors"
                      >
                        <PieChart className="w-3.5 h-3.5 text-text-secondary" />
                        <span>Аналитика и PnL отчёт</span>
                      </button>
                    </div>

                    <div className="p-1.5 border-t border-border">
                      <button
                        onClick={handleLogout}
                        className="w-full flex items-center space-x-2 px-3 py-2 rounded-lg hover:bg-trade-sell/12 text-xs text-trade-sell font-semibold transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Выйти из аккаунта</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center space-x-2">
              <button
                onClick={() => openAuthModal('login')}
                className="px-3 py-1.5 rounded-lg bg-bg-panel hover:bg-bg-hover text-text-primary font-semibold text-xs border border-border transition-colors"
              >
                Войти
              </button>
              <button
                onClick={() => openAuthModal('register')}
                className="px-3.5 py-1.5 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold text-xs transition-colors"
              >
                Регистрация
              </button>
            </div>
          )}
        </div>
      </header>

      <AuthModal />
      <QuickTransferModal />
    </>
  );
};
