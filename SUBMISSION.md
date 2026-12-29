# Submission: Ajaia Docs

## Links

- **Live product:** _[<add deployed URL>](https://ajaia-docs-yrpe.onrender.com)_
- **Walkthrough video:** see `VIDEO_URL.txt`

## Test accounts

Password for all accounts: `password123`

- `alice@ajaia.test`: owns the welcome document
- `bob@ajaia.test`: editor on the welcome document
- `carol@ajaia.test`: nothing shared initially; use her to test granting access

## What's included

| Path | Contents |
| --- | --- |
| `README.md` | Overview, local setup and run instructions, deployment, feature list |
| `ARCHITECTURE.md` | Architecture note: decisions, priorities, scope cuts, next steps |
| `AI_WORKFLOW.md` | AI tools used, where they helped, what was changed, how it was verified |
| `SUBMISSION.md` | This file |
| `VIDEO_URL.txt` | Walkthrough video link |
| `server/` | Express API, SQLite schema and seed, auth, sanitising and file import |
| `client/` | React + TipTap frontend |
| `tests/api.test.js` | Automated API tests (`npm test`) |
| `samples/` | Example `.md`, `.txt` and `.docx` files for trying the import |
| `docs/screenshots/` | Screenshots of the editor, the shared document list and view-only mode |
| `Dockerfile`, `render.yaml` | Deployment configuration |
| `package.json`, `package-lock.json`, `vite.config.js`, `index.html` | Build configuration |

## Status

- **Working:** create, rename, edit, autosave, reopen and delete; rich text (bold, italic, underline, strikethrough, H1–H3, bulleted and numbered lists, quotes); .txt, .md and .docx import into a new document; sharing with Can edit / Can view roles, role change and revoke; owned and shared distinction; persistence; validation and error handling; conflict detection; 12 passing tests.
- **Incomplete or not built:** real-time co-editing, comments, version history, export, sign-up.
- **Next 2–4 hours:** Yjs real-time collaboration with presence, version history with restore, Markdown and PDF export, Postgres with persistent hosting, Playwright UI tests.
