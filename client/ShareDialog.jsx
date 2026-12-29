import { useEffect, useState } from 'react';
import { api } from './api.js';

export default function ShareDialog({ docId, onClose }) {
  const [shares, setShares] = useState(null);
  const [users, setUsers] = useState([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.shares(docId).then((r) => setShares(r.shares)).catch((e) => setError(e.message));
    api.users().then((r) => setUsers(r.users)).catch(() => {});
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [docId, onClose]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      setShares((await fn()).shares);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    if (await run(() => api.share(docId, email, role))) setEmail('');
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="card modal" role="dialog" aria-modal="true" aria-label="Share document" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Share document</h2>
          <button className="btn ghost small" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <form className="share-form" onSubmit={add}>
          <input
            type="email"
            list="share-users"
            placeholder="Email address, e.g. bob@ajaia.test"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />
          <datalist id="share-users">
            {users.map((u) => (
              <option key={u.id} value={u.email}>{u.name}</option>
            ))}
          </datalist>
          <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Access level">
            <option value="editor">Can edit</option>
            <option value="viewer">Can view</option>
          </select>
          <button className="btn primary" disabled={busy}>Share</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        <h3 className="small muted">People with access</h3>
        {!shares ? (
          <p className="muted">Loading…</p>
        ) : shares.length === 0 ? (
          <p className="muted small">Only you can open this document.</p>
        ) : (
          <ul className="share-list">
            {shares.map((s) => (
              <li key={s.user_id}>
                <div>
                  <strong>{s.name}</strong>
                  <div className="muted small">{s.email}</div>
                </div>
                <select
                  value={s.role}
                  disabled={busy}
                  onChange={(e) => run(() => api.share(docId, s.email, e.target.value))}
                  aria-label={`Access for ${s.name}`}
                >
                  <option value="editor">Can edit</option>
                  <option value="viewer">Can view</option>
                </select>
                <button className="btn ghost small danger" disabled={busy} onClick={() => run(() => api.unshare(docId, s.user_id))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
