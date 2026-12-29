# AI workflow note

> _Draft based on how this project was actually built. Review it and adjust it to your own words and experience before submitting._

## Tools used

- **Claude Code** (Anthropic's agentic coding CLI, in VS Code): scaffolding, implementation, test writing, browser-driven verification through the Playwright MCP integration, and drafting docs.

## Where AI materially sped things up

- **Scaffolding and boilerplate:** the Express routes, SQLite schema, React components and CSS were produced in minutes instead of an hour or more.
- **Test matrix:** writing the owner / editor / viewer / no-access access-control tests, plus the edge cases (sanitising, stale versions, bad uploads).
- **Library glue:** TipTap v3 APIs (`useEditorState`, StarterKit configuration), `mammoth` for .docx, and `marked` for Markdown.
- **Manual QA via a driven browser:** logging in as each seeded user, sharing, importing a file and checking view-only mode, with screenshots saved to `docs/screenshots/`.

## What I changed or rejected

- **Spurious save on open:** TipTap v3's StarterKit includes a trailing-node plugin that changes the document the moment it loads. Browser testing showed "Unsaved changes…" without any edit, which would also have sent a write (and a 403 error) for view-only users. Fixed by disabling `trailingNode`, skipping saves when the HTML is unchanged, and never saving for viewers.
- **Content format:** chose sanitised HTML over ProseMirror JSON so imports, the editor and future exports share one format, with a sanitiser allowlist matched to the editor's schema.
- **Save race conditions:** a naive "PATCH on every change" approach would race rename against autosave and could overwrite collaborators. Replaced it with a single serialized save queue plus version-based optimistic concurrency (409 → reload banner).
- **Access errors:** inaccessible documents return 404, not 403, so document ids can't be probed.
- **Circular import:** moved the router helper out of `App.jsx` into `router.js` so modules don't import each other.
- **Scope:** declined to start real-time collaboration (Yjs) inside the timebox and documented it as the next step.

## How I verified correctness, UX quality and reliability

- **Automated:** 12 API tests (Vitest + Supertest) run against the real Express app with an in-memory DB. They cover access control, sanitising, validation, conflicts and all three import formats.
- **Manual, end to end in a browser:** login → open doc → bold formatting → autosave → hard reload (content and formatting persisted) → share with Carol as viewer → import a .md file → sign in as Carol → doc listed under "Shared with me" → read-only editor with banner. No console errors or warnings.
- **Code review:** read every generated file before keeping it, especially the authorization function (`loadDoc`) and the sanitiser allowlist, since those are the security boundaries.
