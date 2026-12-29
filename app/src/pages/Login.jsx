import { useState } from 'react';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { signIn, signUp, adminEmail } = useAuth();
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const isSignup = mode === 'signup';

  async function onSubmit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (isSignup) {
        const data = await signUp(email.trim(), password, fullName.trim());
        if (data && !data.session) {
          setNotice('Account created. Check your email for the confirmation link, then sign in.');
          setMode('signin');
        }
      } else {
        await signIn(email.trim(), password);
      }
    } catch (err) {
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function switchMode() {
    setMode(isSignup ? 'signin' : 'signup');
    setError('');
  }

  return (
    <div className="auth">
      <section className="auth__brand">
        <div className="logo">DKM</div>
        <h1>DKM Paper Trader</h1>
        <p className="auth__tagline">Practise trading decisions with virtual funds.</p>
        <ul className="auth__points">
          <li>Simulation only — no real money, ever</li>
          <li>Prices are generated locally; they are not live market data</li>
          <li>New devices need approval from the admin panel</li>
        </ul>
      </section>

      <section className="auth__card">
        <h2>{isSignup ? 'Create a demo account' : 'Sign in'}</h2>
        <p className="auth__sub">
          {isSignup ? 'Start with $10,000 in virtual funds.' : 'Use the email and password for your demo account.'}
        </p>
        <form onSubmit={onSubmit} className="form">
          {isSignup && (
            <label className="field">
              <span>Full name</span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
              />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              minLength={6}
              required
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          {notice && <p className="form-notice">{notice}</p>}
          <button className="btn btn--primary btn--block" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : isSignup ? 'Create demo account' : 'Sign in'}
          </button>
        </form>
        <button type="button" className="btn btn--link" onClick={switchMode}>
          {isSignup ? 'Already have an account? Sign in' : 'New here? Create a demo account'}
        </button>
        <p className="fineprint">
          DKM Paper Trader is a practice simulator. Nothing here is investment advice or a real trade. Admin account:{' '}
          {adminEmail}
        </p>
      </section>
    </div>
  );
}
