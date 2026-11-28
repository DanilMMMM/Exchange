import React, { useState, useRef, useEffect } from 'react';
import { useMarketStore } from '../../store/useMarketStore';
import {
  formatPrice,
  formatPercent,
  formatCompactUsdt,
  formatQty,
} from '../../utils/formatters';
import { CoinBadge } from '../common/CoinBadge';
import { ChevronDown, Search, Star } from 'lucide-react';

interface MarketHeaderProps {
  mode: 'spot' | 'futures';
}

export const MarketHeader: React.FC<MarketHeaderProps> = ({ mode }) => {
  const {
    pairs,
    tickers,
    selectedSymbol,
    setSelectedSymbol,
    favorites,
    toggleFavorite,
    lastDirection,
  } = useMarketStore();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [dropTab, setDropTab] = useState<'all' | 'fav'>('all');
  const dropRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const currentPair = pairs.find((p) => p.symbol === selectedSymbol);
  const baseAsset = currentPair?.baseAsset || selectedSymbol.replace(/USDT$/, '');
  const ticker = tickers[selectedSymbol];
  const change = ticker?.priceChangePercent ?? 0;
  const isUp = change >= 0;

  const filteredPairs = pairs.filter((p) => {
    const matchesMode = mode === 'spot' ? p.isSpotActive : p.isFuturesActive;
    if (!matchesMode) return false;
    if (dropTab === 'fav' && !favorites.includes(p.symbol)) return false;
    if (!search.trim()) return true;
    return (
      p.symbol.toLowerCase().includes(search.toLowerCase()) ||
      p.baseAsset.toLowerCase().includes(search.toLowerCase())
    );
  });

  return (
    <div className="bg-bg-card border-b border-border select-none shrink-0">
      {/* Compact Favorites Quick Tape */}
      <div className="hidden md:flex items-center space-x-1 px-3 py-1 bg-bg-secondary border-b border-border/70 text-[11px] overflow-x-auto tabular-nums">
        <span className="text-[10px] text-text-muted font-semibold uppercase tracking-wider mr-1.5 flex items-center shrink-0">
          <Star className="w-3 h-3 text-accent-gold fill-accent-gold mr-1" />
          Избранное:
        </span>
        {pairs
          .filter((p) => favorites.includes(p.symbol))
          .slice(0, 10)
          .map((p) => {
            const t = tickers[p.symbol];
            const ch = t?.priceChangePercent ?? 0;
            const active = p.symbol === selectedSymbol;
            return (
              <button
                key={p.symbol}
                onClick={() => setSelectedSymbol(p.symbol)}
                className={`flex items-center space-x-1.5 px-2 py-0.5 rounded transition-colors shrink-0 ${
                  active
                    ? 'bg-bg-panel text-text-primary border border-border'
                    : 'hover:bg-bg-hover text-text-secondary'
                }`}
              >
                <span className="font-semibold text-text-primary">{p.baseAsset}</span>
                <span className={ch >= 0 ? 'text-trade-buy' : 'text-trade-sell'}>
                  {formatPercent(ch)}
                </span>
              </button>
            );
          })}
      </div>

      {/* Main Ticker Stats Bar */}
      <div className="flex items-center justify-between px-3 lg:px-4 h-12 text-xs">
        <div className="flex items-center space-x-5 min-w-0">
          {/* Pair Selector */}
          <div className="relative shrink-0" ref={dropRef}>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => toggleFavorite(selectedSymbol)}
                className="p-1 rounded hover:bg-bg-hover text-text-muted hover:text-accent-gold transition-colors"
                title="Добавить / убрать из избранного"
              >
                <Star
                  className={`w-4 h-4 ${
                    favorites.includes(selectedSymbol)
                      ? 'fill-accent-gold text-accent-gold'
                      : ''
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={() => setDropdownOpen(!dropdownOpen)}
                className="flex items-center space-x-2.5 py-1 px-2 rounded-lg hover:bg-bg-hover transition-colors"
              >
                <CoinBadge symbol={baseAsset} size="md" />
                <div className="text-left leading-tight">
                  <div className="flex items-center space-x-1.5">
                    <span className="font-extrabold text-sm text-text-primary tracking-tight">
                      {baseAsset}
                      <span className="text-text-secondary font-semibold">/USDT</span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-text-secondary transition-transform ${
                        dropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-accent-gold">
                    {mode === 'spot'
                      ? 'Спотовый рынок'
                      : `Бессрочный USDT · до ${currentPair?.maxLeverage ?? 50}x`}
                  </span>
                </div>
              </button>
            </div>

            {/* Pair Selector Popover */}
            {dropdownOpen && (
              <div className="absolute top-full left-0 mt-1.5 w-80 sm:w-96 bg-bg-card border border-border rounded-xl shadow-2xl z-50 overflow-hidden">
                <div className="p-2.5 border-b border-border bg-bg-secondary space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Поиск монеты (BTC, ETH, SOL, TON)..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full bg-bg-panel border border-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent-gold placeholder:text-text-muted"
                      autoFocus
                    />
                  </div>
                  <div className="flex space-x-1">
                    <button
                      type="button"
                      onClick={() => setDropTab('all')}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        dropTab === 'all'
                          ? 'bg-accent-gold text-bg-primary'
                          : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
                      }`}
                    >
                      Все пары ({pairs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDropTab('fav')}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        dropTab === 'fav'
                          ? 'bg-accent-gold text-bg-primary'
                          : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
                      }`}
                    >
                      Избранное ({favorites.length})
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-12 px-3 py-1.5 bg-bg-secondary/60 border-b border-border text-[10px] text-text-muted uppercase">
                  <div className="col-span-5">Пара</div>
                  <div className="col-span-4 text-right">Цена</div>
                  <div className="col-span-3 text-right">24ч %</div>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-border/40 tabular-nums">
                  {filteredPairs.length === 0 ? (
                    <div className="py-8 text-center text-text-muted text-xs">
                      Торговые пары не найдены
                    </div>
                  ) : (
                    filteredPairs.map((p) => {
                      const t = tickers[p.symbol];
                      const ch = t?.priceChangePercent ?? 0;
                      const fav = favorites.includes(p.symbol);
                      return (
                        <div
                          key={p.symbol}
                          onClick={() => {
                            setSelectedSymbol(p.symbol);
                            setDropdownOpen(false);
                          }}
                          className={`grid grid-cols-12 items-center px-3 py-2 cursor-pointer transition-colors ${
                            p.symbol === selectedSymbol ? 'bg-bg-panel' : 'hover:bg-bg-hover'
                          }`}
                        >
                          <div className="col-span-5 flex items-center space-x-2">
                            <Star
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(p.symbol);
                              }}
                              className={`w-3.5 h-3.5 shrink-0 ${
                                fav
                                  ? 'fill-accent-gold text-accent-gold'
                                  : 'text-text-muted hover:text-text-primary'
                              }`}
                            />
                            <CoinBadge symbol={p.baseAsset} size="xs" />
                            <span className="font-bold text-text-primary">
                              {p.baseAsset}
                              <span className="text-text-muted font-normal">/USDT</span>
                            </span>
                          </div>
                          <div className="col-span-4 text-right font-mono font-medium text-text-primary">
                            {formatPrice(t?.lastPrice, p.precisionPrice)}
                          </div>
                          <div
                            className={`col-span-3 text-right font-mono font-semibold ${
                              ch >= 0 ? 'text-trade-buy' : 'text-trade-sell'
                            }`}
                          >
                            {formatPercent(ch)}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <span className="h-7 w-px bg-border shrink-0 hidden sm:block" />

          {/* Prominent Live Price */}
          <div className="tabular-nums shrink-0">
            <div
              className={`text-base font-extrabold font-mono leading-tight ${
                lastDirection === 'down'
                  ? 'text-trade-sell'
                  : lastDirection === 'up'
                  ? 'text-trade-buy'
                  : isUp
                  ? 'text-trade-buy'
                  : 'text-trade-sell'
              }`}
            >
              {formatPrice(ticker?.lastPrice, currentPair?.precisionPrice)}
            </div>
            <div className="text-[10px] text-text-muted font-mono">
              ≈ ${formatPrice(ticker?.lastPrice, currentPair?.precisionPrice)}
            </div>
          </div>

          {/* 24h Metrics Strip */}
          <div className="hidden sm:flex items-center space-x-5 overflow-x-auto tabular-nums">
            <div>
              <div className="text-[10px] text-text-muted">Изменение 24ч</div>
              <div
                className={`font-semibold font-mono text-[11px] ${
                  isUp ? 'text-trade-buy' : 'text-trade-sell'
                }`}
              >
                {formatPercent(change)}
              </div>
            </div>

            <div className="hidden md:block">
              <div className="text-[10px] text-text-muted">Макс. 24ч</div>
              <div className="text-text-primary font-mono font-medium text-[11px]">
                {formatPrice(ticker?.high24h, currentPair?.precisionPrice)}
              </div>
            </div>

            <div className="hidden md:block">
              <div className="text-[10px] text-text-muted">Мин. 24ч</div>
              <div className="text-text-primary font-mono font-medium text-[11px]">
                {formatPrice(ticker?.low24h, currentPair?.precisionPrice)}
              </div>
            </div>

            <div className="hidden lg:block">
              <div className="text-[10px] text-text-muted">Объём 24ч ({baseAsset})</div>
              <div className="text-text-primary font-mono font-medium text-[11px]">
                {formatQty(ticker?.volume24h, 2)}
              </div>
            </div>

            <div className="hidden lg:block">
              <div className="text-[10px] text-text-muted">Оборот 24ч (USDT)</div>
              <div className="text-text-primary font-mono font-medium text-[11px]">
                {formatCompactUsdt(ticker?.quoteVolume24h)}
              </div>
            </div>

            {mode === 'futures' && (
              <>
                <div className="hidden xl:block">
                  <div className="text-[10px] text-text-muted">Марк. цена</div>
                  <div className="text-accent-gold font-mono font-medium text-[11px]">
                    {formatPrice(ticker?.lastPrice, currentPair?.precisionPrice)}
                  </div>
                </div>
                <div className="hidden 2xl:block">
                  <div className="text-[10px] text-text-muted">Ставка фин.</div>
                  <div className="text-trade-buy font-mono font-medium text-[11px]">
                    +0.0100%
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
