import React, { useState, useEffect, useMemo } from 'react';
import { useTradeStore } from '../store/useTradeStore';
import { useAuthStore } from '../store/useAuthStore';
import { useMarketStore } from '../store/useMarketStore';
import { endpoints } from '../api/client';
import { CryptoAddress, Transfer } from '../types';
import { formatPrice, formatDateTime, formatQty } from '../utils/formatters';
import { CoinBadge } from '../components/common/CoinBadge';
import { QRCodeSVG } from 'qrcode.react';
import {
  Wallet as WalletIcon,
  ArrowRightLeft,
  ArrowUpRight,
  ArrowDownLeft,
  Copy,
  Check,
  PlusCircle,
  Search,
  History,
} from 'lucide-react';

export const WalletPage: React.FC = () => {
  const { wallets, fetchWallets, showToast } = useTradeStore();
  const { isAuthenticated, openAuthModal } = useAuthStore();
  const { pairs } = useMarketStore();

  const [activeTab, setActiveTab] = useState<
    'balances' | 'transfer_accounts' | 'deposit' | 'internal' | 'history'
  >('balances');
  const [selectedAsset, setSelectedAsset] = useState<string>('USDT');
  const [addresses, setAddresses] = useState<CryptoAddress[]>([]);
  const [selectedNetwork, setSelectedNetwork] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [copiedTx, setCopiedTx] = useState<string | null>(null);

  // Filters on Balances tab
  const [assetSearch, setAssetSearch] = useState('');
  const [hideZero, setHideZero] = useState(false);

  // Between accounts state
  const [fromAccount, setFromAccount] = useState<'Spot' | 'Futures'>('Spot');
  const [toAccount, setToAccount] = useState<'Spot' | 'Futures'>('Futures');
  const [accountTransferAmount, setAccountTransferAmount] = useState<string>('');
  const [isTransferringAccounts, setIsTransferringAccounts] = useState(false);

  // Internal off-chain transfer
  const [toAddress, setToAddress] = useState<string>('');
  const [internalAmount, setInternalAmount] = useState<string>('');
  const [transferNote, setTransferNote] = useState<string>('');
  const [isTransferringInternal, setIsTransferringInternal] = useState(false);

  const [transfers, setTransfers] = useState<Transfer[]>([]);

  // Dynamic list of all supported coins (USDT + all active pairs' base assets)
  const availableAssets = useMemo(() => {
    const set = new Set<string>(['USDT']);
    pairs.forEach((p) => set.add(p.baseAsset));
    wallets.forEach((w) => set.add(w.assetSymbol));
    return Array.from(set);
  }, [pairs, wallets]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchWallets();
      loadTransfers();
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated && activeTab === 'deposit' && selectedAsset) {
      loadAddresses(selectedAsset);
    }
  }, [isAuthenticated, activeTab, selectedAsset]);

  const loadAddresses = async (symbol: string) => {
    try {
      const { data } = await endpoints.getAddresses(symbol);
      setAddresses(data);
      if (data.length > 0) setSelectedNetwork(data[0].network);
    } catch {
      showToast('Не удалось загрузить депозитные адреса', 'error');
    }
  };

  const loadTransfers = async () => {
    try {
      const { data } = await endpoints.getTransfers();
      setTransfers(data);
    } catch {}
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showToast('Адрес скопирован в буфер обмена', 'info');
  };

  const handleTopup = async () => {
    try {
      await endpoints.addDemoBalance();
      await fetchWallets();
      showToast('На Спотовый демо-счёт начислено +10 000 USDT!', 'success');
    } catch {
      showToast('Не удалось пополнить демо-счёт', 'error');
    }
  };

  const handleBetweenAccountsTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(accountTransferAmount);
    if (amount <= 0) {
      showToast('Сумма перевода должна быть больше 0', 'warning');
      return;
    }
    setIsTransferringAccounts(true);
    try {
      await endpoints.betweenAccountsTransfer({
        fromWalletType: fromAccount,
        toWalletType: toAccount,
        amount,
      });
      showToast(
        `Переведено ${formatPrice(amount, 2)} USDT на ${
          toAccount === 'Futures' ? 'Фьючерсный' : 'Спотовый'
        } счёт!`,
        'success'
      );
      setAccountTransferAmount('');
      await Promise.all([fetchWallets(), loadTransfers()]);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Ошибка перевода', 'error');
    } finally {
      setIsTransferringAccounts(false);
    }
  };

  const handleInternalTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(internalAmount);
    if (!toAddress.trim() || amount <= 0) {
      showToast('Укажите корректный адрес получателя и сумму больше 0', 'warning');
      return;
    }
    setIsTransferringInternal(true);
    try {
      const { data } = await endpoints.internalTransfer({
        toAddress: toAddress.trim(),
        assetSymbol: selectedAsset,
        amount,
        note: transferNote,
      });
      showToast(
        `Отправлено ${amount} ${selectedAsset}! TX: ${data.txHash.slice(0, 12)}...`,
        'success'
      );
      setToAddress('');
      setInternalAmount('');
      setTransferNote('');
      await Promise.all([fetchWallets(), loadTransfers()]);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Ошибка внутреннего перевода', 'error');
    } finally {
      setIsTransferringInternal(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center select-none">
        <div className="bg-bg-card border border-border rounded-2xl p-8 shadow-xl">
          <WalletIcon className="w-10 h-10 text-accent-gold mx-auto mb-3" />
          <h2 className="text-lg font-bold text-text-primary mb-1">
            Управление кошельками и переводами
          </h2>
          <p className="text-xs text-text-secondary mb-5">
            Войдите или зарегистрируйтесь, чтобы получить стартовые 25 000 USDT, персональные крипто-адреса с QR-кодами и внутренние переводы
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
              Открыть счёт (+25 000 $)
            </button>
          </div>
        </div>
      </div>
    );
  }

  const spotWallets = wallets.filter((w) => w.walletType === 'Spot');
  const futuresWallets = wallets.filter((w) => w.walletType === 'Futures');
  const spotTotal = spotWallets.reduce((acc, w) => acc + (w.usdtValue || 0), 0);
  const futuresTotal = futuresWallets.reduce((acc, w) => acc + (w.usdtValue || 0), 0);
  const grandTotal = spotTotal + futuresTotal;

  const filteredSpotWallets = spotWallets.filter((w) => {
    if (hideZero && w.totalBalance <= 0) return false;
    if (!assetSearch.trim()) return true;
    const q = assetSearch.toLowerCase();
    return (
      w.assetSymbol.toLowerCase().includes(q) ||
      w.assetName.toLowerCase().includes(q)
    );
  });

  const maxBetweenTransfer =
    fromAccount === 'Spot'
      ? spotWallets.find((w) => w.assetSymbol === 'USDT')?.availableBalance ?? 0
      : futuresWallets.find((w) => w.assetSymbol === 'USDT')?.availableBalance ?? 0;

  const selectedSpotAvail =
    spotWallets.find((w) => w.assetSymbol === selectedAsset)?.availableBalance ?? 0;

  const activeAddress =
    addresses.find((a) => a.network === selectedNetwork) || addresses[0];

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 select-none">
      {/* Portfolio Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6 tabular-nums">
        <div className="bg-bg-card border border-border p-5 rounded-2xl shadow-lg">
          <div className="text-[10px] text-text-muted font-semibold uppercase tracking-wider mb-1">
            Общая оценка активов
          </div>
          <div className="text-2xl font-extrabold font-mono text-text-primary">
            ${formatPrice(grandTotal, 2)}{' '}
            <span className="text-xs font-sans text-text-muted font-normal">USDT</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              onClick={handleTopup}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary text-xs font-bold transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>+10 000 USDT Демо</span>
            </button>
            <button
              onClick={() => setActiveTab('transfer_accounts')}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-bg-panel hover:bg-bg-hover border border-border text-text-primary text-xs font-semibold transition-colors"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 text-accent-gold" />
              <span>Перевод</span>
            </button>
          </div>
        </div>

        <div className="bg-bg-card border border-border p-5 rounded-2xl shadow-lg">
          <div className="text-[10px] text-text-muted font-semibold uppercase tracking-wider mb-1">
            Спотовый счёт (Spot)
          </div>
          <div className="text-2xl font-extrabold font-mono text-text-primary">
            ${formatPrice(spotTotal, 2)}{' '}
            <span className="text-xs font-sans text-text-muted font-normal">USDT</span>
          </div>
          <div className="mt-3 text-xs text-text-secondary">
            Основной счёт для спотовой торговли, депозитов и внутренних переводов
          </div>
        </div>

        <div className="bg-bg-card border border-border p-5 rounded-2xl shadow-lg">
          <div className="text-[10px] text-text-muted font-semibold uppercase tracking-wider mb-1">
            Фьючерсный счёт (Isolated Margin)
          </div>
          <div className="text-2xl font-extrabold font-mono text-text-primary">
            ${formatPrice(futuresTotal, 2)}{' '}
            <span className="text-xs font-sans text-text-muted font-normal">USDT</span>
          </div>
          <div className="mt-3 text-xs text-text-secondary">
            Маржинальный баланс для бессрочных фьючерсов с плечом до 50x
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-border mb-6 space-x-5 overflow-x-auto">
        {[
          { id: 'balances', label: 'Активы и балансы', icon: <WalletIcon className="w-4 h-4" /> },
          {
            id: 'transfer_accounts',
            label: 'Спот ⇄ Фьючерсы',
            icon: <ArrowRightLeft className="w-4 h-4" />,
          },
          {
            id: 'deposit',
            label: 'Депозит (QR и адреса)',
            icon: <ArrowDownLeft className="w-4 h-4" />,
          },
          {
            id: 'internal',
            label: 'Перевод пользователю',
            icon: <ArrowUpRight className="w-4 h-4" />,
          },
          {
            id: 'history',
            label: 'История переводов',
            icon: <History className="w-4 h-4" />,
          },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`flex items-center space-x-2 py-3 px-1 border-b-2 font-semibold text-xs whitespace-nowrap transition-colors ${
              activeTab === t.id
                ? 'border-accent-gold text-accent-gold'
                : 'border-transparent text-text-secondary hover:text-text-primary'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* 1. BALANCES */}
      {activeTab === 'balances' && (
        <div className="space-y-6">
          <div className="bg-bg-card border border-border rounded-2xl overflow-hidden shadow-xl">
            <div className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-bg-secondary/50">
              <h3 className="font-bold text-sm text-text-primary">
                Спотовые кошельки ({filteredSpotWallets.length})
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center space-x-2 text-xs text-text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideZero}
                    onChange={(e) => setHideZero(e.target.checked)}
                    className="rounded border-border bg-bg-panel accent-accent-gold"
                  />
                  <span>Скрыть нулевые балансы</span>
                </label>
                <div className="relative w-52">
                  <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={assetSearch}
                    onChange={(e) => setAssetSearch(e.target.value)}
                    placeholder="Поиск монеты..."
                    className="w-full bg-bg-panel border border-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent-gold"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto tabular-nums">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[10px] text-text-muted uppercase bg-bg-secondary">
                    <th className="py-2.5 px-4">Монета</th>
                    <th className="py-2.5 px-4">Доступно</th>
                    <th className="py-2.5 px-4">В ордерах (Locked)</th>
                    <th className="py-2.5 px-4">Всего</th>
                    <th className="py-2.5 px-4">Оценка (USDT)</th>
                    <th className="py-2.5 px-4 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono">
                  {filteredSpotWallets.map((w) => (
                    <tr key={w.id} className="hover:bg-bg-hover/70 transition-colors">
                      <td className="py-3 px-4 font-sans">
                        <div className="flex items-center space-x-2.5">
                          <CoinBadge symbol={w.assetSymbol} size="md" />
                          <div>
                            <div className="font-bold text-text-primary">{w.assetSymbol}</div>
                            <div className="text-[10px] text-text-muted">{w.assetName}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-text-primary">
                        {formatQty(w.availableBalance, 6)}
                      </td>
                      <td className="py-3 px-4 text-text-muted">
                        {formatQty(w.lockedBalance, 6)}
                      </td>
                      <td className="py-3 px-4 text-text-primary font-medium">
                        {formatQty(w.totalBalance, 6)}
                      </td>
                      <td className="py-3 px-4 font-bold text-text-primary">
                        ${formatPrice(w.usdtValue, 2)}
                      </td>
                      <td className="py-3 px-4 text-right font-sans space-x-2">
                        <button
                          onClick={() => {
                            setSelectedAsset(w.assetSymbol);
                            setActiveTab('deposit');
                          }}
                          className="text-accent-gold hover:underline font-semibold text-[11px]"
                        >
                          Депозит
                        </button>
                        <button
                          onClick={() => {
                            setSelectedAsset(w.assetSymbol);
                            setActiveTab('internal');
                          }}
                          className="text-text-secondary hover:text-text-primary font-semibold text-[11px]"
                        >
                          Отправить
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Futures Margin Table */}
          <div className="bg-bg-card border border-border rounded-2xl overflow-hidden shadow-xl">
            <div className="p-4 border-b border-border bg-bg-secondary/50 flex items-center justify-between">
              <h3 className="font-bold text-sm text-text-primary">
                Фьючерсный маржинальный счёт
              </h3>
              <button
                onClick={() => setActiveTab('transfer_accounts')}
                className="text-xs font-semibold text-accent-gold hover:underline"
              >
                Пополнить со Спота →
              </button>
            </div>
            <div className="overflow-x-auto tabular-nums">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[10px] text-text-muted uppercase bg-bg-secondary">
                    <th className="py-2.5 px-4">Актив обеспечения</th>
                    <th className="py-2.5 px-4">Свободная маржа</th>
                    <th className="py-2.5 px-4">В лимитных ордерах</th>
                    <th className="py-2.5 px-4 text-right">Всего (USDT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono">
                  {futuresWallets.map((w) => (
                    <tr key={w.id} className="hover:bg-bg-hover/70">
                      <td className="py-3 px-4 font-sans">
                        <div className="flex items-center space-x-2.5">
                          <CoinBadge symbol={w.assetSymbol} size="md" />
                          <span className="font-bold text-text-primary">{w.assetSymbol}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-text-primary">
                        {formatPrice(w.availableBalance, 2)} USDT
                      </td>
                      <td className="py-3 px-4 text-text-muted">
                        {formatPrice(w.lockedBalance, 2)} USDT
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-text-primary">
                        ${formatPrice(w.totalBalance, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. SPOT <-> FUTURES */}
      {activeTab === 'transfer_accounts' && (
        <div className="max-w-md mx-auto bg-bg-card border border-border rounded-2xl p-6 shadow-xl">
          <h2 className="text-lg font-bold text-text-primary mb-1">
            Перевод между своими счетами
          </h2>
          <p className="text-xs text-text-secondary mb-5">
            Мгновенное перемещение USDT между Спотовым и Фьючерсным счётом (комиссия 0%)
          </p>

          <form onSubmit={handleBetweenAccountsTransfer} className="space-y-4">
            <div className="flex items-center space-x-3 bg-bg-secondary p-3.5 rounded-xl border border-border">
              <div className="flex-1">
                <span className="text-[10px] text-text-muted uppercase block mb-0.5">
                  Со счёта
                </span>
                <span className="font-bold text-xs text-text-primary">
                  {fromAccount === 'Spot' ? 'Спотовый' : 'Фьючерсный'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFromAccount(fromAccount === 'Spot' ? 'Futures' : 'Spot');
                  setToAccount(toAccount === 'Futures' ? 'Spot' : 'Futures');
                }}
                className="p-2 rounded-lg bg-bg-panel hover:bg-bg-hover border border-border text-accent-gold"
              >
                <ArrowRightLeft className="w-4 h-4" />
              </button>
              <div className="flex-1 text-right">
                <span className="text-[10px] text-text-muted uppercase block mb-0.5">
                  На счёт
                </span>
                <span className="font-bold text-xs text-text-primary">
                  {toAccount === 'Spot' ? 'Спотовый' : 'Фьючерсный'}
                </span>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs text-text-secondary mb-1.5 tabular-nums">
                <span>Сумма (USDT)</span>
                <span>
                  Доступно: <strong className="text-text-primary">{formatPrice(maxBetweenTransfer, 2)} USDT</strong>
                </span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  required
                  value={accountTransferAmount}
                  onChange={(e) => setAccountTransferAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-bg-panel border border-border rounded-lg pl-3 pr-16 py-2.5 text-xs font-mono text-text-primary tabular-nums focus:outline-none focus:border-accent-gold"
                />
                <button
                  type="button"
                  onClick={() => setAccountTransferAmount(maxBetweenTransfer.toFixed(2))}
                  className="absolute right-2 top-2 px-2 py-0.5 rounded bg-accent-gold/15 text-accent-gold text-[10px] font-bold"
                >
                  МАКС
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isTransferringAccounts}
              className="w-full py-2.5 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-50"
            >
              {isTransferringAccounts ? 'Перевод...' : 'Перевести средства'}
            </button>
          </form>
        </div>
      )}

      {/* 3. DEPOSIT QR & ADDRESSES */}
      {activeTab === 'deposit' && (
        <div className="max-w-xl mx-auto bg-bg-card border border-border rounded-2xl p-6 shadow-xl">
          <h2 className="text-lg font-bold text-text-primary mb-1">
            Депозитные крипто-адреса
          </h2>
          <p className="text-xs text-text-secondary mb-5">
            Персональные уникальные адреса по блокчейн-сетям для получения внутренних переводов на бирже
          </p>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                Выберите монету ({availableAssets.length} активов)
              </label>
              <select
                value={selectedAsset}
                onChange={(e) => setSelectedAsset(e.target.value)}
                className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-gold"
              >
                {availableAssets.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {addresses.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  Сеть блокчейна
                </label>
                <div className="flex flex-wrap gap-2">
                  {addresses.map((a) => (
                    <button
                      key={a.network}
                      type="button"
                      onClick={() => setSelectedNetwork(a.network)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        selectedNetwork === a.network
                          ? 'bg-accent-gold text-bg-primary font-bold'
                          : 'bg-bg-panel text-text-secondary hover:text-text-primary border border-border'
                      }`}
                    >
                      {a.network}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeAddress && (
              <div className="p-5 bg-bg-secondary rounded-xl border border-border flex flex-col items-center text-center space-y-4">
                <div className="p-3 bg-white rounded-xl shadow">
                  <QRCodeSVG value={activeAddress.address} size={156} />
                </div>

                <div className="w-full text-left">
                  <span className="text-[10px] text-text-muted uppercase block mb-1">
                    Ваш адрес {selectedAsset} ({activeAddress.network})
                  </span>
                  <div className="flex items-center justify-between bg-bg-panel border border-border px-3 py-2.5 rounded-lg">
                    <span className="font-mono text-xs text-text-primary break-all select-all">
                      {activeAddress.address}
                    </span>
                    <button
                      onClick={() => handleCopy(activeAddress.address)}
                      className="ml-2 p-1.5 rounded hover:bg-bg-hover text-text-muted hover:text-accent-gold shrink-0"
                      title="Скопировать адрес"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-trade-buy" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="text-[11px] text-text-muted">
                  Отправляйте на этот адрес только <strong className="text-text-secondary">{selectedAsset}</strong> в сети{' '}
                  <strong className="text-text-secondary">{activeAddress.network}</strong>. Другие пользователи биржи могут мгновенно перевести вам средства по этому адресу.
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. INTERNAL OFF-CHAIN TRANSFER */}
      {activeTab === 'internal' && (
        <div className="max-w-md mx-auto bg-bg-card border border-border rounded-2xl p-6 shadow-xl">
          <h2 className="text-lg font-bold text-text-primary mb-1">
            Внутренний перевод другому пользователю
          </h2>
          <p className="text-xs text-text-secondary mb-5">
            Атомарная ACID-транзакция по крипто-адресу получателя внутри биржи (комиссия 0$)
          </p>

          <form onSubmit={handleInternalTransfer} className="space-y-4">
            <div>
              <div className="flex justify-between text-xs text-text-secondary mb-1.5">
                <span>Монета</span>
                <span className="font-mono">
                  Доступно: {formatQty(selectedSpotAvail, 6)} {selectedAsset}
                </span>
              </div>
              <select
                value={selectedAsset}
                onChange={(e) => setSelectedAsset(e.target.value)}
                className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-gold"
              >
                {availableAssets.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                Депозитный адрес получателя
              </label>
              <input
                type="text"
                required
                value={toAddress}
                onChange={(e) => setToAddress(e.target.value)}
                placeholder="0x..., bc1q..., T..., UQ..."
                className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-xs text-text-primary font-mono focus:outline-none focus:border-accent-gold"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                Сумма ({selectedAsset})
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  required
                  value={internalAmount}
                  onChange={(e) => setInternalAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-bg-panel border border-border rounded-lg pl-3 pr-16 py-2 text-xs font-mono text-text-primary tabular-nums focus:outline-none focus:border-accent-gold"
                />
                <button
                  type="button"
                  onClick={() => setInternalAmount(selectedSpotAvail.toString())}
                  className="absolute right-2 top-1.5 px-2 py-0.5 rounded bg-accent-gold/15 text-accent-gold text-[10px] font-bold"
                >
                  МАКС
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                Комментарий к переводу (необязательно)
              </label>
              <input
                type="text"
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="Назначение перевода"
                className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-gold"
              />
            </div>

            <button
              type="submit"
              disabled={isTransferringInternal}
              className="w-full py-2.5 rounded-lg bg-trade-buy hover:bg-trade-buy-hover text-white font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-50"
            >
              {isTransferringInternal ? 'Отправка...' : `Отправить ${selectedAsset}`}
            </button>
          </form>
        </div>
      )}

      {/* 5. TRANSFER HISTORY */}
      {activeTab === 'history' && (
        <div className="bg-bg-card border border-border rounded-2xl overflow-hidden shadow-xl">
          <div className="p-4 border-b border-border bg-bg-secondary/50">
            <h3 className="font-bold text-sm text-text-primary">Журнал переводов и транзакций</h3>
          </div>
          <div className="overflow-x-auto tabular-nums">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[10px] text-text-muted uppercase bg-bg-secondary">
                  <th className="py-2.5 px-4">Дата и время</th>
                  <th className="py-2.5 px-4">Тип операции</th>
                  <th className="py-2.5 px-4">Актив</th>
                  <th className="py-2.5 px-4">Сумма</th>
                  <th className="py-2.5 px-4">Хеш транзакции (TXID)</th>
                  <th className="py-2.5 px-4">Статус</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-mono">
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-10 text-text-muted font-sans">
                      История переводов пуста
                    </td>
                  </tr>
                ) : (
                  transfers.map((t) => (
                    <tr key={t.id} className="hover:bg-bg-hover/70">
                      <td className="py-3 px-4 text-text-muted">{formatDateTime(t.createdAt)}</td>
                      <td className="py-3 px-4 font-sans font-semibold text-text-primary">
                        {t.transferType}
                      </td>
                      <td className="py-3 px-4 font-sans">
                        <div className="flex items-center space-x-2">
                          <CoinBadge symbol={t.assetSymbol} size="xs" />
                          <span className="font-bold text-text-primary">{t.assetSymbol}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-text-primary">
                        {formatQty(t.amount, 6)}
                      </td>
                      <td className="py-3 px-4 text-text-secondary text-[11px]">
                        <div className="flex items-center space-x-1.5">
                          <span>{t.txHash.slice(0, 18)}...</span>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(t.txHash);
                              setCopiedTx(t.id);
                              setTimeout(() => setCopiedTx(null), 1500);
                            }}
                            className="text-text-muted hover:text-accent-gold"
                          >
                            {copiedTx === t.id ? (
                              <Check className="w-3 h-3 text-trade-buy" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-sans">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-trade-buy/15 text-trade-buy">
                          Выполнен
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
