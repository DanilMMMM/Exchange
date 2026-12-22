import React, { useState, useEffect, useMemo } from 'react';
import { endpoints } from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { PortfolioAnalytics } from '../types';
import { formatPrice, formatPercent } from '../utils/formatters';
import { CoinBadge } from '../components/common/CoinBadge';
import { Download, TrendingUp, Award, DollarSign, Wallet, RefreshCw } from 'lucide-react';

const SLICE_COLORS = ['#D97706', '#059669', '#2563EB', '#7C3AED', '#E11D48', '#64748B'];

export const AnalyticsPage: React.FC = () => {
  const { isAuthenticated, openAuthModal } = useAuthStore();
  const [data, setData] = useState<PortfolioAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (isAuthenticated) loadAnalytics();
    else setLoading(false);
  }, [isAuthenticated]);

  const loadAnalytics = async () => {
    setLoading(true);
    try {
      const res = await endpoints.getPortfolioAnalytics();
      setData(res.data);
    } catch {
      setData({
        totalValueUsdt: 25000,
        allocations: [{ symbol: 'USDT', valueUsdt: 25000, percentage: 100 }],
        totalRealizedPnl: 0,
        winRate: 0,
        totalTrades: 0,
        winTrades: 0,
        lossTrades: 0,
        bestTrade: 0,
        worstTrade: 0,
        totalCommissions: 0,
        equityCurve: [{ date: new Date().toISOString(), equityUsdt: 25000 }],
      });
    } finally {
      setLoading(false);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await endpoints.exportTradesCsv();
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute(
        'download',
        `apextrade_trades_${new Date().toISOString().slice(0, 10)}.csv`
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      // ignore
    } finally {
      setExporting(false);
    }
  };

  // Compute SVG Polyline & Area path for Equity Curve
  const chartGeometry = useMemo(() => {
    const pts = data?.equityCurve && data.equityCurve.length > 0
      ? data.equityCurve
      : [{ date: new Date().toISOString(), equityUsdt: 25000 }];

    const normalized =
      pts.length === 1
        ? [{ ...pts[0], date: new Date(Date.now() - 86400000).toISOString() }, pts[0]]
        : pts;

    const values = normalized.map((p) => Number(p.equityUsdt));
    const minVal = Math.min(...values) * 0.995;
    const maxVal = Math.max(...values) * 1.005;
    const span = Math.max(1, maxVal - minVal);

    const width = 680;
    const height = 210;
    const padX = 16;
    const padY = 18;

    const coords = normalized.map((p, i) => {
      const x =
        padX + (i / Math.max(1, normalized.length - 1)) * (width - padX * 2);
      const y =
        height - padY - ((Number(p.equityUsdt) - minVal) / span) * (height - padY * 2);
      return { x, y, val: Number(p.equityUsdt), date: p.date };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;

    return { coords, linePath, areaPath, width, height, minVal, maxVal };
  }, [data]);

  if (!isAuthenticated) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center select-none">
        <div className="bg-bg-card border border-border rounded-2xl p-8 shadow-xl">
          <TrendingUp className="w-10 h-10 text-accent-gold mx-auto mb-3" />
          <h2 className="text-lg font-bold text-text-primary mb-1">
            Аналитика портфеля и статистика PnL
          </h2>
          <p className="text-xs text-text-secondary mb-5">
            Войдите в аккаунт для просмотра кривой доходности, распределения активов, винрейта и экспорта сделок в CSV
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

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center text-xs text-text-muted">
        Загрузка аналитических показателей портфеля...
      </div>
    );
  }

  const isProfit = (data?.totalRealizedPnl ?? 0) >= 0;
  const allocations = data?.allocations || [];

  // SVG Donut segments
  let cumulativePct = 0;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 select-none tabular-nums">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-extrabold text-text-primary tracking-tight">
            Аналитика портфеля и торговая статистика
          </h1>
          <p className="text-xs text-text-secondary mt-0.5">
            Кривая капитала (Equity Curve), структура активов, PnL и журнал исполнения
          </p>
        </div>

        <div className="flex items-center space-x-2 self-start sm:self-auto">
          <button
            onClick={loadAnalytics}
            className="p-2 rounded-lg bg-bg-card hover:bg-bg-hover border border-border text-text-secondary hover:text-text-primary transition-colors"
            title="Обновить аналитику"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={handleExportCsv}
            disabled={exporting}
            className="flex items-center space-x-2 px-4 py-2 rounded-lg bg-accent-gold hover:bg-accent-gold-hover text-bg-primary font-bold text-xs transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? 'Формирование CSV...' : 'Экспорт сделок (CSV)'}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5 mb-6">
        <div className="bg-bg-card border border-border p-4 rounded-xl">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-[10px] uppercase font-medium">Оценка портфеля</span>
            <Wallet className="w-4 h-4 text-accent-gold" />
          </div>
          <div className="text-lg font-extrabold font-mono text-text-primary">
            ${formatPrice(data?.totalValueUsdt, 2)}
          </div>
          <div className="text-[10px] text-text-secondary mt-0.5">Спот + Фьючерсы USDT</div>
        </div>

        <div className="bg-bg-card border border-border p-4 rounded-xl">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-[10px] uppercase font-medium">Реализованный PnL</span>
            <DollarSign className="w-4 h-4 text-accent-gold" />
          </div>
          <div
            className={`text-lg font-extrabold font-mono ${
              isProfit ? 'text-trade-buy' : 'text-trade-sell'
            }`}
          >
            {isProfit ? '+' : ''}
            {formatPrice(data?.totalRealizedPnl, 2)} $
          </div>
          <div className="text-[10px] text-text-secondary mt-0.5">Чистый закрытый результат</div>
        </div>

        <div className="bg-bg-card border border-border p-4 rounded-xl">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-[10px] uppercase font-medium">Win Rate (Винрейт)</span>
            <Award className="w-4 h-4 text-accent-gold" />
          </div>
          <div className="text-lg font-extrabold font-mono text-accent-gold">
            {formatPercent(data?.winRate).replace('+', '')}
          </div>
          <div className="text-[10px] text-text-secondary mt-0.5">
            <span className="text-trade-buy">{data?.winTrades} приб.</span> /{' '}
            <span className="text-trade-sell">{data?.lossTrades} убыт.</span>
          </div>
        </div>

        <div className="bg-bg-card border border-border p-4 rounded-xl">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-[10px] uppercase font-medium">Исполнено сделок</span>
            <TrendingUp className="w-4 h-4 text-text-secondary" />
          </div>
          <div className="text-lg font-extrabold font-mono text-text-primary">
            {data?.totalTrades ?? 0}
          </div>
          <div className="text-[10px] text-text-secondary mt-0.5 font-mono">
            Комиссии: ${formatPrice(data?.totalCommissions, 3)}
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-bg-card border border-border p-4 rounded-xl">
          <div className="text-[10px] uppercase font-medium text-text-muted mb-2">
            Лучшая / Худшая сделка
          </div>
          <div className="text-xs font-bold font-mono text-trade-buy">
            Макс: +${formatPrice(data?.bestTrade, 2)}
          </div>
          <div className="text-xs font-bold font-mono text-trade-sell mt-1">
            Мин: ${formatPrice(data?.worstTrade, 2)}
          </div>
        </div>
      </div>

      {/* Equity Curve + Donut Asset Allocation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* SVG Equity Curve */}
        <div className="lg:col-span-2 bg-bg-card border border-border rounded-2xl p-5 shadow-xl flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-sm text-text-primary">
                Кривая доходности капитала (Equity Curve)
              </h3>
              <p className="text-xs text-text-secondary">
                Динамика совокупной стоимости счёта в USDT
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-bg-panel border border-border font-mono text-xs font-bold text-accent-gold">
              ${formatPrice(data?.totalValueUsdt, 2)} USDT
            </span>
          </div>

          <div className="bg-bg-secondary border border-border rounded-xl p-3">
            <svg
              viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
              className="w-full h-56 overflow-visible"
            >
              <defs>
                <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F0B90B" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#F0B90B" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {[0.25, 0.5, 0.75].map((r, i) => (
                <line
                  key={i}
                  x1={0}
                  x2={chartGeometry.width}
                  y1={chartGeometry.height * r}
                  y2={chartGeometry.height * r}
                  stroke="var(--chart-grid)"
                  strokeDasharray="4 4"
                />
              ))}

              <path d={chartGeometry.areaPath} fill="url(#equityGrad)" />
              <path
                d={chartGeometry.linePath}
                fill="none"
                stroke="#D97706"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {chartGeometry.coords.map((c, idx) => (
                <circle
                  key={idx}
                  cx={c.x}
                  cy={c.y}
                  r={idx === chartGeometry.coords.length - 1 ? 4.5 : 3}
                  fill="#D97706"
                  stroke="var(--chart-card)"
                  strokeWidth="1.5"
                />
              ))}
            </svg>

            <div className="flex justify-between text-[10px] font-mono text-text-muted pt-2 border-t border-border/60">
              <span>Мин: ${formatPrice(chartGeometry.minVal, 0)}</span>
              <span>Макс: ${formatPrice(chartGeometry.maxVal, 0)}</span>
            </div>
          </div>
        </div>

        {/* Asset Allocation Donut + Breakdown */}
        <div className="bg-bg-card border border-border rounded-2xl p-5 shadow-xl">
          <h3 className="font-bold text-sm text-text-primary mb-1">
            Распределение активов
          </h3>
          <p className="text-xs text-text-secondary mb-4">
            Доли монет в общем портфеле
          </p>

          <div className="flex justify-center my-3">
            <div className="relative w-36 h-36 flex items-center justify-center">
              <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="transparent"
                  stroke="var(--chart-panel)"
                  strokeWidth="16"
                />
                {allocations.map((a, idx) => {
                  const pct = Math.max(0, a.percentage);
                  const dash = (pct / 100) * circumference;
                  const offset = -(cumulativePct / 100) * circumference;
                  cumulativePct += pct;
                  return (
                    <circle
                      key={a.symbol}
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="transparent"
                      stroke={SLICE_COLORS[idx % SLICE_COLORS.length]}
                      strokeWidth="16"
                      strokeDasharray={`${dash} ${circumference}`}
                      strokeDashoffset={offset}
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[10px] text-text-muted">Активов</span>
                <span className="text-base font-extrabold font-mono text-text-primary">
                  {allocations.length}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 mt-4 max-h-52 overflow-y-auto pr-1">
            {allocations.map((a, idx) => (
              <div key={a.symbol} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
                    />
                    <CoinBadge symbol={a.symbol} size="xs" />
                    <span className="font-bold text-text-primary">{a.symbol}</span>
                  </div>
                  <span className="font-mono text-text-secondary">
                    ${formatPrice(a.valueUsdt, 2)} ({a.percentage.toFixed(1)}%)
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
