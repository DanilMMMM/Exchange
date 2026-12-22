import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import { useTradeStore } from '../store/useTradeStore';
import { endpoints } from '../api/client';
import { TwoFaSetup, McpKeyItem } from '../types';
import { formatPrice, formatDateTime } from '../utils/formatters';
import { QRCodeSVG } from 'qrcode.react';
import {
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  User as UserIcon,
  Award,
  Copy,
  Check,
  Smartphone,
  CheckCircle2,
  Lock,
  Terminal,
  Trash2,
  Plus,
} from 'lucide-react';

export const ProfilePage: React.FC = () => {
  const {
    user,
    profile,
    isAuthenticated,
    openAuthModal,
    fetchProfile,
    updateUserInfo,
  } = useAuthStore();
  const { showToast } = useTradeStore();

  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Password Change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // 2FA state
  const [twoFaSetup, setTwoFaSetup] = useState<TwoFaSetup | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [loadingTwoFa, setLoadingTwoFa] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);

  // MCP API Keys state (AI-Native Integration)
  const [mcpKeys, setMcpKeys] = useState<McpKeyItem[]>([]);
  const [mcpKeyName, setMcpKeyName] = useState('Antigravity / Cursor AI Agent');
  const [mcpAllowTrading, setMcpAllowTrading] = useState(true);
  const [newPlainMcpKey, setNewPlainMcpKey] = useState<string | null>(null);
  const [creatingMcpKey, setCreatingMcpKey] = useState(false);
  const [copiedMcpKey, setCopiedMcpKey] = useState(false);
  const [copiedMcpJson, setCopiedMcpJson] = useState(false);

  const loadMcpKeys = async () => {
    try {
      const { data } = await endpoints.getMcpKeys();
      setMcpKeys(data);
    } catch {
      // ignore on initial render
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchProfile();
      loadMcpKeys();
    }
  }, [isAuthenticated]);

  const handleCreateMcpKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingMcpKey(true);
    try {
      const { data } = await endpoints.createMcpKey({
        name: mcpKeyName.trim() || 'AI-Agent MCP Key',
        allowTrading: mcpAllowTrading,
      });
      setNewPlainMcpKey(data.plainTextKey);
      await loadMcpKeys();
      showToast('Персональный MCP-ключ выпущен! Скопируйте его.', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Не удалось выпустить MCP-ключ', 'error');
    } finally {
      setCreatingMcpKey(false);
    }
  };

  const handleRevokeMcpKey = async (id: string) => {
    try {
      await endpoints.revokeMcpKey(id);
      setMcpKeys((prev) => prev.filter((k) => k.id !== id));
      showToast('MCP-ключ отозван. Доступ ИИ-агента закрыт.', 'info');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Не удалось отозвать MCP-ключ', 'error');
    }
  };

  useEffect(() => {
    if (profile || user) {
      setEditUsername(profile?.username || user?.username || '');
      setEditEmail(profile?.email || user?.email || '');
    }
  }, [profile, user]);

  if (!isAuthenticated) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center select-none">
        <div className="bg-bg-card border border-border rounded-2xl p-8 shadow-xl">
          <ShieldCheck className="w-10 h-10 text-accent-gold mx-auto mb-3" />
          <h2 className="text-lg font-bold text-text-primary mb-1">
            Профиль и настройки безопасности
          </h2>
          <p className="text-xs text-text-secondary mb-5">
            Авторизуйтесь в аккаунте для управления личными данными, паролем, 2FA и VIP-статусом
          </p>
          <div className="flex justify-center space-x-3">
            <button
              onClick={() => openAuthModal('login')}
              className="px-4 py-2 rounded-lg bg-bg-panel hover:bg-bg-hover border border-border text-xs font-semibold text-text-primary"
            >
              Войти
            </button>
            <button
              onClick={() => openAuthModal('register')}
              className="px-4 py-2 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-xs font-bold text-bg-primary"
            >
              Создать аккаунт
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editUsername.trim().length < 3) {
      showToast('Имя пользователя должно содержать минимум 3 символа', 'warning');
      return;
    }
    setSavingProfile(true);
    try {
      await updateUserInfo(editUsername.trim(), editEmail.trim());
      showToast('Данные профиля успешно сохранены!', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Не удалось обновить профиль', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showToast('Новый пароль должен содержать минимум 6 символов', 'warning');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      showToast('Новый пароль и подтверждение не совпадают', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await endpoints.changePassword({ currentPassword, newPassword });
      showToast('Пароль аккаунта успешно обновлён!', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Ошибка смены пароля', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleStartTwoFa = async () => {
    setLoadingTwoFa(true);
    try {
      const { data } = await endpoints.setupTwoFa();
      setTwoFaSetup(data);
      setVerifyCode('');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Не удалось инициализировать 2FA', 'error');
    } finally {
      setLoadingTwoFa(false);
    }
  };

  const handleEnableTwoFa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyCode.length !== 6) {
      showToast('Введите 6-значный код из приложения аутентификатора', 'warning');
      return;
    }
    setLoadingTwoFa(true);
    try {
      await endpoints.enableTwoFa({ code: verifyCode });
      showToast('Двухфакторная защита (2FA) активирована!', 'success');
      setTwoFaSetup(null);
      setVerifyCode('');
      await fetchProfile();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Неверный 6-значный код', 'error');
    } finally {
      setLoadingTwoFa(false);
    }
  };

  const handleDisableTwoFa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disablePassword) {
      showToast('Введите текущий пароль для отключения 2FA', 'warning');
      return;
    }
    setLoadingTwoFa(true);
    try {
      await endpoints.disableTwoFa({
        password: disablePassword,
        code: disableCode || undefined,
      });
      showToast('Двухфакторная аутентификация отключена', 'info');
      setShowDisableForm(false);
      setDisablePassword('');
      setDisableCode('');
      await fetchProfile();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Ошибка отключения 2FA', 'error');
    } finally {
      setLoadingTwoFa(false);
    }
  };

  const securityScore = profile?.securityScore ?? 60;
  const uid = profile?.uid || user?.uid || '—';

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 select-none space-y-6">
      {/* Top Identity & VIP Banner */}
      <div className="bg-bg-card border border-border rounded-2xl p-6 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-center space-x-4">
          <div className="w-16 h-16 rounded-2xl bg-accent-gold/15 border border-accent-gold/40 flex items-center justify-center text-2xl font-black text-accent-gold uppercase shrink-0">
            {(profile?.username || user?.username || 'U').slice(0, 1)}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h1 className="text-xl font-extrabold text-text-primary">
                {profile?.username || user?.username}
              </h1>
              <span className="px-2 py-0.5 rounded bg-accent-gold text-bg-primary text-[10px] font-black uppercase">
                {profile?.vipTier || 'VIP 0'}
              </span>
              <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-trade-buy/15 text-trade-buy text-[10px] font-bold">
                <CheckCircle2 className="w-3 h-3" />
                <span>Верифицирован</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
              <span className="flex items-center space-x-1.5 font-mono">
                <span>UID: {uid}</span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(uid);
                    setCopiedUid(true);
                    setTimeout(() => setCopiedUid(false), 1800);
                  }}
                  className="text-text-muted hover:text-accent-gold"
                >
                  {copiedUid ? (
                    <Check className="w-3.5 h-3.5 text-trade-buy" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </span>
              <span>Email: {profile?.email || user?.email}</span>
              <span>Регистрация: {formatDateTime(profile?.createdAt || user?.createdAt)}</span>
            </div>
          </div>
        </div>

        {/* VIP Fee Rates & Security Meter */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 tabular-nums">
          <div className="bg-bg-secondary border border-border rounded-xl px-4 py-3">
            <div className="text-[10px] text-text-muted uppercase flex items-center justify-between">
              <span>Оборот 30д</span>
              <Award className="w-3.5 h-3.5 text-accent-gold" />
            </div>
            <div className="text-sm font-bold text-text-primary font-mono mt-1">
              ${formatPrice(profile?.volume30dUsdt ?? 0, 0)}
            </div>
            <div className="text-[10px] text-text-secondary mt-0.5">
              Сделок: {profile?.totalTrades ?? 0}
            </div>
          </div>

          <div className="bg-bg-secondary border border-border rounded-xl px-4 py-3">
            <div className="text-[10px] text-text-muted uppercase">Комиссии Spot</div>
            <div className="text-sm font-bold text-text-primary font-mono mt-1">
              {((profile?.makerFeeRate ?? 0.001) * 100).toFixed(2)}% /{' '}
              {((profile?.takerFeeRate ?? 0.001) * 100).toFixed(2)}%
            </div>
            <div className="text-[10px] text-text-secondary mt-0.5">Maker / Taker</div>
          </div>

          <div className="col-span-2 sm:col-span-1 bg-bg-secondary border border-border rounded-xl px-4 py-3">
            <div className="text-[10px] text-text-muted uppercase flex items-center justify-between">
              <span>Защита счёта</span>
              <span
                className={`font-bold ${
                  securityScore >= 90 ? 'text-trade-buy' : 'text-accent-gold'
                }`}
              >
                {securityScore}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-bg-panel rounded-full overflow-hidden mt-2">
              <div
                className={`h-full transition-all ${
                  securityScore >= 90 ? 'bg-trade-buy' : 'bg-accent-gold'
                }`}
                style={{ width: `${securityScore}%` }}
              />
            </div>
            <div className="text-[10px] text-text-secondary mt-1">
              {profile?.twoFaEnabled ? 'Высокий уровень (2FA)' : 'Рекомендуется включить 2FA'}
            </div>
          </div>
        </div>
      </div>

      {/* Main Settings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Column 1: Profile Info + Password Change */}
        <div className="space-y-6">
          {/* Edit Personal Data */}
          <div className="bg-bg-card border border-border rounded-2xl p-6 shadow-xl">
            <div className="flex items-center space-x-2 mb-4 pb-3 border-b border-border">
              <UserIcon className="w-4 h-4 text-accent-gold" />
              <h2 className="text-sm font-bold text-text-primary">Личные данные аккаунта</h2>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
              <div>
                <label className="block text-text-secondary mb-1.5 font-medium">
                  Имя пользователя (Username)
                </label>
                <input
                  type="text"
                  required
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-text-primary focus:outline-none focus:border-accent-gold"
                />
              </div>

              <div>
                <label className="block text-text-secondary mb-1.5 font-medium">
                  Электронная почта (Email)
                </label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-text-primary focus:outline-none focus:border-accent-gold"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold text-xs uppercase tracking-wider transition-colors disabled:opacity-50"
              >
                {savingProfile ? 'Сохранение...' : 'Сохранить изменения'}
              </button>
            </form>
          </div>

          {/* Change Password */}
          <div className="bg-bg-card border border-border rounded-2xl p-6 shadow-xl">
            <div className="flex items-center space-x-2 mb-4 pb-3 border-b border-border">
              <KeyRound className="w-4 h-4 text-accent-gold" />
              <h2 className="text-sm font-bold text-text-primary">Смена пароля безопасности</h2>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-text-secondary mb-1.5 font-medium">
                  Текущий пароль
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Введите текущий пароль"
                  className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-text-primary focus:outline-none focus:border-accent-gold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-text-secondary mb-1.5 font-medium">
                    Новый пароль
                  </label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Минимум 6 символов"
                    className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-text-primary focus:outline-none focus:border-accent-gold"
                  />
                </div>
                <div>
                  <label className="block text-text-secondary mb-1.5 font-medium">
                    Подтвердите пароль
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Повторите новый пароль"
                    className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-text-primary focus:outline-none focus:border-accent-gold"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingPassword}
                className="px-4 py-2 rounded-lg bg-bg-panel hover:bg-bg-hover border border-border text-text-primary font-bold text-xs uppercase tracking-wider transition-colors disabled:opacity-50"
              >
                {savingPassword ? 'Обновление...' : 'Обновить пароль'}
              </button>
            </form>
          </div>
        </div>

        {/* Column 2: Google Authenticator 2FA & Security Status */}
        <div className="space-y-6">
          <div className="bg-bg-card border border-border rounded-2xl p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-border">
              <div className="flex items-center space-x-2">
                <Smartphone className="w-4 h-4 text-accent-gold" />
                <h2 className="text-sm font-bold text-text-primary">
                  Двухфакторная аутентификация (2FA TOTP)
                </h2>
              </div>
              {profile?.twoFaEnabled ? (
                <span className="px-2 py-0.5 rounded bg-trade-buy/15 text-trade-buy text-[10px] font-bold">
                  Включена
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-bg-panel text-text-muted text-[10px] font-semibold">
                  Отключена
                </span>
              )}
            </div>

            {!profile?.twoFaEnabled ? (
              !twoFaSetup ? (
                <div className="space-y-4 text-xs">
                  <div className="p-3.5 rounded-xl bg-bg-secondary border border-border flex items-start space-x-3">
                    <ShieldAlert className="w-5 h-5 text-accent-gold shrink-0 mt-0.5" />
                    <div className="text-text-secondary leading-relaxed">
                      Защитите свой биржевой аккаунт одноразовыми кодами стандарта RFC 6238
                      (совместимо с <strong className="text-text-primary">Google Authenticator</strong>,
                      Authy и Яндекс.Ключ). При входе система запросит 6-значный код.
                    </div>
                  </div>
                  <button
                    onClick={handleStartTwoFa}
                    disabled={loadingTwoFa}
                    className="px-4 py-2.5 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold text-xs uppercase tracking-wider transition-colors"
                  >
                    {loadingTwoFa ? 'Генерация ключа...' : 'Подключить Google Authenticator'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleEnableTwoFa} className="space-y-4 text-xs">
                  <div className="p-4 bg-bg-secondary border border-border rounded-xl flex flex-col sm:flex-row items-center gap-4">
                    <div className="p-2.5 bg-white rounded-lg shrink-0">
                      <QRCodeSVG value={twoFaSetup.otpAuthUri} size={132} />
                    </div>
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="font-semibold text-text-primary">
                        1. Отсканируйте QR-код в Google Authenticator
                      </div>
                      <p className="text-[11px] text-text-secondary">
                        Либо введите секретный ключ вручную:
                      </p>
                      <div className="flex items-center justify-between bg-bg-panel border border-border px-2.5 py-1.5 rounded-lg">
                        <span className="font-mono text-[11px] text-accent-gold truncate">
                          {twoFaSetup.manualEntryKey}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(twoFaSetup.secret);
                            setCopiedKey(true);
                            setTimeout(() => setCopiedKey(false), 1800);
                          }}
                          className="ml-2 text-text-muted hover:text-text-primary"
                        >
                          {copiedKey ? (
                            <Check className="w-3.5 h-3.5 text-trade-buy" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-text-secondary mb-1.5 font-medium">
                      2. Введите 6-значный код из приложения для подтверждения
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2.5 text-center font-mono text-base tracking-[0.35em] font-bold text-text-primary focus:outline-none focus:border-accent-gold"
                    />
                  </div>

                  <div className="flex space-x-2">
                    <button
                      type="button"
                      onClick={() => setTwoFaSetup(null)}
                      className="flex-1 py-2 rounded-lg bg-bg-panel hover:bg-bg-hover border border-border text-text-secondary font-semibold"
                    >
                      Отмена
                    </button>
                    <button
                      type="submit"
                      disabled={loadingTwoFa}
                      className="flex-1 py-2 rounded-lg bg-trade-buy hover:bg-trade-buy-hover text-white font-bold"
                    >
                      Активировать 2FA
                    </button>
                  </div>
                </form>
              )
            ) : (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-trade-buy/10 border border-trade-buy/30 flex items-center space-x-3">
                  <ShieldCheck className="w-5 h-5 text-trade-buy shrink-0" />
                  <span className="text-text-primary">
                    Ваш аккаунт надёжно защищён двухфакторной аутентификацией Google Authenticator.
                  </span>
                </div>

                {!showDisableForm ? (
                  <button
                    onClick={() => setShowDisableForm(true)}
                    className="px-4 py-2 rounded-lg bg-bg-panel hover:bg-trade-sell/15 border border-border text-trade-sell font-semibold transition-colors"
                  >
                    Отключить 2FA
                  </button>
                ) : (
                  <form
                    onSubmit={handleDisableTwoFa}
                    className="p-3.5 bg-bg-secondary border border-border rounded-xl space-y-3"
                  >
                    <div>
                      <label className="block text-text-secondary mb-1">
                        Пароль от аккаунта
                      </label>
                      <input
                        type="password"
                        required
                        value={disablePassword}
                        onChange={(e) => setDisablePassword(e.target.value)}
                        className="w-full bg-bg-panel border border-border rounded-lg px-3 py-1.5 text-text-primary focus:outline-none focus:border-trade-sell"
                      />
                    </div>
                    <div>
                      <label className="block text-text-secondary mb-1">
                        Код 2FA (необязательно)
                      </label>
                      <input
                        type="text"
                        maxLength={6}
                        value={disableCode}
                        onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="000000"
                        className="w-full bg-bg-panel border border-border rounded-lg px-3 py-1.5 font-mono text-text-primary focus:outline-none focus:border-trade-sell"
                      />
                    </div>
                    <div className="flex space-x-2">
                      <button
                        type="button"
                        onClick={() => setShowDisableForm(false)}
                        className="flex-1 py-1.5 rounded bg-bg-panel border border-border text-text-secondary"
                      >
                        Отмена
                      </button>
                      <button
                        type="submit"
                        disabled={loadingTwoFa}
                        className="flex-1 py-1.5 rounded bg-trade-sell text-white font-bold"
                      >
                        Подтвердить отключение
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Security Checklist Card */}
          <div className="bg-bg-card border border-border rounded-2xl p-6 shadow-xl text-xs space-y-3">
            <div className="flex items-center space-x-2 pb-2 border-b border-border">
              <Lock className="w-4 h-4 text-accent-gold" />
              <h3 className="font-bold text-sm text-text-primary">Журнал и проверки защиты</h3>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-text-secondary">Хеширование пароля</span>
              <span className="font-mono text-trade-buy font-semibold">BCrypt (Cost 11)</span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-text-secondary">Аутентификация сессий</span>
              <span className="font-mono text-text-primary">JWT Bearer + Refresh Token</span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-text-secondary">Активных сессий</span>
              <span className="font-mono text-text-primary">{profile?.activeSessions ?? 1}</span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-text-secondary">Последний вход</span>
              <span className="font-mono text-text-secondary">
                {formatDateTime(profile?.lastLoginAt || user?.lastLoginAt)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* AI-Native MCP Keys Management Section */}
      <div className="bg-bg-card border border-border rounded-2xl p-6 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-lg bg-accent-gold/15 border border-accent-gold/30">
              <Terminal className="w-4 h-4 text-accent-gold" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-text-primary flex items-center gap-2">
                <span>MCP-ключи для ИИ-агентов (Model Context Protocol)</span>
                <span className="px-2 py-0.5 rounded bg-accent-gold/15 text-accent-gold text-[10px] font-mono font-bold">
                  AI-NATIVE
                </span>
              </h2>
              <p className="text-[11px] text-text-secondary">
                Выпустите персональный ключ <code className="font-mono text-accent-gold">apx_mcp_...</code> для прямого управления портфелем, Спотом и Фьючерсами из Antigravity, Cursor или Claude
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-text-muted">
            Хранение: SHA-256 Hash · Заголовок: X-Mcp-Key
          </span>
        </div>

        {/* Create Key Form */}
        <form
          onSubmit={handleCreateMcpKey}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-bg-secondary p-4 rounded-xl border border-border text-xs"
        >
          <div className="md:col-span-5">
            <label className="block text-text-secondary mb-1 font-medium">
              Название ИИ-клиента / ключа
            </label>
            <input
              type="text"
              value={mcpKeyName}
              onChange={(e) => setMcpKeyName(e.target.value)}
              placeholder="Например: Antigravity Trading Agent"
              className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-text-primary focus:outline-none focus:border-accent-gold"
              required
            />
          </div>
          <div className="md:col-span-4 flex items-center h-9">
            <label className="inline-flex items-center space-x-2 cursor-pointer text-text-primary">
              <input
                type="checkbox"
                checked={mcpAllowTrading}
                onChange={(e) => setMcpAllowTrading(e.target.checked)}
                className="rounded border-border bg-bg-panel accent-accent-gold"
              />
              <span>Разрешить торговлю и переводы (Read + Trade)</span>
            </label>
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={creatingMcpKey}
              className="w-full flex items-center justify-center space-x-1.5 py-2 px-3 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold text-xs uppercase tracking-wider transition-colors disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{creatingMcpKey ? 'Выпуск...' : 'Выпустить MCP-ключ'}</span>
            </button>
          </div>
        </form>

        {/* Newly Generated Plaintext Key Banner (Shown Once) */}
        {newPlainMcpKey && (
          <div className="p-4 rounded-xl bg-trade-buy/10 border border-trade-buy/40 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-trade-buy flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Ваш новый MCP-ключ выпущен (сохраните сейчас — повторно он не показывается):</span>
              </span>
              <button
                type="button"
                onClick={() => setNewPlainMcpKey(null)}
                className="text-text-muted hover:text-text-primary text-[11px]"
              >
                Скрыть
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <code className="flex-1 bg-bg-primary border border-border rounded-lg px-3 py-2 font-mono text-accent-gold select-all break-all">
                {newPlainMcpKey}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(newPlainMcpKey);
                  setCopiedMcpKey(true);
                  setTimeout(() => setCopiedMcpKey(false), 2000);
                }}
                className="px-3 py-2 rounded-lg bg-bg-panel hover:bg-bg-hover border border-border text-text-primary font-semibold flex items-center justify-center gap-1.5 shrink-0"
              >
                {copiedMcpKey ? <Check className="w-3.5 h-3.5 text-trade-buy" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedMcpKey ? 'Скопировано' : 'Копировать ключ'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const cfg = JSON.stringify(
                    {
                      mcpServers: {
                        'apextrade-exchange': {
                          command: 'node',
                          args: ['mcp-server/index.mjs'],
                          env: {
                            APEXTRADE_API_URL: 'http://localhost:5000/api',
                            APEXTRADE_MCP_KEY: newPlainMcpKey,
                          },
                        },
                      },
                    },
                    null,
                    2
                  );
                  navigator.clipboard.writeText(cfg);
                  setCopiedMcpJson(true);
                  setTimeout(() => setCopiedMcpJson(false), 2000);
                }}
                className="px-3 py-2 rounded-lg bg-accent-gold/15 hover:bg-accent-gold/25 border border-accent-gold/40 text-accent-gold font-semibold flex items-center justify-center gap-1.5 shrink-0"
              >
                {copiedMcpJson ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedMcpJson ? 'JSON скопирован' : 'JSON для mcp_config'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Active MCP Keys Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-[10px] uppercase text-text-muted">
                <th className="py-2 pr-3">Название</th>
                <th className="py-2 px-3">Префикс ключа</th>
                <th className="py-2 px-3">Права доступа</th>
                <th className="py-2 px-3">Создан</th>
                <th className="py-2 px-3">Последний вызов ИИ</th>
                <th className="py-2 pl-3 text-right">Действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {mcpKeys.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-text-muted">
                    У вас пока нет активных MCP-ключей. Выпустите ключ выше для подключения ИИ-агента.
                  </td>
                </tr>
              ) : (
                mcpKeys.map((k) => (
                  <tr key={k.id} className="hover:bg-bg-hover/40 transition-colors">
                    <td className="py-2.5 pr-3 font-semibold text-text-primary">{k.name}</td>
                    <td className="py-2.5 px-3 font-mono text-accent-gold">{k.keyPrefix}</td>
                    <td className="py-2.5 px-3">
                      {k.allowTrading ? (
                        <span className="px-2 py-0.5 rounded bg-trade-buy/15 text-trade-buy text-[10px] font-bold">
                          Read + Trade
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-bg-panel border border-border text-text-secondary text-[10px] font-semibold">
                          Read-Only
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-text-secondary">
                      {formatDateTime(k.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-text-secondary">
                      {k.lastUsedAt ? formatDateTime(k.lastUsedAt) : 'Ожидает подключения'}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleRevokeMcpKey(k.id)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 rounded bg-bg-panel hover:bg-trade-sell/15 border border-border text-trade-sell font-semibold transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Отозвать</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
