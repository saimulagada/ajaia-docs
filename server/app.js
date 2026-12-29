import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { requireAuth, verifyPassword, newToken } from './auth.js';
import {
  sanitizeContent,
  fileToDocument,
  UserError,
  MAX_UPLOAD_BYTES,
  MAX_CONTENT_CHARS,
  MAX_TITLE_CHARS,
} from './content.js';

const ROLES = ['viewer', 'editor'];

export function createApp(db, { staticDir } = {}) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });
  const auth = requireAuth(db);

  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    createSession: db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
    listUsers: db.prepare('SELECT id, email, name FROM users ORDER BY name'),
    owned: db.prepare(
      `SELECT id, title, updated_at, 'owner' AS role FROM documents WHERE owner_id = ? ORDER BY updated_at DESC`
    ),
    sharedWithMe: db.prepare(
      `SELECT d.id, d.title, d.updated_at, s.role, u.name AS owner_name, u.email AS owner_email
         FROM document_shares s
         JOIN documents d ON d.id = s.document_id
         JOIN users u ON u.id = d.owner_id
        WHERE s.user_id = ? ORDER BY d.updated_at DESC`
    ),
    doc: db.prepare(
      `SELECT d.*, u.name AS owner_name, u.email AS owner_email
         FROM documents d JOIN users u ON u.id = d.owner_id WHERE d.id = ?`
    ),
    shareRole: db.prepare('SELECT role FROM document_shares WHERE document_id = ? AND user_id = ?'),
    insertDoc: db.prepare('INSERT INTO documents (owner_id, title, content) VALUES (?, ?, ?)'),
    deleteDoc: db.prepare('DELETE FROM documents WHERE id = ?'),
    shares: db.prepare(
      `SELECT u.id AS user_id, u.email, u.name, s.role FROM document_shares s
         JOIN users u ON u.id = s.user_id WHERE s.document_id = ? ORDER BY u.name`
    ),
    upsertShare: db.prepare(
      `INSERT INTO document_shares (document_id, user_id, role) VALUES (?, ?, ?)
       ON CONFLICT(document_id, user_id) DO UPDATE SET role = excluded.role`
    ),
    deleteShare: db.prepare('DELETE FROM document_shares WHERE document_id = ? AND user_id = ?'),
  };

  /** Resolve the caller's role on a document. Unknown and inaccessible docs both 404 so ids don't leak. */
  function loadDoc(req, minRole = 'viewer') {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new UserError('Document not found.', 404);
    const doc = q.doc.get(id);
    if (!doc) throw new UserError('Document not found.', 404);
    const role = doc.owner_id === req.user.id ? 'owner' : q.shareRole.get(id, req.user.id)?.role;
    if (!role) throw new UserError('Document not found.', 404);
    const rank = { viewer: 1, editor: 2, owner: 3 };
    if (rank[role] < rank[minRole]) {
      throw new UserError(
        minRole === 'owner' ? 'Only the owner can do that.' : 'You have view-only access to this document.',
        403
      );
    }
    return { doc, role };
  }

  const serialize = (doc, role) => ({
    id: doc.id,
    title: doc.title,
    content: doc.content,
    version: doc.version,
    role,
    owner: { id: doc.owner_id, name: doc.owner_name, email: doc.owner_email },
    createdAt: doc.created_at,
    updatedAt: doc.updated_at,
  });

  function validTitle(raw) {
    if (typeof raw !== 'string') throw new UserError('Title must be text.');
    const title = raw.trim();
    if (!title) throw new UserError('Title cannot be empty.');
    if (title.length > MAX_TITLE_CHARS) throw new UserError(`Title must be at most ${MAX_TITLE_CHARS} characters.`);
    return title;
  }

  // ---- auth ----
  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      throw new UserError('Email and password are required.');
    }
    const user = q.userByEmail.get(email.trim());
    if (!user || !verifyPassword(password, user.password_hash)) {
      throw new UserError('Incorrect email or password.', 401);
    }
    const token = newToken();
    q.createSession.run(token, user.id);
    res.json({ token, user: { id: user.id, email: user.email, name: user.name } });
  });

  app.post('/api/auth/logout', auth, (req, res) => {
    q.deleteSession.run(req.token);
    res.status(204).end();
  });

  app.get('/api/me', auth, (req, res) => res.json({ user: req.user }));
  app.get('/api/users', auth, (req, res) => res.json({ users: q.listUsers.all() }));

  // ---- documents ----
  app.get('/api/documents', auth, (req, res) => {
    res.json({ owned: q.owned.all(req.user.id), shared: q.sharedWithMe.all(req.user.id) });
  });

  app.post('/api/documents', auth, (req, res) => {
    const title = req.body?.title === undefined ? 'Untitled document' : validTitle(req.body.title);
    const { lastInsertRowid } = q.insertDoc.run(req.user.id, title, '');
    res.status(201).json(serialize(q.doc.get(lastInsertRowid), 'owner'));
  });

  app.post('/api/documents/import', auth, upload.single('file'), async (req, res) => {
    if (!req.file) throw new UserError('Choose a file to upload.');
    const { title, content } = await fileToDocument(req.file.originalname, req.file.buffer);
    if (content.length > MAX_CONTENT_CHARS) throw new UserError('That file is too large to import.');
    const { lastInsertRowid } = q.insertDoc.run(req.user.id, title, content);
    res.status(201).json(serialize(q.doc.get(lastInsertRowid), 'owner'));
  });

  app.get('/api/documents/:id', auth, (req, res) => {
    const { doc, role } = loadDoc(req);
    res.json(serialize(doc, role));
  });

  app.patch('/api/documents/:id', auth, (req, res) => {
    const { doc } = loadDoc(req, 'editor');
    const body = req.body || {};
    const fields = {};
    if (body.title !== undefined) fields.title = validTitle(body.title);
    if (body.content !== undefined) {
      if (typeof body.content !== 'string') throw new UserError('Content must be HTML text.');
      if (body.content.length > MAX_CONTENT_CHARS) throw new UserError('Document is too large to save.');
      fields.content = sanitizeContent(body.content);
    }
    if (!Object.keys(fields).length) throw new UserError('Nothing to update.');

    // Optimistic concurrency: a stale client gets a 409 instead of silently overwriting someone else's edit.
    if (body.version !== undefined && body.version !== doc.version) {
      throw new UserError('This document was changed by someone else. Reload to get the latest version.', 409);
    }
    const sets = Object.keys(fields).map((k) => `${k} = @${k}`).join(', ');
    db.prepare(
      `UPDATE documents SET ${sets}, version = version + 1, updated_at = datetime('now') WHERE id = @id`
    ).run({ ...fields, id: doc.id });
    const fresh = q.doc.get(doc.id);
    res.json(serialize(fresh, loadDoc(req).role));
  });

  app.delete('/api/documents/:id', auth, (req, res) => {
    const { doc } = loadDoc(req, 'owner');
    q.deleteDoc.run(doc.id);
    res.status(204).end();
  });

  // ---- sharing (owner only) ----
  app.get('/api/documents/:id/shares', auth, (req, res) => {
    const { doc } = loadDoc(req, 'owner');
    res.json({ shares: q.shares.all(doc.id) });
  });

  app.post('/api/documents/:id/shares', auth, (req, res) => {
    const { doc } = loadDoc(req, 'owner');
    const { email, role = 'viewer' } = req.body || {};
    if (typeof email !== 'string' || !email.trim()) throw new UserError('Enter an email address to share with.');
    if (!ROLES.includes(role)) throw new UserError('Role must be "viewer" or "editor".');
    const target = q.userByEmail.get(email.trim());
    if (!target) throw new UserError(`No user found with email ${email.trim()}.`, 404);
    if (target.id === doc.owner_id) throw new UserError('You already own this document.');
    q.upsertShare.run(doc.id, target.id, role);
    res.status(201).json({ shares: q.shares.all(doc.id) });
  });

  app.delete('/api/documents/:id/shares/:userId', auth, (req, res) => {
    const { doc } = loadDoc(req, 'owner');
    q.deleteShare.run(doc.id, Number(req.params.userId));
    res.json({ shares: q.shares.all(doc.id) });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  // ---- frontend ----
  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(staticDir, 'index.html')));
  }

  // ---- errors ----
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof UserError) return res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than the 2 MB limit.' : err.message;
      return res.status(400).json({ error: msg });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side.' });
  });

  return app;
}
