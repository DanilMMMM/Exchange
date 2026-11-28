import React, { useState } from 'react';
import { MarketHeader } from '../components/terminal/MarketHeader';
import { TradingChart } from '../components/terminal/TradingChart';
import { OrderBook } from '../components/terminal/OrderBook';
import { MarketTrades } from '../components/terminal/MarketTrades';
import { OrderForm } from '../components/terminal/OrderForm';
import { PositionsAndOrders } from '../components/terminal/PositionsAndOrders';

interface TerminalPageProps {
  mode: 'spot' | 'futures';
}

export const TerminalPage: React.FC<TerminalPageProps> = ({ mode }) => {
  const [rightTab, setRightTab] = useState<'book' | 'trades'>('book');
  const [selectedBookPrice, setSelectedBookPrice] = useState<number | null>(null);

  return (
    <div className="flex flex-col h-[calc(100vh-3rem)] w-full overflow-hidden bg-bg-primary">
      {/* Pair Selector + Favorites + 24h Live Stats */}
      <MarketHeader mode={mode} />

      {/* 3-Column Flush Pro Terminal Grid separated by 1px hairline borders */}
      <div className="flex-1 flex w-full overflow-hidden min-h-0 gap-px bg-border">
        {/* Column 1: Chart (Top) + Positions & Orders (Bottom) */}
        <div className="flex-1 flex flex-col min-w-0 h-full gap-px bg-border overflow-hidden">
          <div className="flex-1 min-h-[340px] relative overflow-hidden bg-bg-card">
            <TradingChart />
          </div>

          <div className="h-[245px] xl:h-[265px] shrink-0 bg-bg-card overflow-hidden">
            <PositionsAndOrders mode={mode} />
          </div>
        </div>

        {/* Column 2: Order Book & Recent Trades */}
        <div className="w-[270px] xl:w-[295px] shrink-0 flex flex-col h-full bg-bg-card overflow-hidden">
          <div className="flex items-center px-3 h-9 border-b border-border bg-bg-secondary text-xs space-x-4 shrink-0">
            <button
              onClick={() => setRightTab('book')}
              className={`relative h-full flex items-center text-[11px] font-semibold transition-colors ${
                rightTab === 'book'
                  ? 'text-accent-gold'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span>Книга ордеров</span>
              {rightTab === 'book' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent-gold rounded-t" />
              )}
            </button>
            <button
              onClick={() => setRightTab('trades')}
              className={`relative h-full flex items-center text-[11px] font-semibold transition-colors ${
                rightTab === 'trades'
                  ? 'text-accent-gold'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span>Лента сделок</span>
              {rightTab === 'trades' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent-gold rounded-t" />
              )}
            </button>
          </div>

          <div className="flex-1 overflow-hidden min-h-0">
            {rightTab === 'book' ? (
              <OrderBook onSelectPrice={(p) => setSelectedBookPrice(p)} />
            ) : (
              <MarketTrades />
            )}
          </div>
        </div>

        {/* Column 3: Order Placement Panel */}
        <div className="w-[295px] xl:w-[325px] shrink-0 flex flex-col h-full bg-bg-card overflow-y-auto">
          <OrderForm mode={mode} selectedPrice={selectedBookPrice} />
        </div>
      </div>
    </div>
  );
};
