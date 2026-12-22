import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  createChart,
  IChartApi,
  ISeriesApi,
  CandlestickData,
  HistogramData,
  LineData,
  UTCTimestamp,
  IPriceLine,
} from 'lightweight-charts';
import { useMarketStore } from '../../store/useMarketStore';
import { useTradeStore } from '../../store/useTradeStore';
import { formatPrice, formatQty, getSmartPriceDecimals } from '../../utils/formatters';
import {
  Crosshair,
  Minus,
  Percent,
  Trash2,
  SlidersHorizontal,
  TrendingUp,
  BarChart2,
  MoveVertical,
} from 'lucide-react';

const TIMEFRAMES = [
  { label: '1м', value: '1m' },
  { label: '5м', value: '5m' },
  { label: '15м', value: '15m' },
  { label: '1ч', value: '1h' },
  { label: '4ч', value: '4h' },
  { label: '1Д', value: '1d' },
];

const LINE_COLORS = [
  { label: 'Золотой', value: '#F0B90B' },
  { label: 'Изумрудный', value: '#0ECB81' },
  { label: 'Алый', value: '#F6465D' },
  { label: 'Белый', value: '#EAECEF' },
];

interface UserLine {
  id: string;
  price: number;
  color: string;
}

interface FiboState {
  highPrice: number;
  lowPrice: number;
}

type DragTarget =
  | { kind: 'line'; lineId: string }
  | { kind: 'fibo-high' }
  | { kind: 'fibo-low' };

interface OhlcLegend {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  changePct: number;
}

export const TradingChart: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const ema20SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const sma50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const priceLinesMap = useRef<Map<string, IPriceLine>>(new Map());

  const { selectedSymbol, klines, klineInterval, setKlineInterval, tickers, pairs } =
    useMarketStore();
  const { positions, openOrders } = useTradeStore();

  const currentPair = pairs.find((p) => p.symbol === selectedSymbol);
  const ticker = tickers[selectedSymbol];
  const currentPrice = ticker?.lastPrice ?? 0;
  const decimals = currentPair?.precisionPrice ?? getSmartPriceDecimals(currentPrice);

  const [showEma, setShowEma] = useState(true);
  const [showVolume, setShowVolume] = useState(true);
  const [activeTool, setActiveTool] = useState<'cursor' | 'line'>('cursor');
  const [activeColor, setActiveColor] = useState<string>('#F0B90B');
  const [showManager, setShowManager] = useState(false);

  const [lines, setLines] = useState<UserLine[]>([]);
  const [fibo, setFibo] = useState<FiboState | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [hoverNearTarget, setHoverNearTarget] = useState<DragTarget | null>(null);
  const [legend, setLegend] = useState<OhlcLegend | null>(null);

  const linesRef = useRef(lines);
  linesRef.current = lines;
  const fiboRef = useRef(fibo);
  fiboRef.current = fibo;

  // Load saved drawings on symbol change
  useEffect(() => {
    try {
      const savedL = localStorage.getItem(`user_lines_v2_${selectedSymbol}`);
      setLines(savedL ? JSON.parse(savedL) : []);
      const savedF = localStorage.getItem(`fibo_v2_${selectedSymbol}`);
      setFibo(savedF ? JSON.parse(savedF) : null);
    } catch {
      setLines([]);
      setFibo(null);
    }
  }, [selectedSymbol]);

  useEffect(() => {
    localStorage.setItem(`user_lines_v2_${selectedSymbol}`, JSON.stringify(lines));
  }, [lines, selectedSymbol]);

  useEffect(() => {
    if (fibo) localStorage.setItem(`fibo_v2_${selectedSymbol}`, JSON.stringify(fibo));
    else localStorage.removeItem(`fibo_v2_${selectedSymbol}`);
  }, [fibo, selectedSymbol]);

  const roundToPair = useCallback(
    (val: number) => {
      const factor = Math.pow(10, Math.min(8, Math.max(2, decimals)));
      return Math.round(val * factor) / factor;
    },
    [decimals]
  );

  // Initialize Lightweight Chart
  useEffect(() => {
    if (!containerRef.current) return;

    const getChartThemeOpts = (light: boolean) => ({
      layout: {
        background: { color: light ? '#FFFFFF' : '#111419' },
        textColor: light ? '#475569' : '#7B8494',
        fontSize: 11,
        fontFamily: 'JetBrains Mono, Inter, monospace',
      },
      grid: {
        vertLines: { color: light ? '#EEF2F7' : '#171B22' },
        horzLines: { color: light ? '#EEF2F7' : '#171B22' },
      },
      crosshair: {
        mode: 0,
        vertLine: { color: light ? '#94A3B8' : '#2F3744', labelBackgroundColor: light ? '#334155' : '#1E232B' },
        horzLine: { color: light ? '#94A3B8' : '#2F3744', labelBackgroundColor: light ? '#334155' : '#1E232B' },
      },
      rightPriceScale: {
        borderColor: light ? '#CBD5E1' : '#1E232B',
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: light ? '#CBD5E1' : '#1E232B',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const isInitLight = document.documentElement.classList.contains('light');
    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
      ...getChartThemeOpts(isInitLight),
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#0ECB81',
      downColor: '#F6465D',
      borderUpColor: '#0ECB81',
      borderDownColor: '#F6465D',
      wickUpColor: '#0ECB81',
      wickDownColor: '#F6465D',
    });

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    const ema20Series = chart.addLineSeries({
      color: '#F0B90B',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const sma50Series = chart.addLineSeries({
      color: isInitLight ? '#2563EB' : '#EAECEF',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const onThemeChange = () => {
      const light = document.documentElement.classList.contains('light');
      chart.applyOptions(getChartThemeOpts(light));
      sma50Series.applyOptions({ color: light ? '#2563EB' : '#EAECEF' });
    };
    window.addEventListener('apextrade-theme', onThemeChange);

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setLegend(null);
        return;
      }
      const c = param.seriesData.get(candleSeries) as CandlestickData | undefined;
      const v = param.seriesData.get(volumeSeries) as HistogramData | undefined;
      if (c) {
        const changePct = c.open > 0 ? ((c.close - c.open) / c.open) * 100 : 0;
        setLegend({
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volume: v?.value ?? 0,
          changePct,
        });
      }
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    ema20SeriesRef.current = ema20Series;
    sma50SeriesRef.current = sma50Series;

    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    });
    ro.observe(containerRef.current);

    return () => {
      window.removeEventListener('apextrade-theme', onThemeChange);
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      priceLinesMap.current.clear();
    };
  }, []);

  // Lock/unlock chart pan/zoom while dragging a line
  useEffect(() => {
    if (!chartRef.current) return;
    const enabled = !dragTarget;
    chartRef.current.applyOptions({
      handleScroll: enabled,
      handleScale: enabled,
    });
  }, [dragTarget]);

  // Populate klines & moving averages
  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current || klines.length === 0) return;

    const candleData: CandlestickData[] = klines.map((k) => ({
      time: k.time as UTCTimestamp,
      open: Number(k.open),
      high: Number(k.high),
      low: Number(k.low),
      close: Number(k.close),
    }));

    const volData: HistogramData[] = klines.map((k) => ({
      time: k.time as UTCTimestamp,
      value: Number(k.volume),
      color:
        Number(k.close) >= Number(k.open)
          ? 'rgba(14, 203, 129, 0.28)'
          : 'rgba(246, 70, 93, 0.28)',
    }));

    candleSeriesRef.current.setData(candleData);
    volumeSeriesRef.current.setData(showVolume ? volData : []);

    if (showEma && klines.length >= 20) {
      const emaData: LineData[] = [];
      const mult = 2 / 21;
      let ema = Number(klines[0].close);
      klines.forEach((k, idx) => {
        const c = Number(k.close);
        ema = idx === 0 ? c : (c - ema) * mult + ema;
        if (idx >= 19) emaData.push({ time: k.time as UTCTimestamp, value: ema });
      });
      ema20SeriesRef.current?.setData(emaData);

      const smaData: LineData[] = [];
      for (let i = 49; i < klines.length; i++) {
        let sum = 0;
        for (let j = 0; j < 50; j++) sum += Number(klines[i - j].close);
        smaData.push({ time: klines[i].time as UTCTimestamp, value: sum / 50 });
      }
      sma50SeriesRef.current?.setData(smaData);
    } else {
      ema20SeriesRef.current?.setData([]);
      sma50SeriesRef.current?.setData([]);
    }
  }, [klines, showEma, showVolume]);

  // Live candle update on ticker change
  useEffect(() => {
    if (!candleSeriesRef.current || !currentPrice || klines.length === 0) return;
    const last = klines[klines.length - 1];
    candleSeriesRef.current.update({
      time: last.time as UTCTimestamp,
      open: Number(last.open),
      high: Math.max(Number(last.high), currentPrice),
      low: Math.min(Number(last.low), currentPrice),
      close: currentPrice,
    });
  }, [currentPrice, klines]);

  // Render trading positions, open orders, user lines & Fibonacci
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    priceLinesMap.current.forEach((pl) => {
      try {
        series.removePriceLine(pl);
      } catch {}
    });
    priceLinesMap.current.clear();

    // 1. Open Futures Positions (Entry, Liq, TP, SL)
    positions
      .filter((p) => p.symbol === selectedSymbol)
      .forEach((pos) => {
        const entryL = series.createPriceLine({
          price: Number(pos.entryPrice),
          color: pos.direction === 'Long' ? '#0ECB81' : '#F6465D',
          lineWidth: 2,
          lineStyle: 0,
          axisLabelVisible: true,
          title: `Вход ${pos.direction} ${pos.leverage}x`,
        });
        priceLinesMap.current.set(`pos_e_${pos.id}`, entryL);

        const liqL = series.createPriceLine({
          price: Number(pos.liquidationPrice),
          color: '#F6465D',
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: 'Ликвидация',
        });
        priceLinesMap.current.set(`pos_l_${pos.id}`, liqL);

        if (pos.takeProfit) {
          const tpL = series.createPriceLine({
            price: Number(pos.takeProfit),
            color: '#0ECB81',
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: 'TP',
          });
          priceLinesMap.current.set(`pos_tp_${pos.id}`, tpL);
        }
        if (pos.stopLoss) {
          const slL = series.createPriceLine({
            price: Number(pos.stopLoss),
            color: '#F0B90B',
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: 'SL',
          });
          priceLinesMap.current.set(`pos_sl_${pos.id}`, slL);
        }
      });

    // 2. Open Limit Orders
    openOrders
      .filter((o) => o.symbol === selectedSymbol && o.price)
      .forEach((ord) => {
        const ordL = series.createPriceLine({
          price: Number(ord.price),
          color: ord.side === 'Buy' ? '#0ECB81' : '#F6465D',
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: `Лимит ${ord.side === 'Buy' ? 'Buy' : 'Sell'}`,
        });
        priceLinesMap.current.set(`ord_${ord.id}`, ordL);
      });

    // 3. Manual User Horizontal Lines (clean price only, no forced labels)
    lines.forEach((l) => {
      const uL = series.createPriceLine({
        price: l.price,
        color: l.color,
        lineWidth: 2,
        lineStyle: 0,
        axisLabelVisible: true,
        title: `${formatPrice(l.price, decimals)}`,
      });
      priceLinesMap.current.set(`line_${l.id}`, uL);
    });

    // 4. Manual Fibonacci Retracement Levels (strict fintech palette)
    if (fibo) {
      const diff = fibo.highPrice - fibo.lowPrice;
      const fibLevels = [
        { ratio: 0.0, label: '0.00', color: '#F0B90B' },
        { ratio: 0.236, label: '0.236', color: '#94A3B8' },
        { ratio: 0.382, label: '0.382', color: '#64748B' },
        { ratio: 0.5, label: '0.500', color: '#2563EB' },
        { ratio: 0.618, label: '0.618', color: '#0ECB81' },
        { ratio: 0.786, label: '0.786', color: '#94A3B8' },
        { ratio: 1.0, label: '1.00', color: '#F6465D' },
      ];

      fibLevels.forEach((fl, idx) => {
        const p = fibo.highPrice - diff * fl.ratio;
        const fL = series.createPriceLine({
          price: p,
          color: fl.color,
          lineWidth: fl.ratio === 0.0 || fl.ratio === 1.0 || fl.ratio === 0.618 ? 2 : 1,
          lineStyle: fl.ratio === 0.0 || fl.ratio === 1.0 ? 0 : 3,
          axisLabelVisible: true,
          title: `Fib ${fl.label}`,
        });
        priceLinesMap.current.set(`fib_${idx}`, fL);
      });
    }
  }, [positions, openOrders, lines, fibo, selectedSymbol, decimals]);

  // Detect nearest draggable line or Fibonacci anchor within 8px of cursor Y
  const findNearestTarget = useCallback((mouseY: number): DragTarget | null => {
    const series = candleSeriesRef.current;
    if (!series) return null;

    let best: { target: DragTarget; dist: number } | null = null;
    const threshold = 8;

    for (const l of linesRef.current) {
      const y = series.priceToCoordinate(l.price);
      if (y !== null) {
        const dist = Math.abs(mouseY - y);
        if (dist <= threshold && (!best || dist < best.dist)) {
          best = { target: { kind: 'line', lineId: l.id }, dist };
        }
      }
    }

    if (fiboRef.current) {
      const yHigh = series.priceToCoordinate(fiboRef.current.highPrice);
      if (yHigh !== null) {
        const dist = Math.abs(mouseY - yHigh);
        if (dist <= threshold && (!best || dist < best.dist)) {
          best = { target: { kind: 'fibo-high' }, dist };
        }
      }
      const yLow = series.priceToCoordinate(fiboRef.current.lowPrice);
      if (yLow !== null) {
        const dist = Math.abs(mouseY - yLow);
        if (dist <= threshold && (!best || dist < best.dist)) {
          best = { target: { kind: 'fibo-low' }, dist };
        }
      }
    }

    return best ? best.target : null;
  }, []);

  // Window-level smooth mouse drag
  useEffect(() => {
    if (!dragTarget) return;

    const onMove = (e: MouseEvent) => {
      if (!containerRef.current || !candleSeriesRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const rawPrice = candleSeriesRef.current.coordinateToPrice(y);
      if (rawPrice === null || rawPrice <= 0) return;
      const nextPrice = roundToPair(Number(rawPrice));

      if (dragTarget.kind === 'line') {
        setLines((prev) =>
          prev.map((l) => (l.id === dragTarget.lineId ? { ...l, price: nextPrice } : l))
        );
      } else if (dragTarget.kind === 'fibo-high') {
        setFibo((prev) => (prev ? { ...prev, highPrice: nextPrice } : null));
      } else if (dragTarget.kind === 'fibo-low') {
        setFibo((prev) => (prev ? { ...prev, lowPrice: nextPrice } : null));
      }
    };

    const onUp = () => setDragTarget(null);

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragTarget, roundToPair]);

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragTarget || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const y = e.clientY - rect.top;
    setHoverNearTarget(findNearestTarget(y));
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current || !candleSeriesRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const y = e.clientY - rect.top;

    // 1. If activeTool === 'line', click places a new line directly at cursor Y!
    if (activeTool === 'line') {
      const clickedPrice = candleSeriesRef.current.coordinateToPrice(y);
      if (clickedPrice && clickedPrice > 0) {
        const newLine: UserLine = {
          id: Date.now().toString(),
          price: roundToPair(Number(clickedPrice)),
          color: activeColor,
        };
        setLines((prev) => [...prev, newLine]);
        setActiveTool('cursor');
      }
      return;
    }

    // 2. Otherwise check if grabbing an existing line or Fibo anchor directly on canvas!
    const near = findNearestTarget(y);
    if (near) {
      e.preventDefault();
      e.stopPropagation();
      setDragTarget(near);
    }
  };

  const handleQuickAddLine = () => {
    if (currentPrice <= 0) return;
    setLines((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        price: roundToPair(currentPrice),
        color: activeColor,
      },
    ]);
  };

  const handleToggleFibo = () => {
    if (fibo) {
      setFibo(null);
    } else if (currentPrice > 0) {
      const high =
        ticker?.high24h && ticker.high24h > currentPrice
          ? Number(ticker.high24h)
          : currentPrice * 1.025;
      const low =
        ticker?.low24h && ticker.low24h < currentPrice
          ? Number(ticker.low24h)
          : currentPrice * 0.975;
      setFibo({
        highPrice: roundToPair(high),
        lowPrice: roundToPair(low),
      });
    }
  };

  const clearDrawings = () => {
    setLines([]);
    setFibo(null);
    setShowManager(false);
  };

  const lastKline = klines[klines.length - 1];
  const activeLegend: OhlcLegend | null =
    legend ||
    (lastKline
      ? {
          open: Number(lastKline.open),
          high: Math.max(Number(lastKline.high), currentPrice || Number(lastKline.high)),
          low:
            currentPrice > 0
              ? Math.min(Number(lastKline.low), currentPrice)
              : Number(lastKline.low),
          close: currentPrice || Number(lastKline.close),
          volume: Number(lastKline.volume),
          changePct:
            Number(lastKline.open) > 0
              ? (((currentPrice || Number(lastKline.close)) - Number(lastKline.open)) /
                  Number(lastKline.open)) *
                100
              : 0,
        }
      : null);

  const totalDrawings = lines.length + (fibo ? 1 : 0);

  return (
    <div className="flex flex-col h-full w-full bg-bg-card select-none overflow-hidden">
      {/* Top Timeframe & Indicator Bar */}
      <div className="flex items-center justify-between px-3 h-9 bg-bg-secondary border-b border-border text-xs shrink-0 z-20">
        <div className="flex items-center space-x-1">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf.value}
              onClick={() => setKlineInterval(tf.value)}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                klineInterval === tf.value
                  ? 'bg-bg-panel text-accent-gold border border-border'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {tf.label}
            </button>
          ))}

          <span className="h-3.5 w-px bg-border mx-1.5" />

          <button
            onClick={() => setShowEma(!showEma)}
            className={`flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
              showEma
                ? 'text-accent-gold bg-accent-gold/10'
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            <TrendingUp className="w-3 h-3" />
            <span>EMA20 / SMA50</span>
          </button>

          <button
            onClick={() => setShowVolume(!showVolume)}
            className={`flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
              showVolume
                ? 'text-text-primary bg-bg-panel'
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            <BarChart2 className="w-3 h-3" />
            <span>Объём</span>
          </button>
        </div>

        {/* Right Drawing Hints & Quick Manager Toggle */}
        <div className="flex items-center space-x-2">
          {activeTool === 'line' && (
            <span className="text-[10px] text-accent-gold bg-accent-gold/12 border border-accent-gold/30 px-2 py-0.5 rounded font-medium">
              Кликните на график, чтобы поставить линию
            </span>
          )}
          {totalDrawings > 0 && (
            <button
              onClick={() => setShowManager(!showManager)}
              className="flex items-center space-x-1 px-2 py-0.5 rounded bg-bg-panel hover:bg-bg-hover border border-border text-[11px] text-text-primary font-medium"
            >
              <SlidersHorizontal className="w-3 h-3 text-accent-gold" />
              <span>Объекты ({totalDrawings})</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Chart Body: Left Drawing Rail + Canvas */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Vertical Drawing Toolbar (Bybit / TradingView style) */}
        <div className="w-10 bg-bg-secondary border-r border-border flex flex-col items-center py-2 space-y-1.5 shrink-0 z-20">
          <button
            onClick={() => setActiveTool('cursor')}
            title="Перекрестие (захватите любую линию на графике мышью, чтобы двигать её)"
            className={`w-7 h-7 rounded flex items-center justify-center transition-colors ${
              activeTool === 'cursor'
                ? 'bg-bg-panel text-accent-gold border border-border'
                : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
            }`}
          >
            <Crosshair className="w-4 h-4" />
          </button>

          <button
            onClick={() =>
              setActiveTool((prev) => (prev === 'line' ? 'cursor' : 'line'))
            }
            onDoubleClick={handleQuickAddLine}
            title="Горизонтальная линия: нажмите и кликните на график (можно двигать мышью прямо на графике)"
            className={`w-7 h-7 rounded flex items-center justify-center transition-colors ${
              activeTool === 'line'
                ? 'bg-accent-gold text-bg-primary font-bold'
                : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
            }`}
          >
            <Minus className="w-4 h-4 stroke-[2.5]" />
          </button>

          <button
            onClick={handleToggleFibo}
            title="Сетка Фибоначчи (тяните верхний 0.00 и нижний 1.00 уровни прямо мышью на графике)"
            className={`w-7 h-7 rounded flex items-center justify-center transition-colors ${
              fibo
                ? 'bg-accent-gold/20 text-accent-gold border border-accent-gold/40'
                : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover'
            }`}
          >
            <Percent className="w-3.5 h-3.5" />
          </button>

          <div className="w-5 h-px bg-border my-1" />

          {/* Color Dots */}
          <div className="flex flex-col items-center space-y-1.5 py-0.5">
            {LINE_COLORS.map((c) => (
              <button
                key={c.value}
                onClick={() => setActiveColor(c.value)}
                title={`Цвет линии: ${c.label}`}
                className={`w-3.5 h-3.5 rounded-full transition-transform ${
                  activeColor === c.value ? 'ring-2 ring-white scale-110' : 'opacity-65 hover:opacity-100'
                }`}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>

          {totalDrawings > 0 && (
            <>
              <div className="w-5 h-px bg-border my-1" />
              <button
                onClick={clearDrawings}
                title="Удалить все линии и Фибоначчи"
                className="w-7 h-7 rounded flex items-center justify-center text-text-muted hover:text-trade-sell hover:bg-trade-sell/10 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>

        {/* Chart Canvas Container */}
        <div className="flex-1 relative min-w-0 min-h-0">
          {/* Live OHLCV Legend Overlay */}
          {activeLegend && (
            <div className="absolute top-2 left-3 z-10 pointer-events-none flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums bg-bg-card/80 backdrop-blur-xs px-2 py-1 rounded border border-border/50">
              <span className="font-sans font-bold text-text-primary">
                {selectedSymbol} · {klineInterval}
              </span>
              <span className="text-text-muted">
                O <strong className="text-text-primary font-normal">{formatPrice(activeLegend.open, decimals)}</strong>
              </span>
              <span className="text-text-muted">
                H <strong className="text-text-primary font-normal">{formatPrice(activeLegend.high, decimals)}</strong>
              </span>
              <span className="text-text-muted">
                L <strong className="text-text-primary font-normal">{formatPrice(activeLegend.low, decimals)}</strong>
              </span>
              <span className="text-text-muted">
                C{' '}
                <strong
                  className={
                    activeLegend.changePct >= 0 ? 'text-trade-buy' : 'text-trade-sell'
                  }
                >
                  {formatPrice(activeLegend.close, decimals)}
                </strong>
              </span>
              <span className="text-text-muted hidden sm:inline">
                Vol <strong className="text-text-secondary font-normal">{formatQty(activeLegend.volume, 2)}</strong>
              </span>
              {showEma && (
                <span className="hidden md:inline-flex items-center space-x-2">
                  <span className="text-accent-gold">EMA20</span>
                  <span className="text-text-primary">SMA50</span>
                </span>
              )}
            </div>
          )}

          {/* Compact Objects Fine-Tune Popover */}
          {showManager && totalDrawings > 0 && (
            <div className="absolute top-2 right-16 z-30 w-72 bg-bg-card border border-border rounded-xl p-3 shadow-2xl space-y-2 text-xs">
              <div className="flex items-center justify-between pb-1.5 border-b border-border">
                <span className="font-bold text-text-primary text-[11px]">
                  Линии и уровни на графике
                </span>
                <button
                  onClick={() => setShowManager(false)}
                  className="text-text-muted hover:text-text-primary text-sm leading-none"
                >
                  ×
                </button>
              </div>
              <p className="text-[10px] text-text-muted">
                Совет: наведите курсор прямо на линию на графике и перетаскивайте её вверх/вниз.
              </p>

              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-0.5 tabular-nums">
                {lines.map((l, idx) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between bg-bg-panel border border-border rounded-lg px-2 py-1.5"
                  >
                    <div className="flex items-center space-x-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: l.color }}
                      />
                      <span className="text-[11px] text-text-secondary">#{idx + 1}</span>
                      <input
                        type="number"
                        step="any"
                        value={l.price}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (v > 0) {
                            setLines((prev) =>
                              prev.map((x) => (x.id === l.id ? { ...x, price: v } : x))
                            );
                          }
                        }}
                        className="w-24 bg-bg-card border border-border rounded px-1.5 py-0.5 font-mono text-xs text-text-primary focus:outline-none focus:border-accent-gold"
                      />
                    </div>
                    <div className="flex items-center space-x-1">
                      <button
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setDragTarget({ kind: 'line', lineId: l.id });
                        }}
                        className="p-1 rounded bg-bg-card hover:bg-bg-hover text-accent-gold cursor-ns-resize"
                        title="Зажать и двигать мышью"
                      >
                        <MoveVertical className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => setLines((prev) => prev.filter((x) => x.id !== l.id))}
                        className="px-1.5 py-0.5 text-text-muted hover:text-trade-sell font-bold"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}

                {fibo && (
                  <div className="bg-bg-panel border border-accent-gold/30 rounded-lg p-2 space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="text-[11px] font-bold text-accent-gold">
                        Сетка Фибоначчи
                      </span>
                      <button
                        onClick={() => setFibo(null)}
                        className="text-text-muted hover:text-trade-sell font-bold"
                      >
                        ×
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-text-muted">Верх (0.00):</span>
                      <input
                        type="number"
                        step="any"
                        value={fibo.highPrice}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (v > 0) setFibo((p) => (p ? { ...p, highPrice: v } : null));
                        }}
                        className="w-24 bg-bg-card border border-border rounded px-1.5 py-0.5 font-mono text-xs text-text-primary"
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-text-muted">Низ (1.00):</span>
                      <input
                        type="number"
                        step="any"
                        value={fibo.lowPrice}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (v > 0) setFibo((p) => (p ? { ...p, lowPrice: v } : null));
                        }}
                        className="w-24 bg-bg-card border border-border rounded px-1.5 py-0.5 font-mono text-xs text-text-primary"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <div
            ref={containerRef}
            onMouseMove={handleCanvasMouseMove}
            onMouseDown={handleCanvasMouseDown}
            className={`w-full h-full ${
              activeTool === 'line'
                ? 'cursor-crosshair'
                : dragTarget || hoverNearTarget
                ? 'cursor-ns-resize'
                : 'cursor-default'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
