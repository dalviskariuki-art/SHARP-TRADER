export default function PriceChart({ history, decimals = 2 }) {
  const W = 640;
  const H = 220;
  const PAD = 10;
  const safe = Array.isArray(history) && history.length > 1 ? history : [1, 1];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const span = max - min || 1;

  const points = safe.map((price, i) => {
    const x = PAD + (i / (safe.length - 1)) * (W - PAD * 2);
    const y = PAD + (1 - (price - min) / span) * (H - PAD * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = points.join(' ');
  const area = `${PAD},${H - PAD} ${line} ${W - PAD},${H - PAD}`;
  const up = safe[safe.length - 1] >= safe[0];

  return (
    <svg
      className={`chart ${up ? 'chart--up' : 'chart--down'}`}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="Simulated price chart (not real market data)"
    >
      <defs>
        <linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.32" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={PAD} x2={W - PAD} y1={H * f} y2={H * f} className="chart__grid" />
      ))}
      <polygon points={area} fill="url(#chartFill)" />
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <text x={W - PAD} y={PAD + 12} textAnchor="end" className="chart__label">
        sim {Number(safe[safe.length - 1]).toFixed(decimals)}
      </text>
    </svg>
  );
}
