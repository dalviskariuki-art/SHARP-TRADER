import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { getDeviceId } from '../lib/device';
import { ASSETS, TICK_INTERVAL_MS, createMarket, currentPrice, decimalsFor, stepMarket } from '../lib/market';
import { formatDateTime, formatPrice, formatUsd } from '../lib/money';
import Banner from '../components/Banner';
import PriceChart from '../components/PriceChart';

const DURATIONS = [15, 30, 60, 120];

function friendlyError(msg) {
  const m = String(msg || '');
  if (m.includes('insufficient_balance')) return 'Stake is larger than your demo balance.';
  if (m.includes('device_not_approved')) return 'This device is no longer approved. Ask the admin to re-approve it.';
  if (m.includes('bad_stake')) return 'Enter a valid virtual stake (minimum $1.00).';
  if (m.includes('bad_duration')) return 'Pick a valid duration.';
  if (m.includes('bad_price')) return 'The simulated price was not ready — try again.';
  if (m.includes('not_authenticated')) return 'Your session expired — please sign in again.';
  return m || 'Something went wrong.';
}

function profitCents(trade) {
  if (trade.status === 'won') return Math.floor((trade.stake_cents * trade.payout_bps) / 10000);
  if (trade.status === 'lost') return -trade.stake_cents;
  return 0;
}

export default function Dashboard() {
  const { profile, isAdmin, signOut } = useAuth();

  const [market, setMarket] = useState(() => createMarket());
  const marketRef = useRef(market);
  marketRef.current = market;

  const [account, setAccount] = useState(null);
  const [openTrades, setOpenTrades] = useState([]);
  const [history, setHistory] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [tradeError, setTradeError] = useState('');
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);

  const [asset, setAsset] = useState(ASSETS[0].symbol);
  const [direction, setDirection] = useState('rise');
  const [stake, setStake] = useState('10');
  const [duration, setDuration] = useState(30);

  const settlingRef = useRef(new Set());

  useEffect(() => {
    const timer = setInterval(() => setMarket((m) => stepMarket(m)), TICK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  const loadAccount = useCallback(async () => {
    const { data, error } = await supabase
      .from('paper_accounts')
      .select('user_id, balance_cents, starting_cents')
      .eq('user_id', profile.id)
      .maybeSingle();
    if (error) throw error;
    setAccount(data);
  }, [profile.id]);

  const loadTrades = useCallback(async () => {
    const { data, error } = await supabase
      .from('paper_trades')
      .select('*')
      .eq('user_id', profile.id)
      .order('opened_at', { ascending: false })
      .limit(40);
    if (error) throw error;
    const rows = data || [];
    setOpenTrades(rows.filter((r) => r.status === 'open'));
    setHistory(rows.filter((r) => r.status !== 'open').slice(0, 20));
  }, [profile.id]);

  useEffect(() => {
    Promise.all([loadAccount(), loadTrades()]).catch((err) => setLoadError(err?.message || String(err)));
  }, [loadAccount, loadTrades]);

  const settle = useCallback(
    async (trade) => {
      if (settlingRef.current.has(trade.id)) return;
      settlingRef.current.add(trade.id);
      try {
        const exit = currentPrice(marketRef.current[trade.asset]);
        const exitPrice = Number(exit.toFixed(Math.min(6, decimalsFor(trade.asset))));
        const { data, error } = await supabase.rpc('paper_trade_settle', {
          p_trade_id: trade.id,
          p_device_id: getDeviceId(),
          p_exit_price: exitPrice,
        });
        if (error) throw error;
        const settled = Array.isArray(data) ? data[0] : data;
        setOpenTrades((list) => list.filter((t) => t.id !== trade.id));
        if (settled) {
          setHistory((list) => [settled, ...list].slice(0, 20));
          if (settled.status === 'won') {
            setFlash({ kind: 'won', text: `Win — ${formatUsd(profitCents(settled))} virtual profit added to your demo balance.` });
          } else if (settled.status === 'lost') {
            setFlash({ kind: 'lost', text: `Loss — ${formatUsd(settled.stake_cents)} virtual stake deducted.` });
          } else {
            setFlash({ kind: 'void', text: 'Price unchanged at expiry — virtual stake refunded.' });
          }
        }
        await loadAccount();
      } catch (err) {
        const msg = err?.message || String(err);
        if (!msg.includes('trade_not_expired')) {
          setTradeError(friendlyError(msg));
        }
      } finally {
        settlingRef.current.delete(trade.id);
      }
    },
    [loadAccount],
  );

  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      openTrades.forEach((t) => {
        if (new Date(t.expires_at).getTime() + 1500 <= now) settle(t);
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [openTrades, settle]);

  async function placeTrade() {
    setTradeError('');
    setFlash(null);
    const stakeCents = Math.round(Number(stake) * 100);
    if (!Number.isFinite(stakeCents) || stakeCents < 100) {
      setTradeError('Minimum stake is $1.00 of virtual funds.');
      return;
    }
    if (account && stakeCents > account.balance_cents) {
      setTradeError('Stake is larger than your demo balance.');
      return;
    }
    setBusy(true);
    try {
      const entry = currentPrice(marketRef.current[asset]);
      const entryPrice = Number(entry.toFixed(Math.min(6, decimalsFor(asset))));
      const { data, error } = await supabase.rpc('paper_trade_open', {
        p_device_id: getDeviceId(),
        p_asset: asset,
        p_direction: direction,
        p_stake_cents: stakeCents,
        p_duration_sec: duration,
        p_entry_price: entryPrice,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (row) setOpenTrades((list) => [row, ...list]);
      await loadAccount();
    } catch (err) {
      setTradeError(friendlyError(err?.message || String(err)));
    } finally {
      setBusy(false);
    }
  }

  const active = market[asset];
  const decimals = decimalsFor(asset);
  const price = active ? currentPrice(active) : 0;

  return (
    <div className="page">
      <Banner />

      <header className="topbar">
        <a className="brand" href="#/">
          <span className="logo logo--sm">DKM</span>
          <span className="brand__name">DKM Paper Trader</span>
        </a>
        <nav className="topbar__nav">
          {isAdmin && (
            <a className="btn btn--ghost btn--sm" href="#/admin">
              Admin panel
            </a>
          )}
          <span className="who" title={profile.email}>
            {profile.full_name || profile.email}
          </span>
          <button className="btn btn--ghost btn--sm" onClick={signOut}>
            Sign out
          </button>
        </nav>
      </header>

      <main className="dash">
        {loadError && <p className="form-error">Could not load your demo account: {loadError}</p>}

        <section className="statrow">
          <div className="statcard statcard--balance">
            <span className="statcard__label">Demo balance</span>
            <strong className="statcard__value">{account ? formatUsd(account.balance_cents) : '—'}</strong>
            <span className="statcard__hint">Virtual funds only</span>
          </div>
          <div className="statcard">
            <span className="statcard__label">Open paper trades</span>
            <strong className="statcard__value">{openTrades.length}</strong>
            <span className="statcard__hint">Settled automatically at expiry</span>
          </div>
          <div className="statcard">
            <span className="statcard__label">Starting balance</span>
            <strong className="statcard__value">{account ? formatUsd(account.starting_cents) : '—'}</strong>
            <span className="statcard__hint">Granted for practice</span>
          </div>
        </section>

        <div className="dash__grid">
          <section className="panel chartpanel">
            <div className="panel__head">
              <div>
                <h2>{active?.name || asset}</h2>
                <span className="pill pill--sim">Simulated market</span>
              </div>
              <div className="pricebox">
                <span className="pricebox__label">Sim price</span>
                <strong className="pricebox__value">{formatPrice(price, decimals)}</strong>
              </div>
            </div>
            <div className="assettabs">
              {ASSETS.map((a) => {
                const m = market[a.symbol];
                const p = m ? currentPrice(m) : 0;
                const prev = m && m.history.length > 1 ? m.history[m.history.length - 2] : p;
                const up = p >= prev;
                return (
                  <button
                    key={a.symbol}
                    className={`assettab ${asset === a.symbol ? 'is-active' : ''}`}
                    onClick={() => setAsset(a.symbol)}
                  >
                    <span className="assettab__sym">{a.symbol.replace('SIM-', '')}</span>
                    <span className="assettab__price">{formatPrice(p, decimalsFor(a.symbol))}</span>
                    <span className={up ? 'delta delta--up' : 'delta delta--down'}>{up ? '▲' : '▼'}</span>
                  </button>
                );
              })}
            </div>
            {active && <PriceChart history={active.history} decimals={decimals} />}
            <p className="fineprint">
              This chart is a locally generated random walk. It has no connection to real prices.
            </p>
          </section>

          <section className="panel ticket">
            <h2>Paper trade</h2>
            <div className="sides">
              <button
                className={`side side--rise ${direction === 'rise' ? 'is-active' : ''}`}
                onClick={() => setDirection('rise')}
                type="button"
              >
                ▲ Rise
              </button>
              <button
                className={`side side--fall ${direction === 'fall' ? 'is-active' : ''}`}
                onClick={() => setDirection('fall')}
                type="button"
              >
                ▼ Fall
              </button>
            </div>
            <label className="field">
              <span>Stake (virtual USD)</span>
              <input
                type="number"
                inputMode="decimal"
                min="1"
                step="0.5"
                value={stake}
                onChange={(e) => setStake(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Duration</span>
              <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                {DURATIONS.map((d) => (
                  <option key={d} value={d}>
                    {d} seconds
                  </option>
                ))}
              </select>
            </label>
            <div className="ticket__summary">
              <span>Profit if right: 85% of stake</span>
              <span>Loss if wrong: the stake</span>
            </div>
            {tradeError && <p className="form-error">{tradeError}</p>}
            {flash && <p className={`flash flash--${flash.kind}`}>{flash.text}</p>}
            <button className="btn btn--primary btn--block" onClick={placeTrade} disabled={busy}>
              {busy ? 'Placing…' : `Place paper trade · ${formatUsd(Math.round(Number(stake || 0) * 100))}`}
            </button>
            <p className="fineprint">Virtual funds only — nothing here is a real trade.</p>
          </section>
        </div>

        <div className="dash__grid dash__grid--bottom">
          <section className="panel">
            <h2>Open paper trades</h2>
            {openTrades.length === 0 ? (
              <p className="empty">No open trades. Place a paper trade to see it here.</p>
            ) : (
              <ul className="openlist">
                {openTrades.map((t) => {
                  const remaining = Math.max(0, Math.ceil((new Date(t.expires_at).getTime() - Date.now()) / 1000));
                  const dec = decimalsFor(t.asset);
                  return (
                    <li key={t.id} className="openitem">
                      <span className="openitem__asset">{t.asset.replace('SIM-', '')}</span>
                      <span className={`dir dir--${t.direction}`}>{t.direction === 'rise' ? '▲ Rise' : '▼ Fall'}</span>
                      <span>{formatUsd(t.stake_cents)}</span>
                      <span className="muted">entry {formatPrice(t.entry_price, dec)}</span>
                      <span className="countdown">{remaining > 0 ? `${remaining}s left` : 'settling…'}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="panel">
            <h2>Recent paper trades</h2>
            {history.length === 0 ? (
              <p className="empty">Settled trades will appear here.</p>
            ) : (
              <div className="tablewrap">
                <table className="trades">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Market</th>
                      <th>Side</th>
                      <th>Stake</th>
                      <th>Entry</th>
                      <th>Exit</th>
                      <th>Result</th>
                      <th>P/L</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((t) => {
                      const dec = decimalsFor(t.asset);
                      const pl = profitCents(t);
                      return (
                        <tr key={t.id}>
                          <td>{formatDateTime(t.settled_at || t.opened_at)}</td>
                          <td>{t.asset.replace('SIM-', '')}</td>
                          <td>{t.direction === 'rise' ? 'Rise' : 'Fall'}</td>
                          <td>{formatUsd(t.stake_cents)}</td>
                          <td>{formatPrice(t.entry_price, dec)}</td>
                          <td>{t.exit_price != null ? formatPrice(t.exit_price, dec) : '—'}</td>
                          <td>
                            <span className={`result result--${t.status}`}>{t.status}</span>
                          </td>
                          <td className={pl > 0 ? 'pl pl--pos' : pl < 0 ? 'pl pl--neg' : 'pl'}>
                            {pl > 0 ? '+' : ''}
                            {formatUsd(pl)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <footer className="foot">
          DKM Paper Trader is a practice simulator · virtual funds only · no real trades · no live market data
        </footer>
      </main>
    </div>
  );
}
