import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import { openDb, SEED_PASSWORD } from '../server/db.js';
import { createApp } from '../server/app.js';

let app;

async function login(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: SEED_PASSWORD });
  expect(res.status).toBe(200);
  return { Authorization: `Bearer ${res.body.token}` };
}

beforeEach(() => {
  app = createApp(openDb(':memory:'));
});

describe('auth', () => {
  it('rejects bad credentials and unauthenticated requests', async () => {
    const bad = await request(app).post('/api/auth/login').send({ email: 'alice@ajaia.test', password: 'nope' });
    expect(bad.status).toBe(401);
    expect((await request(app).get('/api/documents')).status).toBe(401);
  });
});

describe('documents', () => {
  it('creates, renames, edits and reopens a document with formatting preserved', async () => {
    const alice = await login('alice@ajaia.test');
    const created = await request(app).post('/api/documents').set(alice).send({ title: 'Plan' });
    expect(created.status).toBe(201);

    const html = '<h2>Goals</h2><p><strong>Bold</strong> <em>it</em> <u>u</u></p><ol><li><p>one</p></li></ol>';
    const saved = await request(app)
      .patch(`/api/documents/${created.body.id}`)
      .set(alice)
      .send({ title: 'Q1 Plan', content: html, version: created.body.version });
    expect(saved.status).toBe(200);
    expect(saved.body.version).toBe(created.body.version + 1);

    const reopened = await request(app).get(`/api/documents/${created.body.id}`).set(alice);
    expect(reopened.body.title).toBe('Q1 Plan');
    expect(reopened.body.content).toBe(html);
  });

  it('strips scripts and unsafe attributes from saved content', async () => {
    const alice = await login('alice@ajaia.test');
    const { body } = await request(app).post('/api/documents').set(alice).send({});
    const res = await request(app)
      .patch(`/api/documents/${body.id}`)
      .set(alice)
      .send({ content: '<p onclick="x()">hi</p><script>alert(1)</script><a href="javascript:x">l</a>' });
    expect(res.body.content).toBe('<p>hi</p><a>l</a>');
  });

  it('validates titles', async () => {
    const alice = await login('alice@ajaia.test');
    const res = await request(app).post('/api/documents').set(alice).send({ title: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/empty/);
  });

  it('returns 409 when saving on top of a stale version', async () => {
    const alice = await login('alice@ajaia.test');
    const { body } = await request(app).post('/api/documents').set(alice).send({});
    await request(app).patch(`/api/documents/${body.id}`).set(alice).send({ content: '<p>a</p>', version: 1 });
    const stale = await request(app).patch(`/api/documents/${body.id}`).set(alice).send({ content: '<p>b</p>', version: 1 });
    expect(stale.status).toBe(409);
  });
});

describe('sharing and access control', () => {
  it('enforces owner / editor / viewer / no-access boundaries', async () => {
    const alice = await login('alice@ajaia.test');
    const bob = await login('bob@ajaia.test');
    const carol = await login('carol@ajaia.test');
    const { body: doc } = await request(app).post('/api/documents').set(alice).send({ title: 'Secret' });
    const url = `/api/documents/${doc.id}`;

    // Before sharing: Bob cannot even see that it exists.
    expect((await request(app).get(url).set(bob)).status).toBe(404);

    await request(app).post(`${url}/shares`).set(alice).send({ email: 'bob@ajaia.test', role: 'editor' }).expect(201);
    await request(app).post(`${url}/shares`).set(alice).send({ email: 'carol@ajaia.test', role: 'viewer' }).expect(201);

    // Shared docs show up under "shared", not "owned".
    const bobList = await request(app).get('/api/documents').set(bob);
    expect(bobList.body.shared.map((d) => d.id)).toContain(doc.id);
    expect(bobList.body.owned.map((d) => d.id)).not.toContain(doc.id);

    // Editor can edit; viewer can read but not edit; neither can share or delete.
    expect((await request(app).patch(url).set(bob).send({ content: '<p>bob</p>' })).status).toBe(200);
    expect((await request(app).get(url).set(carol)).body.content).toBe('<p>bob</p>');
    expect((await request(app).patch(url).set(carol).send({ content: '<p>c</p>' })).status).toBe(403);
    expect((await request(app).post(`${url}/shares`).set(bob).send({ email: 'carol@ajaia.test' })).status).toBe(403);
    expect((await request(app).delete(url).set(bob)).status).toBe(403);

    // Revoking access removes it.
    const carolId = (await request(app).get('/api/me').set(carol)).body.user.id;
    await request(app).delete(`${url}/shares/${carolId}`).set(alice).expect(200);
    expect((await request(app).get(url).set(carol)).status).toBe(404);
  });

  it('rejects sharing with unknown users or invalid roles', async () => {
    const alice = await login('alice@ajaia.test');
    const { body: doc } = await request(app).post('/api/documents').set(alice).send({});
    const unknown = await request(app).post(`/api/documents/${doc.id}/shares`).set(alice).send({ email: 'x@y.z' });
    expect(unknown.status).toBe(404);
    const badRole = await request(app)
      .post(`/api/documents/${doc.id}/shares`)
      .set(alice)
      .send({ email: 'bob@ajaia.test', role: 'admin' });
    expect(badRole.status).toBe(400);
  });
});

describe('file import', () => {
  it('turns a markdown file into a new editable document', async () => {
    const alice = await login('alice@ajaia.test');
    const res = await request(app)
      .post('/api/documents/import')
      .set(alice)
      .attach('file', Buffer.from('# Notes\n\nSome **bold** text\n\n- a\n- b\n'), 'meeting-notes.md');
    expect(res.status).toBe(201);
    expect(res.body.title).toBe('meeting-notes');
    expect(res.body.content).toContain('<h1>Notes</h1>');
    expect(res.body.content).toContain('<strong>bold</strong>');
    expect(res.body.content).toContain('<li>a</li>');
  });

  it('imports plain text as paragraphs and escapes markup', async () => {
    const alice = await login('alice@ajaia.test');
    const res = await request(app)
      .post('/api/documents/import')
      .set(alice)
      .attach('file', Buffer.from('line <b>1</b>\n\npara 2'), 'a.txt');
    expect(res.body.content).toBe('<p>line &lt;b&gt;1&lt;/b&gt;</p><p>para 2</p>');
  });

  it('imports a .docx file preserving headings and bold', async () => {
    const alice = await login('alice@ajaia.test');
    const docx = fs.readFileSync(new URL('../samples/project-brief.docx', import.meta.url));
    const res = await request(app).post('/api/documents/import').set(alice).attach('file', docx, 'project-brief.docx');
    expect(res.status).toBe(201);
    expect(res.body.content).toContain('<h1>Project Brief</h1>');
    expect(res.body.content).toContain('<strong>Key point in bold</strong>');
  });

  it('rejects a corrupt .docx with a clear message', async () => {
    const alice = await login('alice@ajaia.test');
    const res = await request(app).post('/api/documents/import').set(alice).attach('file', Buffer.from('nope'), 'x.docx');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/could not be read/);
  });

  it('rejects unsupported file types with a clear message', async () => {
    const alice = await login('alice@ajaia.test');
    const res = await request(app)
      .post('/api/documents/import')
      .set(alice)
      .attach('file', Buffer.from('%PDF'), 'report.pdf');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/\.txt, \.md or \.docx/);
  });
});
