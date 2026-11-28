import React from 'react';

interface CoinBadgeProps {
  symbol: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

const COIN_META: Record<string, { bg: string; text: string; glyph: string }> = {
  USDT:   { bg: '#16382C', text: '#26A17B', glyph: '₮' },
  BTC:    { bg: '#3A2610', text: '#F7931A', glyph: '₿' },
  ETH:    { bg: '#1E2436', text: '#A5B4FC', glyph: 'Ξ' },
  SOL:    { bg: '#1B2E2B', text: '#14F195', glyph: '◎' },
  BNB:    { bg: '#362B0E', text: '#F0B90B', glyph: 'B' },
  XRP:    { bg: '#1D222B', text: '#E2E8F0', glyph: '✕' },
  TON:    { bg: '#17293B', text: '#60A5FA', glyph: '◈' },
  DOGE:   { bg: '#332B14', text: '#EAB308', glyph: 'Ð' },
  ADA:    { bg: '#192538', text: '#93C5FD', glyph: '₳' },
  AVAX:   { bg: '#38181E', text: '#F6465D', glyph: '▲' },
  LINK:   { bg: '#192338', text: '#7DD3FC', glyph: '⬡' },
  DOT:    { bg: '#361829', text: '#F472B6', glyph: '●' },
  LTC:    { bg: '#222730', text: '#CBD5E1', glyph: 'Ł' },
  TRX:    { bg: '#38171B', text: '#FB7185', glyph: 'T' },
  NEAR:   { bg: '#182B24', text: '#34D399', glyph: 'N' },
  SUI:    { bg: '#182838', text: '#7DD3FC', glyph: 'S' },
  ARB:    { bg: '#1A2436', text: '#93C5FD', glyph: 'A' },
  OP:     { bg: '#38161C', text: '#F87171', glyph: 'O' },
  PEPE:   { bg: '#163320', text: '#4ADE80', glyph: 'P' },
  UNI:    { bg: '#36192C', text: '#F472B6', glyph: 'U' },
  ATOM:   { bg: '#211F36', text: '#C4B5FD', glyph: '⚛' },
  APT:    { bg: '#1D242C', text: '#F1F5F9', glyph: 'AP' },
  SHIB:   { bg: '#382214', text: '#FB923C', glyph: 'S' },
  WIF:    { bg: '#332419', text: '#FDBA74', glyph: 'W' },
  RENDER: { bg: '#361820', text: '#FDA4AF', glyph: 'R' },
  NOT:    { bg: '#262626', text: '#FAFAFA', glyph: '▲' },
};

export const CoinBadge: React.FC<CoinBadgeProps> = ({ symbol, size = 'md' }) => {
  const clean = symbol.replace(/USDT$/i, '') || 'USDT';
  const target = symbol.toUpperCase() === 'USDT' ? 'USDT' : clean.toUpperCase();
  const meta = COIN_META[target] || {
    bg: '#1D222C',
    text: '#F0B90B',
    glyph: target.slice(0, 2),
  };

  const sizeCls = {
    xs: 'w-4 h-4 text-[9px]',
    sm: 'w-5 h-5 text-[10px]',
    md: 'w-6 h-6 text-[11px]',
    lg: 'w-8 h-8 text-sm',
  }[size];

  return (
    <span
      className={`${sizeCls} rounded-full inline-flex items-center justify-center font-bold shrink-0 border border-white/10 select-none`}
      style={{ backgroundColor: meta.bg, color: meta.text }}
    >
      {meta.glyph.slice(0, 2)}
    </span>
  );
};
