import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from './auth.js';

export const SEED_USERS = [
  { email: 'alice@ajaia.test', name: 'Alice Owner' },
  { email: 'bob@ajaia.test', name: 'Bob Collaborator' },
  { email: 'carol@ajaia.test', name: 'Carol Viewer' },
];
export const SEED_PASSWORD = 'password123';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS document_shares (
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (document_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id);
CREATE INDEX IF NOT EXISTS idx_shares_user ON document_shares(user_id);
`;

/** Open (or create) the database, apply the schema and seed demo users. */
export function openDb(file = process.env.DB_PATH || 'data/app.db') {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  seed(db);
  return db;
}

function seed(db) {
  const insert = db.prepare(
    'INSERT OR IGNORE INTO users (email, name, password_hash) VALUES (?, ?, ?)'
  );
  const hash = hashPassword(SEED_PASSWORD);
  for (const u of SEED_USERS) insert.run(u.email, u.name, hash);

  // Give a fresh install one welcome document shared with Bob so the sharing flow is visible immediately.
  const count = db.prepare('SELECT COUNT(*) AS n FROM documents').get().n;
  if (count === 0) {
    const alice = db.prepare('SELECT id FROM users WHERE email = ?').get(SEED_USERS[0].email);
    const bob = db.prepare('SELECT id FROM users WHERE email = ?').get(SEED_USERS[1].email);
    const { lastInsertRowid } = db
      .prepare('INSERT INTO documents (owner_id, title, content) VALUES (?, ?, ?)')
      .run(
        alice.id,
        'Welcome to Ajaia Docs',
        '<h1>Welcome to Ajaia Docs</h1><p>This document is owned by <strong>Alice</strong> and shared with <em>Bob</em> as an editor.</p><ul><li><p>Try <strong>bold</strong>, <em>italic</em> and <u>underline</u></p></li><li><p>Headings and lists are supported too</p></li></ul>'
      );
    db.prepare('INSERT INTO document_shares (document_id, user_id, role) VALUES (?, ?, ?)').run(
      lastInsertRowid,
      bob.id,
      'editor'
    );
  }
}
