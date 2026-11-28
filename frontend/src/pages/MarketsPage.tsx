import React, { useState, useMemo } from 'react';
import { useMarketStore } from '../store/useMarketStore';
import {
  formatPrice,
  formatPercent,
  formatCompactUsdt,
} from '../utils/formatters';
import { CoinBadge } from '../components/common/CoinBadge';
import { Search, Star, TrendingUp, Layers, Flame, Activity, ArrowUpDown } from 'lucide-react';

interface MarketsPageProps {
  onSelectPair: (symbol: string, mode: 'spot' | 'futures') => void;
}

export const MarketsPage: React.FC<MarketsPageProps> = ({ onSelectPair }) => {
  const { pairs, tickers, favorites, toggleFavorite } = useMarketStore();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'favorites' | 'gainers' | 'losers'>('all');
  const [sortBy, setSortBy] = useState<'volume' | 'price' | 'change'>('volume');
  const [sortAsc, setSortAsc] = useState(false);

  const highlights = useMemo(() => {
    const withTickers = pairs
      .map((p) => ({ pair: p, ticker: tickers[p.symbol] }))
      .filter((x) => x.ticker && x.ticker.lastPrice > 0);

    const topGainer = [...withTickers].sort(
      (a, b) => (b.ticker?.priceChangePercent ?? 0) - (a.ticker?.priceChangePercent ?? 0)
    )[0];
    const topLoser = [...withTickers].sort(
      (a, b) => (a.ticker?.priceChangePercent ?? 0) - (b.ticker?.priceChangePercent ?? 0)
    )[0];
    const topVol = [...withTickers].sort(
      (a, b) => (b.ticker?.quoteVolume24h ?? 0) - (a.ticker?.quoteVolume24h ?? 0)
    )[0];
    const totalTurnover = withTickers.reduce(
      (acc, x) => acc + (x.ticker?.quoteVolume24h ?? 0),
      0
    );

    return { topGainer, topLoser, topVol, totalTurnover };
  }, [pairs, tickers]);

  const sortedPairs = useMemo(() => {
    const filtered = pairs.filter((p) => {
      const q = search.trim().toLowerCase();
      if (
        q &&
        !p.symbol.toLowerCase().includes(q) &&
        !p.baseAsset.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (tab === 'favorites') return favorites.includes(p.symbol);
      if (tab === 'gainers') return (tickers[p.symbol]?.priceChangePercent ?? 0) > 0;
      if (tab === 'losers') return (tickers[p.symbol]?.priceChangePercent ?? 0) < 0;
      return true;
    });

    return filtered.sort((a, b) => {
      const tA = tickers[a.symbol];
      const tB = tickers[b.symbol];

      if (tab === 'gainers')
        return (tB?.priceChangePercent ?? 0) - (tA?.priceChangePercent ?? 0);
      if (tab === 'losers')
        return (tA?.priceChangePercent ?? 0) - (tB?.priceChangePercent ?? 0);

      let diff = 0;
      if (sortBy === 'price') diff = (tB?.lastPrice ?? 0) - (tA?.lastPrice ?? 0);
      else if (sortBy === 'change')
        diff = (tB?.priceChangePercent ?? 0) - (tA?.priceChangePercent ?? 0);
      else diff = (tB?.quoteVolume24h ?? 0) - (tA?.quoteVolume24h ?? 0);

      return sortAsc ? -diff : diff;
    });
  }, [pairs, tickers, search, tab, favorites, sortBy, sortAsc]);

  const handleSort = (col: 'volume' | 'price' | 'change') => {
    if (sortBy === col) setSortAsc(!sortAsc);
    else {
      setSortBy(col);
      setSortAsc(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 select-none">
      <div className="mb-5">
        <h1 className="text-2xl font-extrabold text-text-primary tracking-tight">
          Обзор криптовалютных рынков
        </h1>
        <p className="text-xs text-text-secondary mt-0.5">
          Реальные рыночные котировки Bybit v5 по {pairs.length}+ ликвидным торговым парам к USDT
        </p>
      </div>

      {/* Market Highlights Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-6 tabular-nums">
        <div
          onClick={() =>
            highlights.topGainer &&
            onSelectPair(highlights.topGainer.pair.symbol, 'spot')
          }
          className="bg-bg-card border border-border hover:border-border-focus rounded-xl p-4 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between text-[10px] text-text-muted uppercase mb-2">
            <span>Лидер роста 24ч</span>
            <Flame className="w-3.5 h-3.5 text-trade-buy" />
          </div>
          {highlights.topGainer ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <CoinBadge symbol={highlights.topGainer.pair.baseAsset} size="sm" />
                <span className="font-bold text-sm text-text-primary">
                  {highlights.topGainer.pair.baseAsset}/USDT
                </span>
              </div>
              <span className="font-mono font-bold text-sm text-trade-buy">
                {formatPercent(highlights.topGainer.ticker?.priceChangePercent)}
              </span>
            </div>
          ) : (
            <span className="text-xs text-text-muted">Загрузка...</span>
          )}
        </div>

        <div
          onClick={() =>
            highlights.topVol && onSelectPair(highlights.topVol.pair.symbol, 'futures')
          }
          className="bg-bg-card border border-border hover:border-border-focus rounded-xl p-4 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between text-[10px] text-text-muted uppercase mb-2">
            <span>Лидер объёма 24ч</span>
            <Activity className="w-3.5 h-3.5 text-accent-gold" />
          </div>
          {highlights.topVol ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <CoinBadge symbol={highlights.topVol.pair.baseAsset} size="sm" />
                <span className="font-bold text-sm text-text-primary">
                  {highlights.topVol.pair.baseAsset}/USDT
                </span>
              </div>
              <span className="font-mono font-bold text-xs text-accent-gold">
                ${formatCompactUsdt(highlights.topVol.ticker?.quoteVolume24h)}
              </span>
            </div>
          ) : (
            <span className="text-xs text-text-muted">Загрузка...</span>
          )}
        </div>

        <div
          onClick={() =>
            highlights.topLoser &&
            onSelectPair(highlights.topLoser.pair.symbol, 'futures')
          }
          className="bg-bg-card border border-border hover:border-border-focus rounded-xl p-4 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between text-[10px] text-text-muted uppercase mb-2">
            <span>Лидер снижения 24ч</span>
            <TrendingUp className="w-3.5 h-3.5 text-trade-sell rotate-180" />
          </div>
          {highlights.topLoser ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <CoinBadge symbol={highlights.topLoser.pair.baseAsset} size="sm" />
                <span className="font-bold text-sm text-text-primary">
                  {highlights.topLoser.pair.baseAsset}/USDT
                </span>
              </div>
              <span className="font-mono font-bold text-sm text-trade-sell">
                {formatPercent(highlights.topLoser.ticker?.priceChangePercent)}
              </span>
            </div>
          ) : (
            <span className="text-xs text-text-muted">Загрузка...</span>
          )}
        </div>

        <div className="bg-bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between text-[10px] text-text-muted uppercase mb-2">
            <span>Суммарный оборот 24ч</span>
            <Layers className="w-3.5 h-3.5 text-text-secondary" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono font-extrabold text-sm text-text-primary">
              ${formatCompactUsdt(highlights.totalTurnover)}
            </span>
            <span className="text-[11px] text-text-secondary">{pairs.length} пар</span>
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center space-x-1.5 overflow-x-auto">
          {[
            { id: 'all', label: 'Все пары' },
            { id: 'favorites', label: `Избранное (${favorites.length})` },
            { id: 'gainers', label: 'Топ роста' },
            { id: 'losers', label: 'Топ падения' },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id as any)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-accent-gold text-bg-primary font-bold'
                  : 'bg-bg-card hover:bg-bg-hover text-text-secondary border border-border'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-text-muted absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Поиск по тикеру (BTC, ETH, TON, PEPE)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-bg-card border border-border rounded-lg pl-9 pr-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-gold"
          />
        </div>
      </div>

      {/* Markets Table */}
      <div className="bg-bg-card border border-border rounded-xl overflow-hidden shadow-xl tabular-nums">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border text-[10px] text-text-muted uppercase bg-bg-secondary">
                <th className="py-3 px-4">Торговая пара</th>
                <th
                  onClick={() => handleSort('price')}
                  className="py-3 px-4 cursor-pointer hover:text-text-primary"
                >
                  <span className="inline-flex items-center space-x-1">
                    <span>Последняя цена</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </span>
                </th>
                <th
                  onClick={() => handleSort('change')}
                  className="py-3 px-4 cursor-pointer hover:text-text-primary"
                >
                  <span className="inline-flex items-center space-x-1">
                    <span>Изм. за 24ч</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </span>
                </th>
                <th className="py-3 px-4 hidden md:table-cell">Диапазон 24ч (Мин — Макс)</th>
                <th
                  onClick={() => handleSort('volume')}
                  className="py-3 px-4 hidden lg:table-cell cursor-pointer hover:text-text-primary"
                >
                  <span className="inline-flex items-center space-x-1">
                    <span>Оборот 24ч (USDT)</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </span>
                </th>
                <th className="py-3 px-4 text-right">Торговать</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {sortedPairs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-text-muted">
                    По вашему запросу торговых пар не найдено
                  </td>
                </tr>
              ) : (
                sortedPairs.map((pair) => {
                  const t = tickers[pair.symbol];
                  const change = t?.priceChangePercent ?? 0;
                  const isUp = change >= 0;
                  const isFav = favorites.includes(pair.symbol);
                  const low = t?.low24h ?? 0;
                  const high = t?.high24h ?? 0;
                  const last = t?.lastPrice ?? 0;
                  const rangePos =
                    high > low ? Math.min(100, Math.max(0, ((last - low) / (high - low)) * 100)) : 50;

                  return (
                    <tr
                      key={pair.symbol}
                      onClick={() => onSelectPair(pair.symbol, 'spot')}
                      className="hover:bg-bg-hover/80 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(pair.symbol);
                            }}
                            className="text-text-muted hover:text-accent-gold"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                isFav ? 'fill-accent-gold text-accent-gold' : ''
                              }`}
                            />
                          </button>
                          <CoinBadge symbol={pair.baseAsset} size="md" />
                          <div>
                            <div className="flex items-center space-x-1.5">
                              <span className="font-bold text-text-primary text-sm">
                                {pair.baseAsset}
                              </span>
                              <span className="text-[11px] text-text-muted">
                                /{pair.quoteAsset}
                              </span>
                              {pair.isFuturesActive && (
                                <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-bg-panel text-accent-gold border border-border">
                                  {pair.maxLeverage}x
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 font-mono font-bold text-text-primary">
                        ${formatPrice(last, pair.precisionPrice)}
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`inline-block min-w-[74px] text-center px-2 py-1 rounded-md font-mono font-bold text-xs ${
                            isUp
                              ? 'bg-trade-buy/15 text-trade-buy'
                              : 'bg-trade-sell/15 text-trade-sell'
                          }`}
                        >
                          {formatPercent(change)}
                        </span>
                      </td>

                      <td className="py-3 px-4 hidden md:table-cell">
                        <div className="w-44 space-y-1">
                          <div className="flex justify-between text-[10px] font-mono text-text-muted">
                            <span>${formatPrice(low, pair.precisionPrice)}</span>
                            <span>${formatPrice(high, pair.precisionPrice)}</span>
                          </div>
                          <div className="w-full h-1 bg-bg-panel rounded-full relative overflow-hidden">
                            <div
                              className="h-full bg-accent-gold/70 rounded-full"
                              style={{ width: `${rangePos}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 hidden lg:table-cell font-mono text-text-secondary font-medium">
                        ${formatCompactUsdt(t?.quoteVolume24h)}
                      </td>

                      <td
                        className="py-3 px-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center space-x-1.5">
                          <button
                            onClick={() => onSelectPair(pair.symbol, 'spot')}
                            className="px-2.5 py-1 rounded-md bg-bg-panel hover:bg-accent-gold hover:text-bg-primary text-text-primary font-semibold border border-border text-[11px] transition-colors"
                          >
                            Спот
                          </button>
                          <button
                            onClick={() => onSelectPair(pair.symbol, 'futures')}
                            className="px-2.5 py-1 rounded-md bg-accent-gold/12 hover:bg-accent-gold hover:text-bg-primary text-accent-gold font-semibold border border-accent-gold/30 text-[11px] transition-colors"
                          >
                            Фьючерсы
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
