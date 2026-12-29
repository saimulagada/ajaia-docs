# Ajaia Docs

A lightweight collaborative document editor: create and format documents, import files, and share them with other users as editors or viewers.

**Live demo:** _[<add your deployed URL here>_](https://ajaia-docs-yrpe.onrender.com)

## Demo accounts

All seeded accounts use the password **`password123`**.

Testing Credentials are: 

email: "alice@ajaia.test",
password: "password123"


| Account | Starting state |
| --- | --- |
| `alice@ajaia.test` | Owns "Welcome to Ajaia Docs" |
| `bob@ajaia.test` | Has **edit** access to Alice's welcome doc |
| `carol@ajaia.test` | Nothing shared yet. Use her to test granting access |

**Suggested review flow:** sign in as Alice, open the welcome doc, click **Share**, and add `carol@ajaia.test` as *Can view*. Sign out, sign in as Carol, and the doc appears under **Shared with me** in read-only mode. Bob can edit the same doc.

## Features

- **Documents:** create, rename (click the title), edit, delete (owner only) and reopen. Changes autosave about 0.7 s after you stop typing, with a visible save status.
- **Rich text:** bold, italic, underline, strikethrough, headings H1–H3, bulleted and numbered lists, quotes, and undo/redo. Keyboard shortcuts work too (Ctrl+B, Ctrl+I, Ctrl+U).
- **File import:** **.txt, .md and .docx files, up to 2 MB**. Each upload becomes a new document you own. Markdown and Word headings, lists and emphasis are preserved. Other file types are rejected with a clear message. Sample files are in [`samples/`](samples/).
- **Sharing:** the owner grants access by email with a **Can edit** or **Can view** role, can change the role, and can revoke access. The document list separates **My documents** from **Shared with me** and shows role badges.
- **Access control is enforced on the server.** Users without access get a 404, so they can't tell whether a document exists. Viewers get a 403 if they try to edit, and only the owner can share or delete.
- **Conflict safety:** every save carries a document version. If someone else saved first, you see a "reload" banner instead of silently overwriting their work.

## Run locally

Requires **Node 20+**.

```bash
npm install
npm run dev        # API on :3001 + Vite dev server on :5173 (proxying /api)
```

Open http://localhost:5173.

Production-style run (one process serves both the API and the built frontend):

```bash
npm run build
npm start          # http://localhost:3001
```

Run the tests:

```bash
npm test
```

### Configuration

| Env var | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | HTTP port |
| `DB_PATH` | `data/app.db` | SQLite file. Created and seeded on first start |

To reset the demo data, delete `data/app.db`.

## Deploy

The repo includes a `Dockerfile` and a `render.yaml` blueprint.

**Render (free):** push to GitHub, then in Render choose **New → Blueprint** and select the repo. It builds the Dockerfile and serves the app on the URL Render assigns.

> On Render's free plan the disk is ephemeral. The SQLite file is re-created and re-seeded whenever the service restarts or redeploys, and free services sleep after inactivity, so the first request can take about 30 s. That is acceptable for a demo. For real use, attach a persistent disk at `/app/data` or swap SQLite for Postgres (see ARCHITECTURE.md).

Any Docker host works the same way: `docker build -t ajaia-docs . && docker run -p 3001:3001 ajaia-docs`.

## Project layout

```
server/        Express API: app.js (routes + access control), db.js (schema + seed),
               auth.js (passwords + sessions), content.js (sanitising + file import)
client/        React app: DocList, DocEditor (TipTap + autosave queue), ShareDialog, Login
tests/         API tests (Vitest + Supertest) against an in-memory SQLite DB
samples/       Example files to try the import feature
docs/          Screenshots
```

## Status

**Working end to end:** login, create, rename, edit, autosave and reopen; rich-text formatting; .txt, .md and .docx import; sharing with viewer and editor roles plus revoke; owned and shared lists; persistence across refreshes; server-side validation and sanitising; API tests; Docker deployment.

**Not built (deliberately):** real-time co-editing, comments, version history, export, user sign-up, password reset. See ARCHITECTURE.md for the reasoning and what comes next.
