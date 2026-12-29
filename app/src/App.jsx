import { useEffect, useState } from 'react';
import { useAuth } from './context/AuthContext';
import Login from './pages/Login';
import DeviceGate from './pages/DeviceGate';
import Dashboard from './pages/Dashboard';
import Admin from './pages/Admin';

function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash.replace(/^#\/?/, '').split('?')[0];
}

function Splash({ text, children }) {
  return (
    <div className="splash">
      <div className="logo">DKM</div>
      <p className="splash__text">{text}</p>
      {children}
    </div>
  );
}

function SetupNotice() {
  return (
    <div className="splash splash--setup">
      <div className="logo">DKM</div>
      <h1>DKM Paper Trader — setup needed</h1>
      <p className="splash__text">
        This app is not connected to a Supabase project yet. Add your project URL and anon public key, then restart or
        redeploy:
      </p>
      <ol className="setup-steps">
        <li>
          Create a project at supabase.com (your own account).
        </li>
        <li>
          Apply <code>supabase/migrations/001_init.sql</code> in the Supabase SQL editor (or via the GitHub integration).
        </li>
        <li>
          Copy <code>app/.env.example</code> to <code>app/.env.local</code> and fill in:
          <pre>VITE_SUPABASE_URL=https://YOUR-REF.supabase.co{'\n'}VITE_SUPABASE_ANON_KEY=your-anon-public-key</pre>
        </li>
        <li>
          Rebuild / redeploy. Sign up with <strong>dalviskariuki@gmail.com</strong> to become the admin.
        </li>
      </ol>
      <p className="fineprint">Simulation only — virtual funds, no real trading, no live market data.</p>
    </div>
  );
}

export default function App() {
  const { configured, loading, session, profile, device, profileError, isAdmin, refreshProfile } = useAuth();
  const route = useHashRoute();

  if (!configured) return <SetupNotice />;
  if (loading) return <Splash text="Loading…" />;
  if (!session) return <Login />;

  if (!profile) {
    return (
      <Splash text={profileError || 'Loading your profile…'}>
        {profileError ? (
          <button className="btn btn--primary" onClick={refreshProfile}>
            Try again
          </button>
        ) : null}
      </Splash>
    );
  }
  if (!device) return <Splash text="Checking this device…" />;

  // The admin can always reach the admin panel, even from a device that is not
  // approved yet — otherwise a new admin browser could never be approved by
  // anyone. Non-admins never see the panel and the database enforces the same
  // rule (public.is_admin() in supabase/migrations).
  if (route === 'admin' && isAdmin) return <Admin />;

  if (device.status !== 'approved') return <DeviceGate />;

  return <Dashboard />;
}
