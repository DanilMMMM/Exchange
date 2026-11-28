import React from 'react';
import { useTradeStore } from '../../store/useTradeStore';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react';

export const Toast: React.FC = () => {
  const { toasts, removeToast } = useTradeStore();

  if (toasts.length === 0) return null;

  const styleMap = {
    success: {
      border: 'border-l-trade-buy',
      icon: <CheckCircle2 className="w-4 h-4 text-trade-buy shrink-0" />,
    },
    error: {
      border: 'border-l-trade-sell',
      icon: <AlertCircle className="w-4 h-4 text-trade-sell shrink-0" />,
    },
    warning: {
      border: 'border-l-accent-gold',
      icon: <AlertTriangle className="w-4 h-4 text-accent-gold shrink-0" />,
    },
    info: {
      border: 'border-l-text-secondary',
      icon: <Info className="w-4 h-4 text-text-primary shrink-0" />,
    },
  };

  return (
    <div className="fixed bottom-5 right-5 z-[100] flex flex-col space-y-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const s = styleMap[t.type];
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start space-x-3 bg-bg-card border border-border border-l-4 ${s.border} px-3.5 py-3 rounded-lg shadow-2xl`}
          >
            <div className="mt-0.5">{s.icon}</div>
            <span className="text-xs text-text-primary font-medium flex-1 leading-relaxed">
              {t.text}
            </span>
            <button
              onClick={() => removeToast(t.id)}
              className="text-text-muted hover:text-text-primary p-0.5 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
