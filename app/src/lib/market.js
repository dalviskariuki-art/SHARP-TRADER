// Local, in-browser simulated market for the paper-trading demo.
// Prices follow a simple random walk and are NOT related to real market data.

export const ASSETS = [
  { symbol: 'SIM-BTC', name: 'Bitcoin (simulated)', base: 42000, vol: 0.0016 },
  { symbol: 'SIM-ETH', name: 'Ether (simulated)', base: 2300, vol: 0.002 },
  { symbol: 'SIM-EURUSD', name: 'EUR/USD (simulated)', base: 1.085, vol: 0.0007 },
  { symbol: 'SIM-XAU', name: 'Gold (simulated)', base: 2650, vol: 0.001 },
];

export const HISTORY_LENGTH = 120;
export const TICK_INTERVAL_MS = 1000;

function gaussian(rng) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function nextPrice(price, vol, rng = Math.random) {
  return price * Math.exp(vol * gaussian(rng));
}

export function createMarket(assets = ASSETS, rng = Math.random, historyLength = HISTORY_LENGTH) {
  const out = {};
  for (const asset of assets) {
    const history = [asset.base];
    for (let i = 1; i < historyLength; i += 1) {
      history.push(nextPrice(history[i - 1], asset.vol, rng));
    }
    out[asset.symbol] = { ...asset, history };
  }
  return out;
}

export function stepMarket(state, rng = Math.random, historyLength = HISTORY_LENGTH) {
  const out = {};
  for (const [symbol, asset] of Object.entries(state)) {
    const last = asset.history[asset.history.length - 1];
    const history = [...asset.history, nextPrice(last, asset.vol, rng)].slice(-historyLength);
    out[symbol] = { ...asset, history };
  }
  return out;
}

export function currentPrice(asset) {
  return asset.history[asset.history.length - 1];
}

export function decimalsFor(symbol) {
  return symbol === 'SIM-EURUSD' ? 5 : 2;
}
