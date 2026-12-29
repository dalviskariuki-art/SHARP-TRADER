import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASSETS,
  HISTORY_LENGTH,
  createMarket,
  currentPrice,
  decimalsFor,
  nextPrice,
  stepMarket,
} from '../src/lib/market.js';

// Small deterministic RNG so the tests never depend on Math.random.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('createMarket builds every asset with a full, positive history', () => {
  const market = createMarket(ASSETS, mulberry32(1));
  assert.deepEqual(Object.keys(market), ASSETS.map((a) => a.symbol));
  for (const asset of ASSETS) {
    const entry = market[asset.symbol];
    assert.equal(entry.history.length, HISTORY_LENGTH);
    assert.ok(entry.history.every((p) => p > 0 && Number.isFinite(p)));
    assert.equal(currentPrice(entry), entry.history[entry.history.length - 1]);
  }
});

test('stepMarket advances each asset by one tick and trims to the history window', () => {
  const first = createMarket(ASSETS, mulberry32(7));
  const second = stepMarket(first, mulberry32(99));
  for (const asset of ASSETS) {
    const before = first[asset.symbol];
    const after = second[asset.symbol];
    assert.equal(after.history.length, HISTORY_LENGTH);
    assert.deepEqual(after.history.slice(0, -1), before.history.slice(1));
    const last = after.history.at(-1);
    assert.ok(last > 0 && Number.isFinite(last));
    assert.equal(last, currentPrice(after));
  }
});

test('nextPrice always stays positive even with extreme normal draws', () => {
  assert.ok(nextPrice(100, 0.02, () => 1e-12) > 0);
  assert.ok(Number.isFinite(nextPrice(100, 0.02, () => 1e-12)));
});

test('the same seed produces the same market', () => {
  const a = createMarket(ASSETS, mulberry32(42));
  const b = createMarket(ASSETS, mulberry32(42));
  assert.deepEqual(a, b);
});

test('decimals: EUR/USD pair gets 5 decimals, everything else 2', () => {
  assert.equal(decimalsFor('SIM-EURUSD'), 5);
  assert.equal(decimalsFor('SIM-BTC'), 2);
  assert.equal(decimalsFor('SIM-XAU'), 2);
});
