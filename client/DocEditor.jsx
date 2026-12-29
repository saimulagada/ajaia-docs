import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor, useEditorState, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { api } from './api.js';
import { formatDate } from './DocList.jsx';
import ShareDialog from './ShareDialog.jsx';

const AUTOSAVE_MS = 700;

/**
 * Saves are serialized through one queue so autosave, rename and unmount never race each other,
 * and every request carries the last version we saw so the server can reject stale writes (409).
 */
function useSaveQueue(id, initialVersion) {
  const version = useRef(initialVersion);
  const pending = useRef({});
  const inFlight = useRef(null);
  const timer = useRef(null);
  const [status, setStatus] = useState('saved'); // saved | dirty | saving | error | conflict
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const conflict = useRef(false);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (inFlight.current) await inFlight.current;
    if (conflict.current || !Object.keys(pending.current).length) return;
    const patch = pending.current;
    pending.current = {};
    setStatus('saving');
    inFlight.current = api
      .updateDoc(id, { ...patch, version: version.current })
      .then((doc) => {
        version.current = doc.version;
        setUpdatedAt(doc.updatedAt);
        setStatus(Object.keys(pending.current).length ? 'dirty' : 'saved');
        setError('');
      })
      .catch((err) => {
        if (err.status === 409) {
          conflict.current = true;
          setStatus('conflict');
        } else {
          pending.current = { ...patch, ...pending.current }; // keep it for retry; newer edits win
          setStatus('error');
        }
        setError(err.message);
      })
      .finally(() => {
        inFlight.current = null;
      });
    await inFlight.current;
    if (Object.keys(pending.current).length && !conflict.current) timer.current = setTimeout(flush, AUTOSAVE_MS);
  }, [id]);

  const schedule = useCallback(
    (fields, immediate = false) => {
      if (conflict.current) return;
      pending.current = { ...pending.current, ...fields };
      setStatus('dirty');
      clearTimeout(timer.current);
      if (immediate) flush();
      else timer.current = setTimeout(flush, AUTOSAVE_MS);
    },
    [flush]
  );

  const hasUnsaved = () => Object.keys(pending.current).length > 0 || Boolean(inFlight.current);

  // Flush on unmount and warn before closing the tab with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (hasUnsaved()) {
        flush();
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      flush();
    };
  }, [flush]);

  return { schedule, flush, status, error, updatedAt, setUpdatedAt };
}

export default function DocEditor({ id }) {
  const [doc, setDoc] = useState(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    api.getDoc(id).then(setDoc).catch((e) => setLoadError(e.message));
  }, [id]);

  if (loadError) {
    return (
      <main className="page">
        <p className="error" role="alert">{loadError}</p>
        <a href="#/" className="btn">← Back to documents</a>
      </main>
    );
  }
  if (!doc) return <main className="page muted">Loading document…</main>;
  return <LoadedEditor doc={doc} />;
}

function LoadedEditor({ doc }) {
  const canEdit = doc.role !== 'viewer';
  const isOwner = doc.role === 'owner';
  const save = useSaveQueue(doc.id, doc.version);
  const [title, setTitle] = useState(doc.title);
  const [titleError, setTitleError] = useState('');
  const [sharing, setSharing] = useState(false);
  const closeShare = useCallback(() => setSharing(false), []);
  const savedTitle = useRef(doc.title);

  const lastContent = useRef(null);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false },
        // The trailing-node plugin mutates the doc on load, which would trigger a spurious save.
        trailingNode: false,
      }),
    ],
    content: doc.content,
    editable: canEdit,
    onCreate: ({ editor }) => {
      lastContent.current = editor.getHTML();
    },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      // Only real content changes are saved; viewers never send writes.
      if (!canEdit || html === lastContent.current) return;
      lastContent.current = html;
      save.schedule({ content: html });
    },
  });

  const commitTitle = () => {
    const next = title.trim();
    if (!next) {
      setTitleError('Title cannot be empty.');
      setTitle(savedTitle.current);
      return;
    }
    setTitleError('');
    if (next !== savedTitle.current) {
      savedTitle.current = next;
      setTitle(next);
      save.schedule({ title: next }, true);
    }
  };

  return (
    <main className="editor-page">
      <div className="doc-header">
        <a href="#/" className="btn ghost small" onClick={() => save.flush()}>
          ← Documents
        </a>
        <input
          className="title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          readOnly={!canEdit}
          maxLength={200}
          aria-label="Document title"
        />
        <SaveStatus save={save} fallbackUpdatedAt={doc.updatedAt} canEdit={canEdit} />
        {isOwner ? (
          <button className="btn primary" onClick={() => setSharing(true)}>
            Share
          </button>
        ) : (
          <span className={`badge ${doc.role}`} title={`Owned by ${doc.owner.name}`}>
            {doc.role === 'editor' ? 'Can edit' : 'View only'} · {doc.owner.name}
          </span>
        )}
      </div>
      {titleError && <p className="error small">{titleError}</p>}
      {save.status === 'conflict' && (
        <div className="banner warn" role="alert">
          {save.error} Your latest changes were not saved.{' '}
          <button className="btn small" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      )}
      {save.status === 'error' && (
        <div className="banner error" role="alert">
          Couldn't save: {save.error}{' '}
          <button className="btn small" onClick={() => save.flush()}>
            Retry
          </button>
        </div>
      )}
      {!canEdit && <div className="banner">You have view-only access. Ask {doc.owner.name} for edit access.</div>}
      {canEdit && <Toolbar editor={editor} />}
      <div className="paper">
        <EditorContent editor={editor} className="prose" />
      </div>
      {sharing && <ShareDialog docId={doc.id} onClose={closeShare} />}
    </main>
  );
}

function SaveStatus({ save, fallbackUpdatedAt, canEdit }) {
  if (!canEdit) return <span className="save-status muted small">Last edited {formatDate(fallbackUpdatedAt)}</span>;
  const label = {
    saved: `Saved${save.updatedAt ? ' · ' + formatDate(save.updatedAt) : ''}`,
    dirty: 'Unsaved changes…',
    saving: 'Saving…',
    error: 'Save failed',
    conflict: 'Not saved (conflict)',
  }[save.status];
  return <span className={`save-status small ${save.status}`} aria-live="polite">{label}</span>;
}

function B({ active, onClick, label, children, disabled }) {
  return (
    <button
      type="button"
      className={`tool ${active ? 'active' : ''}`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={Boolean(active)}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      h1: e.isActive('heading', { level: 1 }),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();
  const block = s.h1 ? 'h1' : s.h2 ? 'h2' : s.h3 ? 'h3' : 'p';
  const setBlock = (v) => (v === 'p' ? chain().setParagraph().run() : chain().setHeading({ level: Number(v[1]) }).run());

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <B label="Undo (Ctrl+Z)" onClick={() => chain().undo().run()} disabled={!s.canUndo}>↶</B>
      <B label="Redo (Ctrl+Shift+Z)" onClick={() => chain().redo().run()} disabled={!s.canRedo}>↷</B>
      <span className="sep" />
      <select value={block} onChange={(e) => setBlock(e.target.value)} aria-label="Text style">
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>
      <span className="sep" />
      <B label="Bold (Ctrl+B)" active={s.bold} onClick={() => chain().toggleBold().run()}><b>B</b></B>
      <B label="Italic (Ctrl+I)" active={s.italic} onClick={() => chain().toggleItalic().run()}><i>I</i></B>
      <B label="Underline (Ctrl+U)" active={s.underline} onClick={() => chain().toggleUnderline().run()}><u>U</u></B>
      <B label="Strikethrough" active={s.strike} onClick={() => chain().toggleStrike().run()}><s>S</s></B>
      <span className="sep" />
      <B label="Bulleted list" active={s.bullet} onClick={() => chain().toggleBulletList().run()}>• List</B>
      <B label="Numbered list" active={s.ordered} onClick={() => chain().toggleOrderedList().run()}>1. List</B>
      <B label="Quote" active={s.quote} onClick={() => chain().toggleBlockquote().run()}>❝</B>
    </div>
  );
}
