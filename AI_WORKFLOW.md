# AI Workflow

## Tools Used

I used **Claude Code** in VS Code throughout the development process. It helped me with project setup, writing and improving code, creating test cases, debugging issues, and preparing documentation.

## How AI Helped Me During Development

- **Project setup and basic code:** Claude Code helped me quickly set up the Express backend, SQLite database, React components, and CSS. This saved a lot of time that I would otherwise have spent writing repetitive code.
- **Writing test cases:** I used AI to create test cases for different user roles, including owner, editor, viewer, and users without access. It also helped identify edge cases involving file uploads, validation, and version conflicts.
- **Working with libraries:** I used AI assistance to understand and integrate libraries such as TipTap v3, Mammoth for Word documents, and Marked for Markdown content.
- **Browser testing:** I used Playwright MCP to test the application by logging in with different user accounts, sharing documents, importing files, and checking read-only access. I also saved screenshots of important test scenarios.

## What I Changed or Improved

Although AI helped generate much of the initial code, I reviewed the implementation and made several changes when I noticed problems.

- **Unwanted save when opening a document:** I noticed that the editor was showing an unsaved changes message even when I hadn't edited anything. After investigating, I found that TipTap's trailing-node plugin was modifying the document during loading. I disabled that plugin, added a check to avoid saving unchanged content, and prevented viewers from triggering save operations.
- **Choosing the content format:** I decided to store sanitised HTML instead of ProseMirror JSON. This made it easier to handle imported documents, editor content, and future exports using a consistent format.
- **Handling save conflicts:** Initially, saving changes directly on every edit could cause conflicts between autosave and document renaming. I improved this by introducing a serialized save queue and version-based concurrency checks. If a conflict occurs, the application displays a reload notification.
- **Improving document security:** I changed inaccessible document responses to return 404 instead of 403. This prevents users from checking whether a particular document ID exists.
- **Fixing circular imports:** I moved the router helper from `App.jsx` into a separate `router.js` file to avoid circular dependencies.
- **Keeping the scope manageable:** I decided not to implement real-time collaboration using Yjs within the available development time. Instead, I documented it as a possible future improvement.

## How I Tested and Verified the Application

I didn't rely only on AI-generated code. I tested the application to make sure the important features worked as expected.

- **Automated testing:** I wrote and ran 12 API tests using Vitest and Supertest with an in-memory database. These tests covered user permissions, content sanitisation, input validation, version conflicts, and the three supported import formats.
- **Manual browser testing:** I tested the complete workflow, starting with login and opening a document. I applied bold formatting, checked autosave, refreshed the browser, and verified that the content and formatting were still there. I then shared the document with Carol as a viewer, imported a Markdown file, and logged in as Carol to verify that the shared document appeared correctly in the shared documents section and opened in read-only mode.
- **Reviewing the code:** I went through the generated code before accepting it, paying particular attention to document access permissions and the HTML sanitisation logic because these areas are important for application security.

Overall, AI helped me speed up development and explore solutions more quickly, but I still had to review the code, understand the issues, make technical decisions, and verify that everything worked correctly.