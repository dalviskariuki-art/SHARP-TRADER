import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { formatDateTime, formatUsd, shortId } from '../lib/money';
import Banner from '../components/Banner';

export default function Admin() {
  const { profile, isAdmin, loading: authLoading, signOut } = useAuth();
  const [devices, setDevices] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');

  // Defence in depth: App.jsx only renders this page to the admin, but if this
  // component is ever mounted for anyone else, do not issue any admin queries.
  const allowed = !authLoading && Boolean(isAdmin);

  const load = useCallback(async () => {
    if (!allowed) return;
    try {
      const [devRes, accRes] = await Promise.all([
        supabase
          .from('devices')
          .select('id, user_id, device_id, label, status, created_at, reviewed_at, profiles(email, full_name)')
          .order('created_at', { ascending: false }),
        supabase
          .from('paper_accounts')
          .select('user_id, balance_cents, starting_cents, updated_at, profiles(email, full_name)')
          .order('user_id'),
      ]);
      if (devRes.error) throw devRes.error;
      if (accRes.error) throw accRes.error;
      setDevices(devRes.data || []);
      setAccounts(accRes.data || []);
      setError('');
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }, [allowed]);

  useEffect(() => {
    if (!allowed) return undefined;
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [allowed, load]);

  const pendingCount = useMemo(() => devices.filter((d) => d.status === 'pending').length, [devices]);

  async function setStatus(device, status) {
    if (!allowed) return;
    setBusyId(device.id);
    setError('');
    setNotice('');
    try {
      const { data, error: err } = await supabase
        .from('devices')
        .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: profile.id })
        .eq('id', device.id)
        .select('id, status, reviewed_at');
      if (err) throw err;
      if (!data || data.length === 0) {
        throw new Error('Update was blocked — check that the admin RLS policies from 001_init.sql are applied.');
      }
      setDevices((list) =>
        list.map((d) => (d.id === device.id ? { ...d, status, reviewed_at: data[0].reviewed_at } : d)),
      );
      setNotice(`Device ${status === 'approved' ? 'approved' : 'rejected'} for ${device.profiles?.email || 'user'}.`);
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setBusyId('');
    }
  }

  async function resetBalance(acct) {
    if (!allowed) return;
    setBusyId(acct.user_id);
    setError('');
    setNotice('');
    try {
      const { error: err } = await supabase.rpc('admin_reset_demo_balance', { p_user_id: acct.user_id });
      if (err) throw err;
      setAccounts((list) =>
        list.map((a) => (a.user_id === acct.user_id ? { ...a, balance_cents: a.starting_cents } : a)),
      );
      setNotice(`Demo balance reset for ${acct.profiles?.email || 'user'}.`);
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setBusyId('');
    }
  }

  const sortedDevices = useMemo(() => {
    const rank = { pending: 0, approved: 1, rejected: 2 };
    return [...devices].sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9));
  }, [devices]);

  return (
    <div className="page">
      <Banner />
      <header className="topbar">
        <a className="brand" href="#/">
          <span className="logo logo--sm">DKM</span>
          <span className="brand__name">DKM Paper Trader</span>
        </a>
        <nav className="topbar__nav">
          <a className="btn btn--ghost btn--sm" href="#/">
            ← Dashboard
          </a>
          <span className="who">{profile.email}</span>
          <button className="btn btn--ghost btn--sm" onClick={signOut}>
            Sign out
          </button>
        </nav>
      </header>

      <main className="dash">
        <div className="adminhead">
          <div>
            <h1>Admin panel</h1>
            <p className="muted">
              Approve device logins and manage demo accounts. Signed in as the admin account ({profile.email}).
            </p>
          </div>
          <button className="btn btn--ghost btn--sm" onClick={load}>
            Refresh
          </button>
        </div>

        {error && <p className="form-error">{error}</p>}
        {notice && <p className="form-notice">{notice}</p>}

        <section className="statrow statrow--admin">
          <div className="statcard">
            <span className="statcard__label">Pending device requests</span>
            <strong className="statcard__value">{pendingCount}</strong>
          </div>
          <div className="statcard">
            <span className="statcard__label">Approved devices</span>
            <strong className="statcard__value">{devices.filter((d) => d.status === 'approved').length}</strong>
          </div>
          <div className="statcard">
            <span className="statcard__label">Demo accounts</span>
            <strong className="statcard__value">{accounts.length}</strong>
          </div>
        </section>

        <section className="panel">
          <h2>Devices</h2>
          {loading ? (
            <p className="empty">Loading…</p>
          ) : sortedDevices.length === 0 ? (
            <p className="empty">No devices have signed in yet.</p>
          ) : (
            <div className="tablewrap">
              <table className="trades admintable">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Device</th>
                    <th>Device ID</th>
                    <th>Requested</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sortedDevices.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <strong>{d.profiles?.email || '—'}</strong>
                        {d.profiles?.full_name ? <span className="muted"> · {d.profiles.full_name}</span> : null}
                      </td>
                      <td>{d.label || 'Browser'}</td>
                      <td className="mono" title={d.device_id}>
                        {shortId(d.device_id)}
                      </td>
                      <td>{formatDateTime(d.created_at)}</td>
                      <td>
                        <span className={`result result--${d.status}`}>{d.status}</span>
                      </td>
                      <td className="rowactions">
                        {d.status !== 'approved' && (
                          <button
                            className="btn btn--ok btn--sm"
                            disabled={busyId === d.id}
                            onClick={() => setStatus(d, 'approved')}
                          >
                            Approve
                          </button>
                        )}
                        {d.status !== 'rejected' && (
                          <button
                            className="btn btn--danger btn--sm"
                            disabled={busyId === d.id}
                            onClick={() => setStatus(d, 'rejected')}
                          >
                            {d.status === 'approved' ? 'Revoke' : 'Reject'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <h2>Demo accounts</h2>
          {loading ? (
            <p className="empty">Loading…</p>
          ) : accounts.length === 0 ? (
            <p className="empty">No demo accounts yet.</p>
          ) : (
            <div className="tablewrap">
              <table className="trades admintable">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Demo balance</th>
                    <th>Starting balance</th>
                    <th>Last change</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.user_id}>
                      <td>
                        <strong>{a.profiles?.email || '—'}</strong>
                        {a.profiles?.full_name ? <span className="muted"> · {a.profiles.full_name}</span> : null}
                      </td>
                      <td>{formatUsd(a.balance_cents)}</td>
                      <td>{formatUsd(a.starting_cents)}</td>
                      <td>{formatDateTime(a.updated_at)}</td>
                      <td className="rowactions">
                        <button
                          className="btn btn--ghost btn--sm"
                          disabled={busyId === a.user_id}
                          onClick={() => resetBalance(a)}
                          title="Sets this account's demo balance back to the starting amount"
                        >
                          Reset demo balance
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="foot">
          Admin controls here are limited to access approval and demo-balance resets. Outcomes are not steered.
        </footer>
      </main>
    </div>
  );
}
