import React, { useState, useEffect } from 'react';
import { useTradeStore } from '../../store/useTradeStore';
import { useMarketStore } from '../../store/useMarketStore';
import { useAuthStore } from '../../store/useAuthStore';
import {
  formatPrice,
  formatPercent,
  formatDateTime,
  formatQty,
} from '../../utils/formatters';
import { CoinBadge } from '../common/CoinBadge';
import { X, Edit2 } from 'lucide-react';

interface PositionsAndOrdersProps {
  mode: 'spot' | 'futures';
}

type BottomTab =
  | 'positions'
  | 'openOrders'
  | 'positionHistory'
  | 'orderHistory'
  | 'tradeHistory';

export const PositionsAndOrders: React.FC<PositionsAndOrdersProps> = ({ mode }) => {
  const {
    positions,
    positionHistory,
    openOrders,
    orderHistory,
    tradeHistory,
    cancelOrder,
    closePosition,
    editTpSl,
    fetchOrderHistory,
    fetchPositionHistory,
  } = useTradeStore();
  const { tickers, selectedSymbol, setSelectedSymbol } = useMarketStore();
  const { isAuthenticated, openAuthModal } = useAuthStore();

  const [activeTab, setActiveTab] = useState<BottomTab>(
    mode === 'futures' ? 'positions' : 'openOrders'
  );
  const [onlyCurrentPair, setOnlyCurrentPair] = useState(false);

  useEffect(() => {
    setActiveTab(mode === 'futures' ? 'positions' : 'openOrders');
  }, [mode]);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeTab === 'orderHistory') fetchOrderHistory();
    if (activeTab === 'positionHistory') fetchPositionHistory();
  }, [activeTab, isAuthenticated]);

  // TP/SL Modal
  const [editingPos, setEditingPos] = useState<any | null>(null);
  const [editTp, setEditTp] = useState('');
  const [editSl, setEditSl] = useState('');

  // Partial/Full Close Modal
  const [closingPos, setClosingPos] = useState<any | null>(null);
  const [closeQty, setCloseQty] = useState('');

  const handleOpenTpSl = (pos: any) => {
    setEditingPos(pos);
    setEditTp(pos.takeProfit ? pos.takeProfit.toString() : '');
    setEditSl(pos.stopLoss ? pos.stopLoss.toString() : '');
  };

  const handleSaveTpSl = async () => {
    if (!editingPos) return;
    await editTpSl(
      editingPos.id,
      editTp ? Number(editTp) : undefined,
      editSl ? Number(editSl) : undefined
    );
    setEditingPos(null);
  };

  const handleOpenCloseModal = (pos: any) => {
    setClosingPos(pos);
    setCloseQty(pos.quantity.toString());
  };

  const handleConfirmClose = async () => {
    if (!closingPos) return;
    const q = Number(closeQty);
    if (!q || q <= 0) return;
    const isFull = Math.abs(q - closingPos.quantity) < 1e-8;
    await closePosition(closingPos.id, isFull ? undefined : q);
    setClosingPos(null);
  };

  const handleCancelAllOrders = async () => {
    for (const o of visibleOpenOrders) {
      await cancelOrder(o.id);
    }
  };

  const visiblePositions = onlyCurrentPair
    ? positions.filter((p) => p.symbol === selectedSymbol)
    : positions;
  const visibleOpenOrders = onlyCurrentPair
    ? openOrders.filter((o) => o.symbol === selectedSymbol)
    : openOrders;
  const visiblePosHistory = onlyCurrentPair
    ? positionHistory.filter((p) => p.symbol === selectedSymbol)
    : positionHistory;
  const visibleOrderHistory = onlyCurrentPair
    ? orderHistory.filter((o) => o.symbol === selectedSymbol)
    : orderHistory;
  const visibleTradeHistory = onlyCurrentPair
    ? tradeHistory.filter((t) => t.symbol === selectedSymbol)
    : tradeHistory;

  const tabs: { id: BottomTab; label: string; count?: number }[] = [
    { id: 'positions', label: 'Открытые позиции', count: positions.length },
    { id: 'openOrders', label: 'Открытые ордера', count: openOrders.length },
    { id: 'positionHistory', label: 'История позиций' },
    { id: 'orderHistory', label: 'История ордеров' },
    { id: 'tradeHistory', label: 'История сделок' },
  ];

  const closeReasonBadge = (reason?: string) => {
    switch (reason) {
      case 'Liquidation':
        return (
          <span className="px-1.5 py-0.5 rounded bg-trade-sell/15 text-trade-sell font-bold text-[10px]">
            Ликвидация
          </span>
        );
      case 'TakeProfit':
        return (
          <span className="px-1.5 py-0.5 rounded bg-trade-buy/15 text-trade-buy font-bold text-[10px]">
            Take Profit
          </span>
        );
      case 'StopLoss':
        return (
          <span className="px-1.5 py-0.5 rounded bg-accent-gold/15 text-accent-gold font-bold text-[10px]">
            Stop Loss
          </span>
        );
      default:
        return (
          <span className="px-1.5 py-0.5 rounded bg-bg-panel text-text-secondary font-medium text-[10px]">
            По рынку
          </span>
        );
    }
  };

  return (
    <div className="flex flex-col h-full bg-bg-card select-none text-xs overflow-hidden">
      {/* Header Tabs Bar */}
      <div className="flex items-center justify-between px-3 h-9 border-b border-border bg-bg-secondary shrink-0">
        <div className="flex items-center space-x-4 overflow-x-auto h-full">
          {tabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`relative h-full flex items-center space-x-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'text-accent-gold'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                      active
                        ? 'bg-accent-gold/20 text-accent-gold'
                        : 'bg-bg-panel text-text-muted'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent-gold rounded-t" />
                )}
              </button>
            );
          })}
        </div>

        <div className="hidden sm:flex items-center space-x-3 shrink-0">
          <label className="flex items-center space-x-1.5 text-[11px] text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={onlyCurrentPair}
              onChange={(e) => setOnlyCurrentPair(e.target.checked)}
              className="rounded border-border bg-bg-panel accent-accent-gold"
            />
            <span>Только {selectedSymbol}</span>
          </label>

          {activeTab === 'openOrders' && visibleOpenOrders.length > 1 && (
            <button
              onClick={handleCancelAllOrders}
              className="px-2 py-0.5 rounded bg-trade-sell/12 hover:bg-trade-sell/20 text-trade-sell text-[10px] font-bold transition-colors"
            >
              Отменить все
            </button>
          )}
        </div>
      </div>

      {/* Main Table Viewport */}
      <div className="flex-1 overflow-auto tabular-nums">
        {!isAuthenticated ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-4">
            <p className="text-xs text-text-secondary mb-2.5">
              Войдите или создайте демо-счёт, чтобы отслеживать позиции, лимитные ордера и историю сделок
            </p>
            <div className="flex items-center space-x-2">
              <button
                onClick={() => openAuthModal('login')}
                className="px-3.5 py-1.5 rounded-lg bg-bg-panel hover:bg-bg-hover border border-border text-text-primary font-semibold text-xs"
              >
                Войти
              </button>
              <button
                onClick={() => openAuthModal('register')}
                className="px-3.5 py-1.5 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold text-xs"
              >
                Регистрация (+25 000 $)
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* 1. OPEN POSITIONS */}
            {activeTab === 'positions' && (
              <table className="w-full text-left min-w-[820px]">
                <thead>
                  <tr className="border-b border-border text-[10px] text-text-muted uppercase bg-bg-secondary/40">
                    <th className="py-2 px-3">Контракт</th>
                    <th className="py-2 px-3">Размер</th>
                    <th className="py-2 px-3">Цена входа</th>
                    <th className="py-2 px-3">Марк. цена</th>
                    <th className="py-2 px-3">Цена ликв.</th>
                    <th className="py-2 px-3">Маржа</th>
                    <th className="py-2 px-3">Нереализ. PnL (ROE)</th>
                    <th className="py-2 px-3">TP / SL</th>
                    <th className="py-2 px-3 text-right">Управление</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 text-[11px] font-mono">
                  {visiblePositions.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-10 text-text-muted font-sans">
                        Нет открытых фьючерсных позиций
                      </td>
                    </tr>
                  ) : (
                    visiblePositions.map((pos) => {
                      const markPrice = tickers[pos.symbol]?.lastPrice ?? pos.markPrice;
                      const notional = pos.quantity * markPrice;
                      const entryNotional = pos.quantity * pos.entryPrice;
                      const livePnl =
                        pos.direction === 'Long'
                          ? notional - entryNotional
                          : entryNotional - notional;
                      const liveRoe =
                        pos.initialMargin > 0 ? (livePnl / pos.initialMargin) * 100 : 0;
                      const isProfit = livePnl >= 0;

                      return (
                        <tr key={pos.id} className="hover:bg-bg-hover/70 transition-colors">
                          <td
                            onClick={() => setSelectedSymbol(pos.symbol)}
                            className="py-2 px-3 font-sans font-bold text-text-primary cursor-pointer"
                          >
                            <div className="flex items-center space-x-2">
                              <CoinBadge symbol={pos.symbol} size="xs" />
                              <span>{pos.symbol}</span>
                              <span
                                className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                  pos.direction === 'Long'
                                    ? 'bg-trade-buy/15 text-trade-buy'
                                    : 'bg-trade-sell/15 text-trade-sell'
                                }`}
                              >
                                {pos.direction} {pos.leverage}x
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-3 text-text-primary">{formatQty(pos.quantity)}</td>
                          <td className="py-2 px-3 text-text-primary">${formatPrice(pos.entryPrice)}</td>
                          <td className="py-2 px-3 text-text-primary">${formatPrice(markPrice)}</td>
                          <td className="py-2 px-3 text-trade-sell font-semibold">
                            ${formatPrice(pos.liquidationPrice)}
                          </td>
                          <td className="py-2 px-3 text-text-secondary">
                            {formatPrice(pos.initialMargin, 2)} USDT
                          </td>
                          <td
                            className={`py-2 px-3 font-bold ${
                              isProfit ? 'text-trade-buy' : 'text-trade-sell'
                            }`}
                          >
                            {isProfit ? '+' : ''}
                            {formatPrice(livePnl, 2)} USDT ({formatPercent(liveRoe)})
                          </td>
                          <td className="py-2 px-3 text-text-secondary">
                            <div className="flex items-center space-x-1.5">
                              <span>
                                <span className="text-trade-buy">
                                  {pos.takeProfit ? formatPrice(pos.takeProfit) : '—'}
                                </span>{' '}
                                /{' '}
                                <span className="text-trade-sell">
                                  {pos.stopLoss ? formatPrice(pos.stopLoss) : '—'}
                                </span>
                              </span>
                              <button
                                onClick={() => handleOpenTpSl(pos)}
                                className="p-1 rounded hover:bg-bg-panel text-text-muted hover:text-accent-gold"
                                title="Изменить TP / SL"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-sans space-x-1.5">
                            <button
                              onClick={() => handleOpenCloseModal(pos)}
                              className="px-2.5 py-1 rounded bg-bg-panel hover:bg-accent-gold hover:text-bg-primary border border-border text-text-primary text-[10px] font-semibold transition-colors"
                            >
                              Частично
                            </button>
                            <button
                              onClick={() => closePosition(pos.id)}
                              className="px-2.5 py-1 rounded bg-trade-sell/15 hover:bg-trade-sell hover:text-white border border-trade-sell/30 text-trade-sell text-[10px] font-bold transition-colors"
                            >
                              Закрыть 100%
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}

            {/* 2. OPEN ORDERS */}
            {activeTab === 'openOrders' && (
              <table className="w-full text-left min-w-[780px]">
                <thead>
                  <tr className="border-b border-border text-[10px] text-text-muted uppercase bg-bg-secondary/40">
                    <th className="py-2 px-3">Время</th>
                    <th className="py-2 px-3">Пара</th>
                    <th className="py-2 px-3">Рынок</th>
                    <th className="py-2 px-3">Направление</th>
                    <th className="py-2 px-3">Цена лимита</th>
                    <th className="py-2 px-3">Количество</th>
                    <th className="py-2 px-3">TP / SL</th>
                    <th className="py-2 px-3 text-right">Действие</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 text-[11px] font-mono">
                  {visibleOpenOrders.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-10 text-text-muted font-sans">
                        Нет активных лимитных ордеров
                      </td>
                    </tr>
                  ) : (
                    visibleOpenOrders.map((ord) => (
                      <tr key={ord.id} className="hover:bg-bg-hover/70 transition-colors">
                        <td className="py-2 px-3 text-text-muted">{formatDateTime(ord.createdAt)}</td>
                        <td
                          onClick={() => setSelectedSymbol(ord.symbol)}
                          className="py-2 px-3 font-sans font-bold text-text-primary cursor-pointer"
                        >
                          {ord.symbol}
                        </td>
                        <td className="py-2 px-3 font-sans text-text-secondary">
                          {ord.marketType === 'Futures'
                            ? `Фьючерс ${ord.leverage ?? 10}x`
                            : 'Спот'}
                        </td>
                        <td
                          className={`py-2 px-3 font-sans font-bold ${
                            ord.side === 'Buy' ? 'text-trade-buy' : 'text-trade-sell'
                          }`}
                        >
                          {ord.direction || (ord.side === 'Buy' ? 'Покупка' : 'Продажа')}
                        </td>
                        <td className="py-2 px-3 text-text-primary font-semibold">
                          ${formatPrice(ord.price)}
                        </td>
                        <td className="py-2 px-3 text-text-primary">{formatQty(ord.quantity)}</td>
                        <td className="py-2 px-3 text-text-muted">
                          {ord.takeProfit ? formatPrice(ord.takeProfit) : '—'} /{' '}
                          {ord.stopLoss ? formatPrice(ord.stopLoss) : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-sans">
                          <button
                            onClick={() => cancelOrder(ord.id)}
                            className="px-2.5 py-1 rounded bg-bg-panel hover:bg-trade-sell hover:text-white border border-border text-text-secondary text-[10px] font-semibold transition-colors"
                          >
                            Отменить
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {/* 3. POSITION HISTORY */}
            {activeTab === 'positionHistory' && (
              <table className="w-full text-left min-w-[800px]">
                <thead>
                  <tr className="border-b border-border text-[10px] text-text-muted uppercase bg-bg-secondary/40">
                    <th className="py-2 px-3">Закрыта</th>
                    <th className="py-2 px-3">Контракт</th>
                    <th className="py-2 px-3">Объём</th>
                    <th className="py-2 px-3">Цена входа</th>
                    <th className="py-2 px-3">Цена закрытия</th>
                    <th className="py-2 px-3">Реализ. PnL</th>
                    <th className="py-2 px-3">Причина</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 text-[11px] font-mono">
                  {visiblePosHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-text-muted font-sans">
                        История закрытых позиций пуста
                      </td>
                    </tr>
                  ) : (
                    visiblePosHistory.map((pos) => {
                      const pnl = pos.realizedPnl ?? 0;
                      return (
                        <tr key={pos.id} className="hover:bg-bg-hover/70">
                          <td className="py-2 px-3 text-text-muted">
                            {formatDateTime(pos.closedAt || pos.openedAt)}
                          </td>
                          <td className="py-2 px-3 font-sans font-bold text-text-primary">
                            <span
                              className={`mr-1.5 text-[10px] px-1.5 py-0.2 rounded ${
                                pos.direction === 'Long'
                                  ? 'bg-trade-buy/15 text-trade-buy'
                                  : 'bg-trade-sell/15 text-trade-sell'
                              }`}
                            >
                              {pos.direction} {pos.leverage}x
                            </span>
                            {pos.symbol}
                          </td>
                          <td className="py-2 px-3 text-text-primary">{formatQty(pos.quantity)}</td>
                          <td className="py-2 px-3 text-text-secondary">
                            ${formatPrice(pos.entryPrice)}
                          </td>
                          <td className="py-2 px-3 text-text-primary">
                            ${formatPrice(pos.closePrice ?? pos.markPrice)}
                          </td>
                          <td
                            className={`py-2 px-3 font-bold ${
                              pnl >= 0 ? 'text-trade-buy' : 'text-trade-sell'
                            }`}
                          >
                            {pnl >= 0 ? '+' : ''}
                            {formatPrice(pnl, 2)} USDT
                          </td>
                          <td className="py-2 px-3 font-sans">
                            {closeReasonBadge(pos.closeReason)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}

            {/* 4. ORDER HISTORY */}
            {activeTab === 'orderHistory' && (
              <table className="w-full text-left min-w-[780px]">
                <thead>
                  <tr className="border-b border-border text-[10px] text-text-muted uppercase bg-bg-secondary/40">
                    <th className="py-2 px-3">Дата</th>
                    <th className="py-2 px-3">Пара</th>
                    <th className="py-2 px-3">Рынок / Тип</th>
                    <th className="py-2 px-3">Сторона</th>
                    <th className="py-2 px-3">Ср. цена</th>
                    <th className="py-2 px-3">Исполнено</th>
                    <th className="py-2 px-3">Комиссия</th>
                    <th className="py-2 px-3">Статус</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 text-[11px] font-mono">
                  {visibleOrderHistory.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-10 text-text-muted font-sans">
                        История ордеров пуста
                      </td>
                    </tr>
                  ) : (
                    visibleOrderHistory.map((ord) => (
                      <tr key={ord.id} className="hover:bg-bg-hover/70">
                        <td className="py-2 px-3 text-text-muted">{formatDateTime(ord.createdAt)}</td>
                        <td className="py-2 px-3 font-sans font-bold text-text-primary">
                          {ord.symbol}
                        </td>
                        <td className="py-2 px-3 font-sans text-text-secondary">
                          {ord.marketType === 'Futures' ? 'Фьючерсы' : 'Спот'} ·{' '}
                          {ord.orderType === 'Market' ? 'Рыночный' : 'Лимитный'}
                        </td>
                        <td
                          className={`py-2 px-3 font-sans font-bold ${
                            ord.side === 'Buy' ? 'text-trade-buy' : 'text-trade-sell'
                          }`}
                        >
                          {ord.direction || (ord.side === 'Buy' ? 'Покупка' : 'Продажа')}
                        </td>
                        <td className="py-2 px-3 text-text-primary">
                          ${formatPrice(ord.avgFillPrice ?? ord.price)}
                        </td>
                        <td className="py-2 px-3 text-text-primary">
                          {formatQty(ord.filledQuantity)} / {formatQty(ord.quantity)}
                        </td>
                        <td className="py-2 px-3 text-text-muted">
                          {formatPrice(ord.commission, 4)} USDT
                        </td>
                        <td className="py-2 px-3 font-sans">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              ord.status === 'Filled'
                                ? 'bg-trade-buy/15 text-trade-buy'
                                : ord.status === 'Cancelled'
                                ? 'bg-bg-panel text-text-muted'
                                : 'bg-accent-gold/15 text-accent-gold'
                            }`}
                          >
                            {ord.status === 'Filled'
                              ? 'Исполнен'
                              : ord.status === 'Cancelled'
                              ? 'Отменён'
                              : 'Открыт'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {/* 5. TRADE HISTORY */}
            {activeTab === 'tradeHistory' && (
              <table className="w-full text-left min-w-[800px]">
                <thead>
                  <tr className="border-b border-border text-[10px] text-text-muted uppercase bg-bg-secondary/40">
                    <th className="py-2 px-3">Время</th>
                    <th className="py-2 px-3">Пара</th>
                    <th className="py-2 px-3">Рынок</th>
                    <th className="py-2 px-3">Сторона</th>
                    <th className="py-2 px-3">Цена</th>
                    <th className="py-2 px-3">Количество</th>
                    <th className="py-2 px-3">Сумма (USDT)</th>
                    <th className="py-2 px-3">Комиссия</th>
                    <th className="py-2 px-3">Реализ. PnL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 text-[11px] font-mono">
                  {visibleTradeHistory.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-10 text-text-muted font-sans">
                        Сделок пока не совершено
                      </td>
                    </tr>
                  ) : (
                    visibleTradeHistory.map((t) => (
                      <tr key={t.id} className="hover:bg-bg-hover/70">
                        <td className="py-2 px-3 text-text-muted">{formatDateTime(t.createdAt)}</td>
                        <td className="py-2 px-3 font-sans font-bold text-text-primary">
                          {t.symbol}
                        </td>
                        <td className="py-2 px-3 font-sans text-text-secondary">
                          {t.marketType === 'Futures' ? 'Фьючерсы' : 'Спот'}
                        </td>
                        <td
                          className={`py-2 px-3 font-sans font-bold ${
                            t.side === 'Buy' ? 'text-trade-buy' : 'text-trade-sell'
                          }`}
                        >
                          {t.direction || (t.side === 'Buy' ? 'Покупка' : 'Продажа')}
                        </td>
                        <td className="py-2 px-3 text-text-primary">${formatPrice(t.price)}</td>
                        <td className="py-2 px-3 text-text-primary">{formatQty(t.quantity)}</td>
                        <td className="py-2 px-3 text-text-primary font-medium">
                          ${formatPrice(t.total, 2)}
                        </td>
                        <td className="py-2 px-3 text-text-muted">
                          {formatPrice(t.commission, 4)} USDT
                        </td>
                        <td
                          className={`py-2 px-3 font-bold ${
                            (t.realizedPnl ?? 0) >= 0 ? 'text-trade-buy' : 'text-trade-sell'
                          }`}
                        >
                          {t.realizedPnl !== undefined && t.realizedPnl !== null
                            ? `${t.realizedPnl >= 0 ? '+' : ''}${formatPrice(t.realizedPnl, 2)} USDT`
                            : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      {/* Edit TP / SL Modal */}
      {editingPos && (
        <div className="fixed inset-0 modal-backdrop-overlay bg-black/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-bg-card border border-border rounded-xl w-full max-w-sm p-5 shadow-2xl">
            <div className="flex justify-between items-center mb-3 pb-2.5 border-b border-border">
              <div>
                <h3 className="font-bold text-sm text-text-primary">
                  Настройка TP / SL ({editingPos.symbol})
                </h3>
                <span className="text-[11px] text-text-muted font-mono">
                  Вход: ${formatPrice(editingPos.entryPrice)} · Ликв.: $
                  {formatPrice(editingPos.liquidationPrice)}
                </span>
              </div>
              <button
                onClick={() => setEditingPos(null)}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 mb-4">
              <div>
                <label className="block text-[11px] text-trade-buy mb-1 font-medium">
                  Take Profit (USDT)
                </label>
                <input
                  type="number"
                  step="any"
                  value={editTp}
                  onChange={(e) => setEditTp(e.target.value)}
                  placeholder="Оставьте пустым для снятия"
                  className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-text-primary font-mono tabular-nums focus:outline-none focus:border-trade-buy"
                />
              </div>
              <div>
                <label className="block text-[11px] text-trade-sell mb-1 font-medium">
                  Stop Loss (USDT)
                </label>
                <input
                  type="number"
                  step="any"
                  value={editSl}
                  onChange={(e) => setEditSl(e.target.value)}
                  placeholder="Оставьте пустым для снятия"
                  className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-text-primary font-mono tabular-nums focus:outline-none focus:border-trade-sell"
                />
              </div>
            </div>

            <div className="flex space-x-2">
              <button
                onClick={() => setEditingPos(null)}
                className="flex-1 py-2 rounded-lg bg-bg-panel hover:bg-bg-hover text-text-secondary font-semibold border border-border"
              >
                Отмена
              </button>
              <button
                onClick={handleSaveTpSl}
                className="flex-1 py-2 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold"
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Partial / Full Close Modal */}
      {closingPos && (
        <div className="fixed inset-0 modal-backdrop-overlay bg-black/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-bg-card border border-border rounded-xl w-full max-w-sm p-5 shadow-2xl">
            <div className="flex justify-between items-center mb-3 pb-2.5 border-b border-border">
              <div>
                <h3 className="font-bold text-sm text-text-primary">
                  Закрытие позиции {closingPos.symbol}
                </h3>
                <span className="text-[11px] text-text-muted font-mono">
                  Доступный объём: {closingPos.quantity}
                </span>
              </div>
              <button
                onClick={() => setClosingPos(null)}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 mb-4">
              <div>
                <label className="block text-[11px] text-text-secondary mb-1">
                  Количество для закрытия по рынку
                </label>
                <input
                  type="number"
                  step="any"
                  value={closeQty}
                  onChange={(e) => setCloseQty(e.target.value)}
                  className="w-full bg-bg-panel border border-border rounded-lg px-3 py-2 text-text-primary font-mono tabular-nums focus:outline-none focus:border-accent-gold"
                />
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() =>
                      setCloseQty(((closingPos.quantity * pct) / 100).toFixed(6).replace(/\.?0+$/, ''))
                    }
                    className="py-1 rounded bg-bg-panel hover:bg-bg-hover border border-border text-[10px] font-mono font-semibold text-text-secondary hover:text-text-primary"
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <div className="flex space-x-2">
              <button
                onClick={() => setClosingPos(null)}
                className="flex-1 py-2 rounded-lg bg-bg-panel hover:bg-bg-hover text-text-secondary font-semibold border border-border"
              >
                Отмена
              </button>
              <button
                onClick={handleConfirmClose}
                className="flex-1 py-2 rounded-lg bg-trade-sell hover:bg-trade-sell-hover text-white font-bold"
              >
                Закрыть по рынку
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
