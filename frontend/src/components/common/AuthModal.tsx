import React, { useState, useEffect, useMemo } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import { useTradeStore } from '../../store/useTradeStore';
import { useMarketStore } from '../../store/useMarketStore';
import {
  X,
  Lock,
  Mail,
  User as UserIcon,
  Eye,
  EyeOff,
  ShieldCheck,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';

export const AuthModal: React.FC = () => {
  const { authModalOpen, authModalMode, closeAuthModal, login, register } = useAuthStore();
  const { showToast, fetchAllUserTradingData } = useTradeStore();
  const { fetchFavorites } = useMarketStore();

  const [mode, setMode] = useState<'login' | 'register'>(authModalMode);
  const [step2fa, setStep2fa] = useState(false);
  const [twoFaCode, setTwoFaCode] = useState('');

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (authModalOpen) {
      setMode(authModalMode);
      setStep2fa(false);
      setTwoFaCode('');
      setFormError(null);
    }
  }, [authModalOpen, authModalMode]);

  const passwordStrength = useMemo(() => {
    if (!password) return { score: 0, label: '', color: 'bg-border' };
    let s = 0;
    if (password.length >= 6) s++;
    if (password.length >= 10) s++;
    if (/[A-ZА-Я]/.test(password) && /[0-9]/.test(password)) s++;
    if (/[^A-Za-z0-9]/.test(password)) s++;
    const map = [
      { score: 1, label: 'Слабый', color: 'bg-trade-sell' },
      { score: 2, label: 'Средний', color: 'bg-accent-gold' },
      { score: 3, label: 'Хороший', color: 'bg-trade-buy/80' },
      { score: 4, label: 'Надёжный', color: 'bg-trade-buy' },
    ];
    return map[Math.min(3, Math.max(0, s - 1))];
  }, [password]);

  if (!authModalOpen) return null;

  const validateClientSide = (): string | null => {
    if (!email.trim()) return 'Введите Email или имя пользователя';
    if (mode === 'register') {
      const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email.trim());
      if (!emailOk) return 'Введите корректный Email адрес (например, trader@mail.com)';
      const cleanUser = username.trim();
      if (cleanUser.length < 3 || cleanUser.length > 30)
        return 'Имя пользователя должно содержать от 3 до 30 символов';
      if (!/^[a-zA-Z0-9_.-]+$/.test(cleanUser))
        return 'Имя пользователя может содержать только латинские буквы, цифры и _ . -';
      if (password.length < 6) return 'Пароль должен содержать минимум 6 символов';
      if (password !== confirmPassword) return 'Пароли не совпадают';
    } else {
      if (!password) return 'Введите пароль от аккаунта';
      if (step2fa && twoFaCode.replace(/\s/g, '').length !== 6)
        return 'Введите 6-значный код из приложения аутентификатора';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const clientErr = validateClientSide();
    if (clientErr) {
      setFormError(clientErr);
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await login(email.trim(), password, step2fa ? twoFaCode.trim() : undefined);
        if (res.requiresTwoFa) {
          setStep2fa(true);
          setLoading(false);
          return;
        }
        showToast('Добро пожаловать в терминал ApexTrade!', 'success');
      } else {
        await register(email.trim(), username.trim(), password);
        showToast('Аккаунт создан! Начислен стартовый депозит 25 000 USDT', 'success');
      }

      await Promise.all([fetchAllUserTradingData(), fetchFavorites()]);
      setPassword('');
      setConfirmPassword('');
      setTwoFaCode('');
      closeAuthModal();
    } catch (err: any) {
      const msg =
        err.response?.data?.error ||
        'Ошибка соединения с сервером. Убедитесь, что запущен Exchange.API.';
      setFormError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 modal-backdrop-overlay bg-black/85 backdrop-blur-xs flex items-center justify-center z-50 p-4 select-none">
      <div className="bg-bg-card border border-border rounded-2xl w-full max-w-md overflow-hidden shadow-2xl relative">
        {/* Top Gold Accent Hairline */}
        <div className="h-1 w-full bg-gradient-to-r from-accent-gold/40 via-accent-gold to-accent-gold/40" />

        <div className="p-6">
          <button
            onClick={closeAuthModal}
            className="absolute top-5 right-5 p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {!step2fa ? (
            <>
              {/* Brand header */}
              <div className="flex items-center space-x-2 mb-5">
                <div className="w-7 h-7 rounded-md bg-accent-gold flex items-center justify-center font-black text-bg-primary text-sm">
                  A
                </div>
                <span className="font-extrabold text-sm tracking-tight text-text-primary">
                  APEX<span className="text-accent-gold">TRADE</span>
                </span>
              </div>

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 bg-bg-secondary rounded-lg p-1 mb-5 border border-border">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setFormError(null);
                  }}
                  className={`py-2 rounded-md text-xs font-bold transition-all ${
                    mode === 'login'
                      ? 'bg-bg-panel text-text-primary border border-border shadow-xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  Вход в аккаунт
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setFormError(null);
                  }}
                  className={`py-2 rounded-md text-xs font-bold transition-all ${
                    mode === 'register'
                      ? 'bg-accent-gold text-bg-primary shadow-xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  Регистрация (+25 000 $)
                </button>
              </div>

              <div className="mb-4">
                <h2 className="text-lg font-bold text-text-primary">
                  {mode === 'login' ? 'Авторизация трейдера' : 'Создание торгового счёта'}
                </h2>
                <p className="text-xs text-text-secondary mt-0.5">
                  {mode === 'login'
                    ? 'Введите ваш Email или логин для доступа к торгам и портфелю'
                    : 'Мгновенное открытие Спот и Фьючерсного счетов с демо-депозитом 25 000 USDT'}
                </p>
              </div>
            </>
          ) : (
            <div className="mb-5">
              <button
                type="button"
                onClick={() => {
                  setStep2fa(false);
                  setTwoFaCode('');
                  setFormError(null);
                }}
                className="flex items-center space-x-1 text-xs text-text-secondary hover:text-text-primary mb-3"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад к вводу пароля</span>
              </button>
              <div className="flex items-center space-x-2.5 mb-1">
                <ShieldCheck className="w-5 h-5 text-accent-gold" />
                <h2 className="text-lg font-bold text-text-primary">Проверка безопасности 2FA</h2>
              </div>
              <p className="text-xs text-text-secondary">
                Введите 6-значный одноразовый код из приложения Google Authenticator
              </p>
            </div>
          )}

          {formError && (
            <div className="mb-4 px-3 py-2.5 rounded-lg bg-trade-sell/12 border border-trade-sell/30 text-trade-sell text-xs font-medium">
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {!step2fa ? (
              <>
                <div>
                  <label className="block text-[11px] font-medium text-text-secondary mb-1.5">
                    {mode === 'login' ? 'Email или Имя пользователя' : 'Электронная почта (Email)'}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-text-muted absolute left-3 top-2.5" />
                    <input
                      type={mode === 'login' ? 'text' : 'email'}
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={
                        mode === 'login' ? 'trader@example.com или логин' : 'trader@example.com'
                      }
                      className="w-full bg-bg-panel border border-border rounded-lg pl-9 pr-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-gold transition-colors"
                    />
                  </div>
                </div>

                {mode === 'register' && (
                  <div>
                    <label className="block text-[11px] font-medium text-text-secondary mb-1.5">
                      Имя пользователя (латиница, 3–30 символов)
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-text-muted absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="alex_trader"
                        className="w-full bg-bg-panel border border-border rounded-lg pl-9 pr-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-gold transition-colors"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-text-secondary mb-1.5">
                    Пароль {mode === 'register' && '(минимум 6 символов)'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-text-muted absolute left-3 top-2.5" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-bg-panel border border-border rounded-lg pl-9 pr-9 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-gold transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-2 text-text-muted hover:text-text-primary p-0.5"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {mode === 'register' && password.length > 0 && (
                    <div className="mt-2">
                      <div className="grid grid-cols-4 gap-1 h-1">
                        {[1, 2, 3, 4].map((bar) => (
                          <div
                            key={bar}
                            className={`rounded-full transition-colors ${
                              bar <= passwordStrength.score ? passwordStrength.color : 'bg-border'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex justify-between text-[10px] text-text-muted mt-1">
                        <span>Надёжность пароля:</span>
                        <span className="text-text-primary font-medium">
                          {passwordStrength.label}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {mode === 'register' && (
                  <div>
                    <label className="block text-[11px] font-medium text-text-secondary mb-1.5">
                      Подтверждение пароля
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-text-muted absolute left-3 top-2.5" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Повторите пароль"
                        className="w-full bg-bg-panel border border-border rounded-lg pl-9 pr-8 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-gold transition-colors"
                      />
                      {confirmPassword.length > 0 && confirmPassword === password && (
                        <CheckCircle2 className="w-4 h-4 text-trade-buy absolute right-2.5 top-2.5" />
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-text-secondary mb-1.5">
                  Код 2FA (6 цифр)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  required
                  value={twoFaCode}
                  onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full bg-bg-panel border border-border rounded-lg px-4 py-3 text-center text-lg tracking-[0.4em] font-mono font-bold text-text-primary focus:outline-none focus:border-accent-gold"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-50 mt-2"
            >
              {loading
                ? 'Проверка данных...'
                : step2fa
                ? 'Подтвердить вход'
                : mode === 'login'
                ? 'Войти в терминал'
                : 'Открыть счёт и получить 25 000 USDT'}
            </button>
          </form>

          {!step2fa && (
            <div className="mt-5 text-center text-xs text-text-secondary pt-3.5 border-t border-border">
              {mode === 'login' ? (
                <span>
                  Впервые на ApexTrade?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setFormError(null);
                    }}
                    className="text-accent-gold font-semibold hover:underline"
                  >
                    Создать демо-аккаунт
                  </button>
                </span>
              ) : (
                <span>
                  Уже есть аккаунт?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setFormError(null);
                    }}
                    className="text-accent-gold font-semibold hover:underline"
                  >
                    Войти
                  </button>
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
