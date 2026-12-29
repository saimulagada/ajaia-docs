import { useState } from 'react';
import { api } from './api.js';

const DEMO_USERS = [
  { email: 'alice@ajaia.test', label: 'Alice (owner of the welcome doc)' },
  { email: 'bob@ajaia.test', label: 'Bob (editor on the welcome doc)' },
  { email: 'carol@ajaia.test', label: 'Carol (nothing shared by default)' },
];

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('alice@ajaia.test');
  const [password, setPassword] = useState('password123');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await api.login(email, password));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <h1>
          <span className="logo">▤</span> Ajaia Docs
        </h1>
        <p className="muted">Sign in with a demo account to try owning and sharing documents.</p>
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="demo-users">
          <p className="muted small">Demo accounts (password <code>password123</code>):</p>
          {DEMO_USERS.map((u) => (
            <button type="button" key={u.email} className="btn ghost small" onClick={() => setEmail(u.email)}>
              {u.label}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
