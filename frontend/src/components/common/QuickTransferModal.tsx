import React, { useState } from 'react';
import { useTradeStore } from '../../store/useTradeStore';
import { endpoints } from '../../api/client';
import { formatPrice } from '../../utils/formatters';
import { ArrowRightLeft, X } from 'lucide-react';

export const QuickTransferModal: React.FC = () => {
  const { quickTransferOpen, setQuickTransferOpen, wallets, fetchWallets, showToast } =
    useTradeStore();

  const [fromType, setFromType] = useState<'Spot' | 'Futures'>('Spot');
  const [amount, setAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!quickTransferOpen) return null;

  const toType = fromType === 'Spot' ? 'Futures' : 'Spot';
  const spotUsdt =
    wallets.find((w) => w.walletType === 'Spot' && w.assetSymbol === 'USDT')
      ?.availableBalance ?? 0;
  const futuresUsdt =
    wallets.find((w) => w.walletType === 'Futures' && w.assetSymbol === 'USDT')
      ?.availableBalance ?? 0;
  const maxAvailable = fromType === 'Spot' ? spotUsdt : futuresUsdt;

  const handleSwap = () => {
    setFromType(fromType === 'Spot' ? 'Futures' : 'Spot');
    setAmount('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!num || num <= 0) {
      showToast('Введите корректную сумму перевода', 'warning');
      return;
    }
    if (num > maxAvailable) {
      showToast('Сумма превышает доступный баланс счёта', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await endpoints.betweenAccountsTransfer({
        fromWalletType: fromType,
        toWalletType: toType,
        amount: num,
      });
      await fetchWallets();
      showToast(
        `Переведено ${formatPrice(num)} USDT: ${
          fromType === 'Spot' ? 'Спот → Фьючерсы' : 'Фьючерсы → Спот'
        }`,
        'success'
      );
      setAmount('');
      setQuickTransferOpen(false);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Ошибка перевода между счетами', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 modal-backdrop-overlay bg-black/80 backdrop-blur-xs flex items-center justify-center z-50 p-4 select-none">
      <div className="bg-bg-card border border-border rounded-xl w-full max-w-md p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-border">
          <div>
            <h3 className="text-sm font-bold text-text-primary">
              Мгновенный перевод между счетами
            </h3>
            <p className="text-[11px] text-text-secondary mt-0.5">
              Мгновенно и без комиссии внутри вашего аккаунта
            </p>
          </div>
          <button
            onClick={() => setQuickTransferOpen(false)}
            className="p-1 rounded hover:bg-bg-hover text-text-muted hover:text-text-primary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between bg-bg-panel border border-border rounded-lg p-3">
            <div className="flex-1">
              <div className="text-[10px] text-text-muted uppercase">Откуда</div>
              <div className="text-xs font-bold text-text-primary mt-0.5">
                {fromType === 'Spot' ? 'Спотовый счёт' : 'Фьючерсный счёт'}
              </div>
              <div className="text-[11px] text-text-secondary tabular-nums mt-0.5">
                Доступно: {formatPrice(fromType === 'Spot' ? spotUsdt : futuresUsdt)} USDT
              </div>
            </div>

            <button
              type="button"
              onClick={handleSwap}
              className="mx-3 p-2 rounded-lg bg-bg-card hover:bg-bg-hover border border-border text-accent-gold transition-colors"
              title="Поменять направление"
            >
              <ArrowRightLeft className="w-4 h-4" />
            </button>

            <div className="flex-1 text-right">
              <div className="text-[10px] text-text-muted uppercase">Куда</div>
              <div className="text-xs font-bold text-text-primary mt-0.5">
                {toType === 'Spot' ? 'Спотовый счёт' : 'Фьючерсный счёт'}
              </div>
              <div className="text-[11px] text-text-secondary tabular-nums mt-0.5">
                Баланс: {formatPrice(toType === 'Spot' ? spotUsdt : futuresUsdt)} USDT
              </div>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-text-secondary mb-1.5">
              <span>Сумма перевода (USDT)</span>
              <span className="tabular-nums">
                Макс.: <strong className="text-text-primary">{formatPrice(maxAvailable)} USDT</strong>
              </span>
            </div>
            <div className="relative">
              <input
                type="number"
                step="any"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full bg-bg-panel border border-border rounded-lg pl-3 pr-16 py-2 text-xs text-text-primary font-mono tabular-nums focus:outline-none focus:border-accent-gold"
              />
              <button
                type="button"
                onClick={() => setAmount(maxAvailable > 0 ? maxAvailable.toFixed(2) : '0')}
                className="absolute right-2 top-1.5 px-2 py-0.5 rounded bg-accent-gold/15 hover:bg-accent-gold/25 text-accent-gold text-[10px] font-bold uppercase"
              >
                МАКС
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5 mt-2">
              {[25, 50, 75, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() =>
                    setAmount(maxAvailable > 0 ? ((maxAvailable * pct) / 100).toFixed(2) : '0')
                  }
                  className="py-1 rounded bg-bg-panel hover:bg-bg-hover border border-border text-[10px] font-semibold text-text-secondary hover:text-text-primary transition-colors"
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || maxAvailable <= 0}
            className="w-full py-2.5 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-40"
          >
            {submitting ? 'Выполняется...' : 'Подтвердить перевод'}
          </button>
        </form>
      </div>
    </div>
  );
};
