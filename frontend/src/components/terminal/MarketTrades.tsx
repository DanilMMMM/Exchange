import React from 'react';
import { useMarketStore } from '../../store/useMarketStore';
import { formatPrice, formatQty } from '../../utils/formatters';

export const MarketTrades: React.FC = () => {
  const { marketTrades, selectedSymbol, pairs } = useMarketStore();
  const currentPair = pairs.find((p) => p.symbol === selectedSymbol);
  const baseSymbol = currentPair?.baseAsset || selectedSymbol.replace(/USDT$/, '');

  const formatTime = (ts: number) => {
    const d = new Date(ts * 1000);
    return d.toLocaleTimeString('ru-RU', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  return (
    <div className="flex flex-col h-full bg-bg-card select-none text-[11px] tabular-nums overflow-hidden">
      <div className="grid grid-cols-3 px-2.5 py-1.5 text-text-muted font-medium border-b border-border text-[10px] shrink-0">
        <div>Цена (USDT)</div>
        <div className="text-right">Кол-во ({baseSymbol})</div>
        <div className="text-right">Время</div>
      </div>

      <div className="flex-1 overflow-y-auto py-0.5 font-mono">
        {marketTrades.length === 0 ? (
          <div className="py-10 text-center text-text-muted font-sans text-xs">
            Ожидание рыночных сделок...
          </div>
        ) : (
          marketTrades.slice(0, 40).map((t, idx) => {
            const isBuy = t.side === 'Buy';
            return (
              <div
                key={`${t.time}-${idx}`}
                className="grid grid-cols-3 px-2.5 h-[20px] items-center hover:bg-bg-hover transition-colors"
              >
                <div className={isBuy ? 'text-trade-buy font-medium' : 'text-trade-sell font-medium'}>
                  {formatPrice(t.price, currentPair?.precisionPrice)}
                </div>
                <div className="text-right text-text-primary">
                  {formatQty(t.quantity, currentPair?.precisionQty ?? 4)}
                </div>
                <div className="text-right text-text-muted">{formatTime(t.time)}</div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
