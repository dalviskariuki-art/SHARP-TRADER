export function formatUsd(cents) {
  const value = (Number(cents) || 0) / 100;
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function toCents(usd) {
  return Math.round(Number(usd) * 100);
}

export function formatPrice(price, decimals = 2) {
  const n = Number(price);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function shortId(id) {
  const s = String(id || '');
  return s.length > 10 ? `${s.slice(0, 8)}…` : s;
}
