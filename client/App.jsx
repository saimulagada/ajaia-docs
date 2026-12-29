import { useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import Login from './Login.jsx';
import DocList from './DocList.jsx';
import DocEditor from './DocEditor.jsx';
import { navigate, useRoute } from './router.js';

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const route = useRoute();

  useEffect(() => {
    if (getToken()) {
      api.me().then((r) => setUser(r.user)).catch(() => setToken(null)).finally(() => setChecking(false));
    }
    const onSignedOut = () => setUser(null);
    window.addEventListener('ajaia:signed-out', onSignedOut);
    return () => window.removeEventListener('ajaia:signed-out', onSignedOut);
  }, []);

  if (checking) return <div className="center muted">Loading…</div>;
  if (!user) {
    return (
      <Login
        onLogin={({ token, user }) => {
          setToken(token);
          setUser(user);
        }}
      />
    );
  }

  const signOut = async () => {
    await api.logout().catch(() => {});
    setToken(null);
    setUser(null);
    navigate('/');
  };

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/" className="brand">
          <span className="logo">▤</span> Ajaia Docs
        </a>
        <div className="topbar-right">
          <span className="muted">
            Signed in as <strong>{user.name}</strong>
          </span>
          <button className="btn ghost" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      {route.name === 'doc' ? <DocEditor key={route.id} id={route.id} user={user} /> : <DocList user={user} />}
    </div>
  );
}
