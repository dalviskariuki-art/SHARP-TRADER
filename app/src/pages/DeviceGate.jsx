import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import Banner from '../components/Banner';

export default function DeviceGate() {
  const { profile, device, adminEmail, refreshDevice, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const rejected = device?.status === 'rejected';

  async function check() {
    setBusy(true);
    try {
      await refreshDevice();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gate">
      <Banner />
      <div className="gate__card">
        <div className="gate__icon" aria-hidden="true">
          {rejected ? '⛔' : '⏳'}
        </div>
        <h1>{rejected ? 'This device was not approved' : 'Waiting for device approval'}</h1>
        <p className="gate__lead">
          {rejected ? (
            <>The admin rejected this device. If that was a mistake, ask them to approve it again.</>
          ) : (
            <>
              Every new device needs one-time approval. The admin (<strong>{adminEmail}</strong>) approves it from the
              Admin panel — once approved, this page updates when you press “Check status”.
            </>
          )}
        </p>

        <dl className="gate__meta">
          <div>
            <dt>Account</dt>
            <dd>{profile?.email || '—'}</dd>
          </div>
          <div>
            <dt>Device</dt>
            <dd>{device?.label || 'This browser'}</dd>
          </div>
          <div>
            <dt>Device ID</dt>
            <dd className="mono">{device?.device_id || '—'}</dd>
          </div>
          <div>
            <dt>Requested</dt>
            <dd>{device?.created_at ? new Date(device.created_at).toLocaleString() : '—'}</dd>
          </div>
        </dl>

        <div className="gate__actions">
          <button className="btn btn--primary" onClick={check} disabled={busy}>
            {busy ? 'Checking…' : 'Check status'}
          </button>
          <button className="btn btn--ghost" onClick={signOut}>
            Sign out
          </button>
        </div>
        <p className="fineprint">Simulation only — virtual funds, no real trading.</p>
      </div>
    </div>
  );
}
