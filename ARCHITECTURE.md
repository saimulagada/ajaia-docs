# Architecture note

## Shape of the system

```
Browser (React + TipTap)  ──JSON / multipart──▶  Express API  ──▶  SQLite (better-sqlite3)
        ▲                                              │
        └──────── static build served by the same Node process
```

One Node process serves the API and the built frontend. With one deployable unit there's no CORS and no second service to keep alive, and it runs on any free Docker host.

## Key decisions

| Decision | Why | Trade-off |
| --- | --- | --- |
| **TipTap (ProseMirror) editor** | A proper document model with schema-enforced structure. Bold, italic, underline, headings and lists come from StarterKit, so my time went into the product rather than `contenteditable` bugs. | About 200 KB gzipped of JS. Fine for an internal tool. |
| **Store sanitised HTML** | TipTap reads and writes HTML, and imported .md and .docx files convert naturally to HTML. One format covers the editor, imports and future exports. Everything passes through one allowlist sanitiser (`server/content.js`) that matches what the editor can produce, so no stored XSS. | Less structured than ProseMirror JSON. Fine at this scale. |
| **SQLite** | No external service for reviewers to set up or pay for, and real SQL constraints (FKs, `CHECK (role IN …)`, composite PK on shares). | Single-writer and needs a persistent disk. The schema is portable to Postgres with no logic changes. |
| **Seeded users + real sessions** | The prompt allows mocked auth. I kept real password hashing (scrypt) and bearer-token sessions so access control is exercised honestly, but skipped sign-up and password reset. | No account creation. |
| **Owner + per-document role (`viewer` / `editor`)** | The minimum sharing model that is still useful, and it covers the "role-based permissions" stretch at low cost. All checks live in one function (`loadDoc` in `server/app.js`). | No groups, link sharing or transfer of ownership. |
| **404 for no-access** | Users can't probe which document ids exist. | Slightly less helpful message for a mistyped link. |
| **Autosave + optimistic concurrency** | Users expect Docs-style autosave. Saves run through a single client-side queue, so rename, autosave and navigation never race. Each save sends the `version` it was based on, and a stale save gets a 409 and a reload banner. | No merging: the second writer must reload. Real-time co-editing would replace this. |
| **Import creates a new document** | The simplest product-relevant flow ("bring my existing notes in"). .docx goes through `mammoth`, .md through `marked`, and .txt is escaped into paragraphs. All output is sanitised and headings are clamped to H1–H3. | No import-into-existing-doc or attachments. |

## What I prioritised

1. **A correct core loop** (create → edit → autosave → reopen) with a trustworthy save indicator. Losing work is the worst failure for a docs product.
2. **Server-enforced access control**, covered by tests. The UI hides controls, but the API is the real boundary.
3. **Clear failure messages:** unsupported file type, file too large, empty title, unknown share email, view-only edit attempt, save conflict, network failure.

## Deliberately out of scope

- Real-time collaboration (CRDT/Yjs + WebSockets). This is the biggest piece of work and the riskiest to half-build.
- Comments, suggestions, version history, export.
- Sign-up, password reset, email notifications for shares.
- Pagination and search on the document list.

## Next 2–4 hours

1. **Real-time co-editing with Yjs** (`@tiptap/extension-collaboration` + `y-websocket`), plus presence avatars. This replaces the 409 conflict path.
2. **Version history:** snapshot content on each save (or every N minutes) into a `document_versions` table, with a restore button.
3. **Export to Markdown and PDF**, and import into an existing document.
4. **Postgres + persistent hosting** (Neon or Supabase free tier), and session expiry.
5. **Frontend tests** (Playwright) for the share and view-only flows.

## Testing

`tests/api.test.js` runs the real Express app against an in-memory SQLite database with seeded users. It covers:

- auth rejection
- create → rename → edit → reopen with formatting preserved
- sanitising of scripts, event handlers and `javascript:` links
- title validation
- 409 on stale saves
- the full owner / editor / viewer / no-access matrix, including revoke
- sharing errors (unknown email, bad role)
- .md and .txt import, and rejection of unsupported types
