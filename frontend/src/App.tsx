import { useState, useEffect } from 'react';
import { Navbar } from './components/common/Navbar';
import { Toast } from './components/common/Toast';
import { TerminalPage } from './pages/TerminalPage';
import { MarketsPage } from './pages/MarketsPage';
import { WalletPage } from './pages/WalletPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ProfilePage } from './pages/ProfilePage';
import { useAuthStore } from './store/useAuthStore';
import { useMarketStore } from './store/useMarketStore';
import { useTradeStore } from './store/useTradeStore';
import { signalRService } from './api/signalr';

export function App() {
  const [currentPage, setCurrentPage] = useState<string>('spot');

  const { initAuth } = useAuthStore();
  const {
    fetchPairs,
    fetchTickers,
    fetchFavorites,
    selectedSymbol,
    setSelectedSymbol,
    updateTickerPrice,
    updateOrderBook,
    addMarketTrade,
  } = useMarketStore();
  const {
    fetchAllUserTradingData,
    fetchPositions,
    showToast,
  } = useTradeStore();

  useEffect(() => {
    initAuth();
    fetchPairs();
    fetchTickers();
    fetchFavorites();
    fetchAllUserTradingData();

    setSelectedSymbol(selectedSymbol);

    // Fallback periodic refresh & auto-recovery if backend started after frontend
    const tickerInterval = setInterval(() => {
      fetchTickers();
      const mState = useMarketStore.getState();
      if (mState.pairs.length === 0) {
        mState.fetchPairs();
      }
      if (mState.klines.length === 0) {
        mState.setSelectedSymbol(mState.selectedSymbol);
      }
      if (!signalRService.isConnected()) {
        signalRService.connect();
      }
      if (localStorage.getItem('token')) {
        fetchPositions();
      }
    }, 4000);

    // Real-time SignalR Hub subscriptions
    signalRService.connect().then((conn) => {
      conn.off('OrderFilled');
      conn.off('PositionClosed');
      conn.off('PositionUpdate');
      conn.off('TickerUpdate');
      conn.off('OrderBookUpdate');
      conn.off('MarketTrade');

      conn.on('OrderFilled', (data: any) => {
        showToast(data.message || `Ордер исполнен: ${data.symbol}`, 'success');
        fetchAllUserTradingData();
      });

      conn.on('PositionClosed', (data: any) => {
        showToast(
          data.message || `Позиция закрыта: ${data.symbol}`,
          data.type || 'info'
        );
        fetchAllUserTradingData();
      });

      conn.on('PositionUpdate', () => {
        fetchAllUserTradingData();
      });

      conn.on('TickerUpdate', (data: any) => {
        updateTickerPrice(data.symbol, Number(data.price), Number(data.changePercent));
      });

      conn.on('OrderBookUpdate', (data: any) => {
        updateOrderBook(data);
      });

      conn.on('MarketTrade', (data: any) => {
        addMarketTrade(data);
      });
    });

    return () => clearInterval(tickerInterval);
  }, []);

  const handleSelectPair = (symbol: string, mode: 'spot' | 'futures') => {
    setSelectedSymbol(symbol);
    setCurrentPage(mode);
  };

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col font-sans">
      <Navbar currentPage={currentPage} onNavigate={(p) => setCurrentPage(p)} />

      <main className="flex-1">
        {currentPage === 'spot' && <TerminalPage mode="spot" />}
        {currentPage === 'futures' && <TerminalPage mode="futures" />}
        {currentPage === 'markets' && <MarketsPage onSelectPair={handleSelectPair} />}
        {currentPage === 'wallet' && <WalletPage />}
        {currentPage === 'analytics' && <AnalyticsPage />}
        {currentPage === 'profile' && <ProfilePage />}
      </main>

      <Toast />
    </div>
  );
}

export default App;
