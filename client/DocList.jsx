import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { navigate } from './router.js';

const ACCEPT = '.txt,.md,.docx';

export function formatDate(sqlite) {
  // SQLite datetime('now') is UTC without a zone marker.
  const d = new Date(sqlite.replace(' ', 'T') + 'Z');
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export default function DocList() {
  const [docs, setDocs] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);

  const load = () =>
    api
      .listDocs()
      .then(setDocs)
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      const doc = await api.createDoc();
      navigate(`/doc/${doc.id}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const onFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const doc = await api.importDoc(file);
      navigate(`/doc/${doc.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const remove = async (doc) => {
    if (!window.confirm(`Delete "${doc.title}"? This cannot be undone.`)) return;
    try {
      await api.deleteDoc(doc.id);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <main className="page">
      <section className="actions">
        <button className="btn primary" onClick={create} disabled={busy}>
          + New document
        </button>
        <button className="btn" onClick={() => fileInput.current.click()} disabled={busy}>
          ⇪ Import file
        </button>
        <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={onFile} />
        <span className="muted small">Import supports .txt, .md and .docx (max 2 MB). Each file becomes a new document.</span>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      {!docs ? (
        <p className="muted">Loading documents…</p>
      ) : (
        <>
          <DocSection
            title="My documents"
            empty="You have no documents yet. Create one or import a file."
            docs={docs.owned}
            onDelete={remove}
          />
          <DocSection title="Shared with me" empty="Nothing has been shared with you yet." docs={docs.shared} />
        </>
      )}
    </main>
  );
}

function DocSection({ title, docs, empty, onDelete }) {
  return (
    <section className="doc-section">
      <h2>
        {title} <span className="count">{docs.length}</span>
      </h2>
      {docs.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ul className="doc-list">
          {docs.map((d) => (
            <li key={d.id}>
              <a href={`#/doc/${d.id}`} className="doc-link">
                <span className="doc-icon">▤</span>
                <span className="doc-title">{d.title}</span>
              </a>
              <span className="muted small">
                {d.owner_name ? `Owner: ${d.owner_name} · ` : ''}Edited {formatDate(d.updated_at)}
              </span>
              <span className={`badge ${d.role}`}>{d.role === 'owner' ? 'Owner' : d.role === 'editor' ? 'Can edit' : 'Can view'}</span>
              {onDelete && (
                <button className="btn ghost small danger" onClick={() => onDelete(d)} aria-label={`Delete ${d.title}`}>
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
