export const getSmartPriceDecimals = (val: number | undefined | null): number => {
  if (!val || val <= 0) return 2;
  const abs = Math.abs(val);
  if (abs < 0.0001) return 8;
  if (abs < 0.01) return 6;
  if (abs < 1) return 4;
  if (abs < 100) return 3;
  return 2;
};

export const formatPrice = (val: number | undefined | null, precision?: number): string => {
  if (val === undefined || val === null || isNaN(val)) return '0.00';
  const abs = Math.abs(val);
  if (abs === 0) return '0.00';
  const dec = precision !== undefined ? precision : getSmartPriceDecimals(abs);
  return val.toLocaleString('en-US', {
    minimumFractionDigits: Math.min(dec, 8),
    maximumFractionDigits: Math.min(Math.max(dec, 0), 8),
  });
};

export const formatQty = (val: number | undefined | null, precision = 4): string => {
  if (val === undefined || val === null || isNaN(val)) return '0.0000';
  if (Math.abs(val) >= 10000) {
    return val.toLocaleString('en-US', { maximumFractionDigits: 0 });
  }
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.min(Math.max(precision, 0), 8),
  });
};

export const formatCompactUsdt = (val: number | undefined | null): string => {
  if (val === undefined || val === null || isNaN(val)) return '0';
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)} млрд`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(2)} млн`;
  if (abs >= 10_000) return `${(val / 1_000).toFixed(1)} тыс.`;
  return formatPrice(val, 2);
};

export const formatPercent = (val: number | undefined | null): string => {
  if (val === undefined || val === null || isNaN(val)) return '+0.00%';
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(2)}%`;
};

export const formatDateTime = (isoString: string | undefined | null): string => {
  if (!isoString) return '—';
  try {
    const d = new Date(isoString);
    return d.toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return isoString;
  }
};
