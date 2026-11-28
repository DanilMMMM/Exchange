import React, { useState, useMemo, useEffect } from 'react';
import { useMarketStore } from '../../store/useMarketStore';
import { formatPrice, formatQty, getSmartPriceDecimals } from '../../utils/formatters';
import { ArrowUp, ArrowDown } from 'lucide-react';

interface OrderBookProps {
  onSelectPrice?: (price: number) => void;
}

export const OrderBook: React.FC<OrderBookProps> = ({ onSelectPrice }) => {
  const { orderBook, tickers, selectedSymbol, pairs, lastDirection } = useMarketStore();
  const ticker = tickers[selectedSymbol];
  const currentPair = pairs.find((p) => p.symbol === selectedSymbol);

  const [viewMode, setViewMode] = useState<'both' | 'bids' | 'asks'>('both');

  // Dynamic tick options scaled to coin price
  const basePrice = ticker?.lastPrice || orderBook?.lastPrice || 100;
  const tickOptions = useMemo(() => {
    const d = getSmartPriceDecimals(basePrice);
    const unit = Math.pow(10, -d);
    return [unit, unit * 10, unit * 50, unit * 100];
  }, [selectedSymbol, Math.floor(Math.log10(Math.max(0.00000001, basePrice)))]);

  const [tickSize, setTickSize] = useState<number>(tickOptions[0]);

  useEffect(() => {
    setTickSize(tickOptions[0]);
  }, [selectedSymbol, tickOptions]);

  const rawBids = orderBook?.bids || [];
  const rawAsks = orderBook?.asks || [];

  const priceDecimals = useMemo(() => {
    if (tickSize >= 1) return 0;
    return Math.min(8, Math.max(0, Math.round(-Math.log10(tickSize))));
  }, [tickSize]);

  // Group levels by selected tickSize
  const groupedAsks = useMemo(() => {
    const map = new Map<number, number>();
    rawAsks.forEach((a) => {
      const p = Math.ceil(Number(a.price) / tickSize) * tickSize;
      const key = Number(p.toFixed(8));
      map.set(key, (map.get(key) || 0) + Number(a.quantity));
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([price, quantity]) => ({ price, quantity }));
  }, [rawAsks, tickSize]);

  const groupedBids = useMemo(() => {
    const map = new Map<number, number>();
    rawBids.forEach((b) => {
      const p = Math.floor(Number(b.price) / tickSize) * tickSize;
      const key = Number(p.toFixed(8));
      map.set(key, (map.get(key) || 0) + Number(b.quantity));
    });
    return Array.from(map.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([price, quantity]) => ({ price, quantity }));
  }, [rawBids, tickSize]);

  const rowLimit = viewMode === 'both' ? 14 : 28;

  const displayAsks = useMemo(() => {
    if (viewMode === 'bids') return [];
    let cumulative = 0;
    const sliced = groupedAsks.slice(0, rowLimit).map((a) => {
      cumulative += a.quantity;
      return { ...a, cumulative };
    });
    return sliced.reverse();
  }, [groupedAsks, viewMode, rowLimit]);

  const displayBids = useMemo(() => {
    if (viewMode === 'asks') return [];
    let cumulative = 0;
    return groupedBids.slice(0, rowLimit).map((b) => {
      cumulative += b.quantity;
      return { ...b, cumulative };
    });
  }, [groupedBids, viewMode, rowLimit]);

  const maxAskCum = useMemo(
    () => Math.max(1e-9, ...displayAsks.map((a) => a.cumulative)),
    [displayAsks]
  );
  const maxBidCum = useMemo(
    () => Math.max(1e-9, ...displayBids.map((b) => b.cumulative)),
    [displayBids]
  );

  // Buy vs Sell volume pressure ratio
  const pressure = useMemo(() => {
    const totalBid = groupedBids.slice(0, 15).reduce((s, b) => s + b.quantity, 0);
    const totalAsk = groupedAsks.slice(0, 15).reduce((s, a) => s + a.quantity, 0);
    const sum = totalBid + totalAsk;
    if (sum <= 0) return 50;
    return Math.min(92, Math.max(8, (totalBid / sum) * 100));
  }, [groupedBids, groupedAsks]);

  const spread = useMemo(() => {
    if (groupedAsks.length > 0 && groupedBids.length > 0) {
      return Math.max(0, groupedAsks[0].price - groupedBids[0].price);
    }
    return 0;
  }, [groupedAsks, groupedBids]);

  const isUp = lastDirection ? lastDirection === 'up' : (ticker?.priceChangePercent ?? 0) >= 0;
  const baseSymbol = currentPair?.baseAsset || selectedSymbol.replace(/USDT$/, '');

  return (
    <div className="flex flex-col h-full bg-bg-card select-none text-[11px] tabular-nums overflow-hidden">
      {/* Mode & Grouping Controls */}
      <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-border bg-bg-secondary/60 shrink-0">
        <div className="flex items-center space-x-1">
          <button
            onClick={() => setViewMode('both')}
            title="Покупки и продажи"
            className={`p-1 rounded transition-colors flex flex-col justify-center items-center w-6 h-5 ${
              viewMode === 'both'
                ? 'bg-bg-panel border border-border'
                : 'hover:bg-bg-hover opacity-55'
            }`}
          >
            <span className="w-3 h-1 bg-trade-sell rounded-xs mb-0.5" />
            <span className="w-3 h-1 bg-trade-buy rounded-xs" />
          </button>
          <button
            onClick={() => setViewMode('bids')}
            title="Только покупки"
            className={`p-1 rounded transition-colors flex flex-col justify-center items-center w-6 h-5 ${
              viewMode === 'bids'
                ? 'bg-bg-panel border border-border'
                : 'hover:bg-bg-hover opacity-55'
            }`}
          >
            <span className="w-3 h-2.5 bg-trade-buy rounded-xs" />
          </button>
          <button
            onClick={() => setViewMode('asks')}
            title="Только продажи"
            className={`p-1 rounded transition-colors flex flex-col justify-center items-center w-6 h-5 ${
              viewMode === 'asks'
                ? 'bg-bg-panel border border-border'
                : 'hover:bg-bg-hover opacity-55'
            }`}
          >
            <span className="w-3 h-2.5 bg-trade-sell rounded-xs" />
          </button>
        </div>

        <select
          value={tickSize}
          onChange={(e) => setTickSize(Number(e.target.value))}
          className="bg-bg-panel border border-border rounded px-1.5 py-0.5 text-[10px] font-mono text-text-secondary focus:outline-none focus:border-accent-gold cursor-pointer"
        >
          {tickOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt >= 1 ? opt.toFixed(0) : opt.toFixed(Math.min(8, Math.round(-Math.log10(opt))))}
            </option>
          ))}
        </select>
      </div>

      {/* Column Headers */}
      <div className="grid grid-cols-3 px-2.5 py-1 text-text-muted font-medium border-b border-border/60 text-[10px] shrink-0">
        <div>Цена (USDT)</div>
        <div className="text-right">Кол-во ({baseSymbol})</div>
        <div className="text-right">Сумма</div>
      </div>

      {/* Main Book Rows */}
      <div className="flex-1 flex flex-col overflow-hidden min-h-0">
        {/* Asks (Top half, red) */}
        {viewMode !== 'bids' && (
          <div className="flex-1 flex flex-col justify-end overflow-hidden py-0.5">
            {displayAsks.map((ask, idx) => {
              const depthPct = Math.min(100, (ask.cumulative / maxAskCum) * 100);
              return (
                <div
                  key={`ask-${idx}`}
                  onClick={() => onSelectPrice?.(ask.price)}
                  className="grid grid-cols-3 px-2.5 h-[20px] items-center relative hover:bg-bg-hover cursor-pointer font-mono"
                >
                  <div
                    className="absolute right-0 top-0 bottom-0 bg-trade-sell/14 pointer-events-none transition-all duration-150"
                    style={{ width: `${depthPct}%` }}
                  />
                  <div className="text-trade-sell font-medium z-10">
                    {formatPrice(ask.price, priceDecimals)}
                  </div>
                  <div className="text-right text-text-primary z-10">
                    {formatQty(ask.quantity, currentPair?.precisionQty ?? 4)}
                  </div>
                  <div className="text-right text-text-secondary z-10">
                    {formatQty(ask.cumulative, currentPair?.precisionQty ?? 3)}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Center Mark / Last Price Banner */}
        <div className="px-2.5 py-1.5 bg-bg-secondary border-y border-border flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-1.5">
            <span
              className={`text-sm font-extrabold font-mono flex items-center ${
                isUp ? 'text-trade-buy' : 'text-trade-sell'
              }`}
            >
              {formatPrice(ticker?.lastPrice, currentPair?.precisionPrice)}
              {isUp ? (
                <ArrowUp className="w-3.5 h-3.5 ml-0.5" />
              ) : (
                <ArrowDown className="w-3.5 h-3.5 ml-0.5" />
              )}
            </span>
          </div>
          <div className="text-[10px] text-text-muted font-mono">
            Спред: <span className="text-text-secondary">{formatPrice(spread, priceDecimals)}</span>
          </div>
        </div>

        {/* Bids (Bottom half, green) */}
        {viewMode !== 'asks' && (
          <div className="flex-1 flex flex-col justify-start overflow-hidden py-0.5">
            {displayBids.map((bid, idx) => {
              const depthPct = Math.min(100, (bid.cumulative / maxBidCum) * 100);
              return (
                <div
                  key={`bid-${idx}`}
                  onClick={() => onSelectPrice?.(bid.price)}
                  className="grid grid-cols-3 px-2.5 h-[20px] items-center relative hover:bg-bg-hover cursor-pointer font-mono"
                >
                  <div
                    className="absolute right-0 top-0 bottom-0 bg-trade-buy/14 pointer-events-none transition-all duration-150"
                    style={{ width: `${depthPct}%` }}
                  />
                  <div className="text-trade-buy font-medium z-10">
                    {formatPrice(bid.price, priceDecimals)}
                  </div>
                  <div className="text-right text-text-primary z-10">
                    {formatQty(bid.quantity, currentPair?.precisionQty ?? 4)}
                  </div>
                  <div className="text-right text-text-secondary z-10">
                    {formatQty(bid.cumulative, currentPair?.precisionQty ?? 3)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Buy / Sell Ratio Pressure Bar (Bybit / OKX Signature Feature) */}
      <div className="px-2.5 py-1.5 border-t border-border bg-bg-secondary/70 shrink-0">
        <div className="flex items-center justify-between text-[10px] font-mono mb-1">
          <span className="text-trade-buy font-bold">П {pressure.toFixed(1)}%</span>
          <span className="text-trade-sell font-bold">{(100 - pressure).toFixed(1)}% Пр</span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-trade-sell/35 overflow-hidden flex">
          <div
            className="h-full bg-trade-buy transition-all duration-300"
            style={{ width: `${pressure}%` }}
          />
        </div>
      </div>
    </div>
  );
};
