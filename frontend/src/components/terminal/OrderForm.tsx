import React, { useState, useEffect, useMemo } from 'react';
import { useMarketStore } from '../../store/useMarketStore';
import { useTradeStore } from '../../store/useTradeStore';
import { useAuthStore } from '../../store/useAuthStore';
import { endpoints } from '../../api/client';
import { formatPrice } from '../../utils/formatters';
import { ArrowRightLeft, ShieldAlert } from 'lucide-react';

interface OrderFormProps {
  mode: 'spot' | 'futures';
  selectedPrice?: number | null;
}

export const OrderForm: React.FC<OrderFormProps> = ({ mode, selectedPrice }) => {
  const { selectedSymbol, tickers, pairs } = useMarketStore();
  const {
    wallets,
    fetchAllUserTradingData,
    showToast,
    setQuickTransferOpen,
  } = useTradeStore();
  const { isAuthenticated, openAuthModal } = useAuthStore();

  const [orderType, setOrderType] = useState<'Market' | 'Limit'>('Market');
  const [side, setSide] = useState<'Buy' | 'Sell'>('Buy');
  const [direction, setDirection] = useState<'Long' | 'Short'>('Long');
  const [price, setPrice] = useState<string>('');
  const [quantity, setQuantity] = useState<string>('');
  const [amountUnit, setAmountUnit] = useState<'coin' | 'usdt' | 'margin'>('coin');
  const [leverage, setLeverage] = useState<number>(10);
  const [useTpSl, setUseTpSl] = useState<boolean>(false);
  const [takeProfit, setTakeProfit] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [sliderPct, setSliderPct] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const ticker = tickers[selectedSymbol];
  const currentPrice = ticker?.lastPrice ?? 0;
  const currentPair = pairs.find((p) => p.symbol === selectedSymbol);
  const baseAsset = currentPair?.baseAsset || selectedSymbol.replace(/USDT$/, '');
  const priceDecimals = currentPair?.precisionPrice ?? 2;
  const qtyDecimals = currentPair?.precisionQty ?? 4;

  // Populate limit price when clicking order book row
  useEffect(() => {
    if (selectedPrice && selectedPrice > 0) {
      setPrice(selectedPrice.toString());
      setOrderType('Limit');
    }
  }, [selectedPrice]);

  // Reset form values cleanly on symbol switch
  useEffect(() => {
    setQuantity('');
    setTakeProfit('');
    setStopLoss('');
    setSliderPct(0);
    if (currentPrice > 0) {
      setPrice(currentPrice.toFixed(priceDecimals));
    }
  }, [selectedSymbol]);

  // Keep amountUnit valid when switching between Spot and Futures
  useEffect(() => {
    if (mode === 'spot' && amountUnit === 'margin') {
      setAmountUnit('usdt');
    }
    setQuantity('');
    setSliderPct(0);
  }, [mode]);

  const usdtWallet = wallets.find(
    (w) =>
      w.assetSymbol === 'USDT' &&
      w.walletType === (mode === 'spot' ? 'Spot' : 'Futures')
  );
  const baseWallet = wallets.find(
    (w) => w.assetSymbol === baseAsset && w.walletType === 'Spot'
  );

  const availableUsdt = usdtWallet?.availableBalance ?? 0;
  const availableBase = baseWallet?.availableBalance ?? 0;

  const effPrice =
    orderType === 'Market' ? currentPrice : Number(price) || currentPrice;

  const rawAmount = Number(quantity) || 0;
  const numQty = useMemo(() => {
    if (rawAmount <= 0) return 0;
    if (amountUnit === 'coin') return rawAmount;
    if (effPrice <= 0) return 0;
    const calcPrecision = Math.max(qtyDecimals, 6);
    if (amountUnit === 'margin' && mode === 'futures') {
      return Number(((rawAmount * leverage) / effPrice).toFixed(calcPrecision));
    }
    return Number((rawAmount / effPrice).toFixed(calcPrecision));
  }, [rawAmount, amountUnit, effPrice, qtyDecimals, mode, leverage]);

  const notional =
    amountUnit === 'usdt' && rawAmount > 0
      ? rawAmount
      : amountUnit === 'margin' && mode === 'futures' && rawAmount > 0
      ? rawAmount * leverage
      : effPrice * numQty;

  const handleUnitChange = (nextUnit: 'coin' | 'usdt' | 'margin') => {
    if (nextUnit === amountUnit) return;
    if (quantity && numQty > 0 && effPrice > 0) {
      if (nextUnit === 'coin') {
        const c = Number(numQty.toFixed(Math.max(qtyDecimals, 6)));
        setQuantity(c > 0 ? String(c) : '');
      } else if (nextUnit === 'usdt') {
        const u = Number((numQty * effPrice).toFixed(2));
        setQuantity(u > 0 ? String(u) : '');
      } else if (nextUnit === 'margin') {
        const m = Number(((numQty * effPrice) / leverage).toFixed(2));
        setQuantity(m > 0 ? String(m) : '');
      }
    } else {
      setQuantity('');
    }
    setAmountUnit(nextUnit);
  };

  const feeRate =
    mode === 'futures' ? 0.0005 : 0.001;
  const fee = notional * feeRate;
  const initialMargin =
    mode === 'futures' && leverage > 0 ? notional / leverage : 0;

  const estLiqPrice = useMemo(() => {
    if (mode !== 'futures' || effPrice <= 0 || leverage <= 0) return 0;
    return direction === 'Long'
      ? effPrice * (1 - 1 / leverage + 0.005)
      : effPrice * (1 + 1 / leverage - 0.005);
  }, [mode, effPrice, leverage, direction]);

  const tpSlPreview = useMemo(() => {
    const isLong = mode === 'spot' ? side === 'Buy' : direction === 'Long';
    const tpNum = Number(takeProfit) || 0;
    const slNum = Number(stopLoss) || 0;
    const estTpPnl =
      tpNum > 0 && numQty > 0
        ? isLong
          ? (tpNum - effPrice) * numQty
          : (effPrice - tpNum) * numQty
        : null;
    const estSlPnl =
      slNum > 0 && numQty > 0
        ? isLong
          ? (slNum - effPrice) * numQty
          : (effPrice - slNum) * numQty
        : null;
    return { estTpPnl, estSlPnl };
  }, [mode, side, direction, takeProfit, stopLoss, numQty, effPrice]);

  const floorToDecimals = (val: number, dec: number) => {
    if (val <= 0) return '';
    const factor = Math.pow(10, dec);
    const floored = Math.floor(val * factor) / factor;
    return floored > 0 ? floored.toFixed(dec) : '';
  };

  const handlePercentageClick = (pct: number) => {
    setSliderPct(pct);
    if (effPrice <= 0) return;

    if (mode === 'spot') {
      if (side === 'Buy') {
        // Leave 0.12% buffer for 0.1% taker fee
        const usableUsdt = (availableUsdt * (pct / 100)) / 1.0012;
        if (amountUnit === 'usdt') {
          setQuantity(floorToDecimals(usableUsdt, 2));
        } else {
          const q = usableUsdt / effPrice;
          setQuantity(floorToDecimals(q, qtyDecimals));
        }
      } else {
        const q = availableBase * (pct / 100);
        if (amountUnit === 'usdt') {
          setQuantity(floorToDecimals(q * effPrice, 2));
        } else {
          setQuantity(floorToDecimals(q, qtyDecimals));
        }
      }
    } else {
      // Leave small buffer so initialMargin + 0.05% fee fits inside availableUsdt
      const usableMargin = availableUsdt * (pct / 100);
      const factor = 1 / leverage + 0.00055;
      const maxNotional = factor > 0 ? usableMargin / factor : 0;
      if (amountUnit === 'margin') {
        setQuantity(floorToDecimals(maxNotional / leverage, 2));
      } else if (amountUnit === 'usdt') {
        setQuantity(floorToDecimals(maxNotional, 2));
      } else {
        const q = maxNotional / effPrice;
        setQuantity(floorToDecimals(q, qtyDecimals));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      openAuthModal('login');
      return;
    }

    if (numQty <= 0) {
      showToast('Укажите количество больше 0', 'warning');
      return;
    }
    if (orderType === 'Limit' && (!Number(price) || Number(price) <= 0)) {
      showToast('Укажите корректную цену лимитного ордера', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      const tpVal = useTpSl && takeProfit ? Number(takeProfit) : null;
      const slVal = useTpSl && stopLoss ? Number(stopLoss) : null;

      if (mode === 'spot') {
        await endpoints.placeSpotOrder({
          symbol: selectedSymbol,
          orderType,
          marketType: 'Spot',
          side,
          quantity: numQty,
          price: orderType === 'Limit' ? Number(price) : null,
          takeProfit: tpVal,
          stopLoss: slVal,
        });
        showToast(
          orderType === 'Market'
            ? `Спотовый ордер (${side === 'Buy' ? 'Покупка' : 'Продажа'} ${baseAsset}) исполнен!`
            : `Лимитный ордер (${side === 'Buy' ? 'Покупка' : 'Продажа'} ${baseAsset}) выставлен!`,
          'success'
        );
      } else {
        await endpoints.openPosition({
          symbol: selectedSymbol,
          orderType,
          marketType: 'Futures',
          side: direction === 'Long' ? 'Buy' : 'Sell',
          direction,
          leverage,
          quantity: numQty,
          price: orderType === 'Limit' ? Number(price) : null,
          takeProfit: tpVal,
          stopLoss: slVal,
        });
        showToast(
          orderType === 'Market'
            ? `Открыта фьючерсная позиция ${direction} ${leverage}x (${selectedSymbol})!`
            : `Выставлен лимитный фьючерсный ордер ${direction} ${leverage}x!`,
          'success'
        );
      }

      setQuantity('');
      setSliderPct(0);
      await fetchAllUserTradingData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Не удалось разместить ордер', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isBuyOrLong = mode === 'spot' ? side === 'Buy' : direction === 'Long';

  return (
    <div className="flex flex-col h-full bg-bg-card p-3 select-none text-xs">
      {/* Margin Mode & Leverage Header (Futures) or Spot Header */}
      {mode === 'futures' ? (
        <div className="mb-3 p-2.5 bg-bg-secondary rounded-lg border border-border space-y-2">
          <div className="flex items-center justify-between">
            <span className="px-2 py-0.5 rounded bg-bg-panel border border-border text-[10px] font-bold text-text-primary">
              Изолированная
            </span>
            <span className="text-xs font-extrabold text-accent-gold font-mono">
              Плечо {leverage}x
            </span>
          </div>
          <div className="grid grid-cols-6 gap-1">
            {[1, 5, 10, 20, 35, 50].map((lev) => (
              <button
                key={lev}
                type="button"
                onClick={() => setLeverage(lev)}
                className={`py-0.5 rounded text-[10px] font-mono font-semibold transition-colors ${
                  leverage === lev
                    ? 'bg-accent-gold text-bg-primary font-bold'
                    : 'bg-bg-panel text-text-secondary hover:text-text-primary border border-border'
                }`}
              >
                {lev}x
              </button>
            ))}
          </div>
          <input
            type="range"
            min="1"
            max={currentPair?.maxLeverage ?? 50}
            value={leverage}
            onChange={(e) => setLeverage(Number(e.target.value))}
            className="w-full h-1 accent-accent-gold cursor-pointer"
          />
        </div>
      ) : (
        <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-border text-[11px]">
          <span className="font-bold text-text-primary">Спотовая торговля</span>
          <span className="text-text-muted font-mono">Комиссия 0.10%</span>
        </div>
      )}

      {/* Side Toggle (Buy/Sell or Long/Short) */}
      <div className="grid grid-cols-2 gap-1.5 p-1 bg-bg-secondary rounded-lg border border-border mb-3">
        {mode === 'spot' ? (
          <>
            <button
              type="button"
              onClick={() => setSide('Buy')}
              className={`py-1.5 rounded-md font-bold text-xs transition-all ${
                side === 'Buy'
                  ? 'bg-trade-buy text-white shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Купить {baseAsset}
            </button>
            <button
              type="button"
              onClick={() => setSide('Sell')}
              className={`py-1.5 rounded-md font-bold text-xs transition-all ${
                side === 'Sell'
                  ? 'bg-trade-sell text-white shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Продать {baseAsset}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setDirection('Long')}
              className={`py-1.5 rounded-md font-bold text-xs transition-all ${
                direction === 'Long'
                  ? 'bg-trade-buy text-white shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Открыть Long
            </button>
            <button
              type="button"
              onClick={() => setDirection('Short')}
              className={`py-1.5 rounded-md font-bold text-xs transition-all ${
                direction === 'Short'
                  ? 'bg-trade-sell text-white shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Открыть Short
            </button>
          </>
        )}
      </div>

      {/* Order Type Tabs (Market / Limit) */}
      <div className="flex items-center space-x-4 border-b border-border mb-3 text-xs">
        <button
          type="button"
          onClick={() => setOrderType('Market')}
          className={`pb-1.5 font-semibold border-b-2 transition-colors ${
            orderType === 'Market'
              ? 'border-accent-gold text-accent-gold'
              : 'border-transparent text-text-secondary hover:text-text-primary'
          }`}
        >
          Рыночный
        </button>
        <button
          type="button"
          onClick={() => {
            setOrderType('Limit');
            if (!price && currentPrice > 0) setPrice(currentPrice.toFixed(priceDecimals));
          }}
          className={`pb-1.5 font-semibold border-b-2 transition-colors ${
            orderType === 'Limit'
              ? 'border-accent-gold text-accent-gold'
              : 'border-transparent text-text-secondary hover:text-text-primary'
          }`}
        >
          Лимитный
        </button>
      </div>

      {/* Available Balance + Quick Transfer Button */}
      <div className="flex items-center justify-between text-[11px] mb-2.5 tabular-nums">
        <span className="text-text-muted">Доступно</span>
        <div className="flex items-center space-x-1.5">
          <span className="font-mono font-semibold text-text-primary">
            {mode === 'spot' && side === 'Sell'
              ? `${formatPrice(availableBase, qtyDecimals)} ${baseAsset}`
              : `${formatPrice(availableUsdt, 2)} USDT`}
          </span>
          {isAuthenticated && (
            <button
              type="button"
              onClick={() => setQuickTransferOpen(true)}
              className="p-1 rounded bg-bg-panel hover:bg-bg-hover border border-border text-accent-gold transition-colors"
              title="Перевести USDT между Спотом и Фьючерсами"
            >
              <ArrowRightLeft className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {isAuthenticated && mode === 'futures' && availableUsdt <= 0 && (
        <div className="mb-2.5 p-2 rounded-lg bg-accent-gold/10 border border-accent-gold/30 flex items-center justify-between text-[10px]">
          <span className="text-text-primary flex items-center space-x-1">
            <ShieldAlert className="w-3.5 h-3.5 text-accent-gold shrink-0 mr-1" />
            <span>Фьючерсный баланс 0 USDT</span>
          </span>
          <button
            type="button"
            onClick={() => setQuickTransferOpen(true)}
            className="text-accent-gold font-bold hover:underline shrink-0 ml-2"
          >
            Перевести со Спота →
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex-1 flex flex-col justify-between">
        <div className="space-y-2.5">
          {/* Price Input */}
          {orderType === 'Limit' ? (
            <div>
              <div className="flex justify-between text-[10px] text-text-muted mb-1">
                <span>Цена ордера</span>
                <button
                  type="button"
                  onClick={() => currentPrice > 0 && setPrice(currentPrice.toFixed(priceDecimals))}
                  className="text-accent-gold hover:underline font-medium"
                >
                  Рыночная ({formatPrice(currentPrice, priceDecimals)})
                </button>
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-bg-panel border border-border rounded-lg pl-3 pr-14 py-2 text-text-primary font-mono tabular-nums focus:outline-none focus:border-accent-gold"
                  required
                />
                <span className="absolute right-3 top-2 text-text-muted text-[10px] font-semibold">
                  USDT
                </span>
              </div>
            </div>
          ) : (
            <div className="bg-bg-secondary border border-border rounded-lg px-3 py-2 flex items-center justify-between text-[11px] text-text-muted">
              <span>Цена исполнения</span>
              <span className="font-mono text-text-secondary">По лучшей рыночной цене</span>
            </div>
          )}

          {/* Quantity / Dollar Amount Input with Unit Switcher */}
          <div>
            <div className="flex items-center justify-between text-[10px] mb-1.5">
              <span className="text-text-muted font-medium">
                {amountUnit === 'coin'
                  ? 'Количество'
                  : amountUnit === 'margin'
                  ? 'Ваша маржа ($)'
                  : mode === 'futures'
                  ? 'Объём позиции ($)'
                  : 'Сумма сделки ($)'}
              </span>

              {/* Unit Toggle Pills */}
              <div className="inline-flex items-center p-0.5 rounded-md bg-bg-secondary border border-border">
                <button
                  type="button"
                  onClick={() => handleUnitChange('coin')}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                    amountUnit === 'coin'
                      ? 'bg-accent-gold text-bg-primary font-bold'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  В {baseAsset}
                </button>
                {mode === 'futures' && (
                  <button
                    type="button"
                    onClick={() => handleUnitChange('margin')}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                      amountUnit === 'margin'
                        ? 'bg-accent-gold text-bg-primary font-bold'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                    title="Указать сумму собственных средств (маржи) в долларах"
                  >
                    Маржа ($)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleUnitChange('usdt')}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                    amountUnit === 'usdt'
                      ? 'bg-accent-gold text-bg-primary font-bold'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                  title={
                    mode === 'futures'
                      ? 'Указать полный объём позиции с учётом плеча в долларах'
                      : 'Указать сумму покупки/продажи в долларах (USDT)'
                  }
                >
                  {mode === 'futures' ? 'Объём ($)' : 'В USDT ($)'}
                </button>
              </div>
            </div>

            <div className="relative">
              <input
                type="number"
                step="any"
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  setSliderPct(0);
                }}
                placeholder={
                  amountUnit === 'coin'
                    ? `Мин. ${currentPair?.minQty ?? 0.0001} ${baseAsset}`
                    : amountUnit === 'margin'
                    ? `Сумма маржи в $ (плечо ${leverage}x)`
                    : `Сумма в долларах (USDT)`
                }
                className="w-full bg-bg-panel border border-border rounded-lg pl-3 pr-16 py-2 text-text-primary font-mono tabular-nums focus:outline-none focus:border-accent-gold"
                required
              />
              <span className="absolute right-3 top-2 text-accent-gold text-[10px] font-bold">
                {amountUnit === 'coin' ? baseAsset : 'USDT'}
              </span>
            </div>

            {/* Live Conversion Subtitle */}
            <div className="flex justify-between items-center text-[10px] text-text-muted mt-1 font-mono tabular-nums">
              {amountUnit === 'coin' ? (
                <>
                  <span>Экв. в долларах:</span>
                  <span className="text-text-secondary">
                    ≈ ${formatPrice(notional, 2)} USDT
                  </span>
                </>
              ) : amountUnit === 'margin' ? (
                <>
                  <span>С плечом {leverage}x:</span>
                  <span className="text-text-secondary">
                    ≈ ${formatPrice(notional, 2)} ({formatPrice(numQty, Math.max(qtyDecimals, 5))} {baseAsset})
                  </span>
                </>
              ) : (
                <>
                  <span>Кол-во монет:</span>
                  <span className="text-text-secondary">
                    ≈ {formatPrice(numQty, Math.max(qtyDecimals, 5))} {baseAsset}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Quick % Buttons */}
          <div className="grid grid-cols-4 gap-1.5">
            {[25, 50, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => handlePercentageClick(pct)}
                className={`py-1 rounded-md text-[10px] font-mono font-semibold border transition-colors ${
                  sliderPct === pct
                    ? 'bg-accent-gold/15 border-accent-gold text-accent-gold'
                    : 'bg-bg-panel hover:bg-bg-hover border-border text-text-secondary hover:text-text-primary'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>

          {/* TP / SL Toggle */}
          <div className="pt-1">
            <label className="inline-flex items-center space-x-2 cursor-pointer text-[11px] text-text-secondary hover:text-text-primary">
              <input
                type="checkbox"
                checked={useTpSl}
                onChange={(e) => setUseTpSl(e.target.checked)}
                className="rounded border-border bg-bg-panel accent-accent-gold"
              />
              <span>Take Profit / Stop Loss</span>
            </label>

            {useTpSl && (
              <div className="grid grid-cols-2 gap-2 mt-2 p-2 bg-bg-secondary rounded-lg border border-border">
                <div>
                  <label className="block text-[10px] text-trade-buy mb-1 font-medium">
                    Take Profit (USDT)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={takeProfit}
                    onChange={(e) => setTakeProfit(e.target.value)}
                    placeholder="Цена TP"
                    className="w-full bg-bg-panel border border-border rounded px-2 py-1.5 text-text-primary font-mono tabular-nums text-[11px] focus:outline-none focus:border-trade-buy"
                  />
                  {tpSlPreview.estTpPnl !== null && (
                    <div
                      className={`text-[9px] font-mono mt-0.5 ${
                        tpSlPreview.estTpPnl >= 0 ? 'text-trade-buy' : 'text-trade-sell'
                      }`}
                    >
                      PnL: {tpSlPreview.estTpPnl >= 0 ? '+' : ''}
                      {formatPrice(tpSlPreview.estTpPnl, 2)}$
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] text-trade-sell mb-1 font-medium">
                    Stop Loss (USDT)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={stopLoss}
                    onChange={(e) => setStopLoss(e.target.value)}
                    placeholder="Цена SL"
                    className="w-full bg-bg-panel border border-border rounded px-2 py-1.5 text-text-primary font-mono tabular-nums text-[11px] focus:outline-none focus:border-trade-sell"
                  />
                  {tpSlPreview.estSlPnl !== null && (
                    <div
                      className={`text-[9px] font-mono mt-0.5 ${
                        tpSlPreview.estSlPnl >= 0 ? 'text-trade-buy' : 'text-trade-sell'
                      }`}
                    >
                      PnL: {tpSlPreview.estSlPnl >= 0 ? '+' : ''}
                      {formatPrice(tpSlPreview.estSlPnl, 2)}$
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Financial Calculation Summary */}
          <div className="p-2.5 rounded-lg bg-bg-secondary border border-border space-y-1 text-[11px] tabular-nums">
            <div className="flex justify-between">
              <span className="text-text-muted">Размер в монетах</span>
              <span className="font-mono text-text-primary font-medium">
                {formatPrice(numQty, Math.max(qtyDecimals, amountUnit === 'coin' ? qtyDecimals : 5))} {baseAsset}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Стоимость ордера</span>
              <span className="font-mono text-text-primary font-medium">
                {formatPrice(notional, 2)} USDT
              </span>
            </div>
            {mode === 'futures' && (
              <>
                <div className="flex justify-between">
                  <span className="text-text-muted">Начальная маржа</span>
                  <span className="font-mono text-accent-gold font-semibold">
                    {formatPrice(initialMargin, 2)} USDT
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Ориент. ликвидация</span>
                  <span className="font-mono text-trade-sell font-semibold">
                    {estLiqPrice > 0 ? `$${formatPrice(estLiqPrice, priceDecimals)}` : '—'}
                  </span>
                </div>
              </>
            )}
            <div className="flex justify-between">
              <span className="text-text-muted">
                Комиссия ({mode === 'futures' ? '0.05%' : '0.10%'})
              </span>
              <span className="font-mono text-text-secondary">
                {formatPrice(fee, 4)} USDT
              </span>
            </div>
          </div>
        </div>

        {/* Submit / Auth CTA */}
        <div className="pt-3">
          {isAuthenticated ? (
            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider text-white transition-all disabled:opacity-50 ${
                isBuyOrLong
                  ? 'bg-trade-buy hover:bg-trade-buy-hover'
                  : 'bg-trade-sell hover:bg-trade-sell-hover'
              }`}
            >
              {isSubmitting
                ? 'Отправка ордера...'
                : mode === 'spot'
                ? `${side === 'Buy' ? 'Купить' : 'Продать'} ${baseAsset}`
                : `${direction === 'Long' ? 'Открыть Long' : 'Открыть Short'} (${leverage}x)`}
            </button>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="w-full py-2.5 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold text-xs uppercase tracking-wider transition-colors"
              >
                Регистрация (+25 000 USDT)
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="w-full py-2 rounded-lg bg-bg-panel hover:bg-bg-hover border border-border text-text-primary font-semibold text-xs transition-colors"
              >
                Войти в аккаунт
              </button>
            </div>
          )}
        </div>
      </form>
    </div>
  );
};
