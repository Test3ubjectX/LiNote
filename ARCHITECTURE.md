# Architecture

## Status and intent

Phase 0 implemented and validated the foundation described here on Fedora Linux 44 (x86_64). The architecture is no longer only a proposal, but it deliberately covers just the shell, the typed bridge, the SQLite store, and an isolated document-model prototype. Tabs, the production editor UI, session persistence, and filing workflows remain Phase 2–4 work. Decisions and their status live in [DECISIONS.md](DECISIONS.md).

## System shape

```text
React shell (src/app)
  ├─ Typed backend wrapper (src/lib/backend.ts)
  │    └─ Tauri commands (src-tauri/src/lib.rs)
  │         ├─ App metadata (name, version, schema version, database path)
  │         └─ SQLite store (crates/linote-store)
  │              └─ linote.db in the Tauri app-data directory
  └─ Editor model (src/editor)
       ├─ ProseMirror schema (rich canonical document)
       ├─ Plain-text projection and reconciliation
       ├─ .linote JSON envelope codec
       └─ Undo/redo through ProseMirror history
```

The frontend owns rendering, transient interaction state, and the editor document model. Rust owns the database, application data directory, and future filesystem/platform integration. The frontend never receives SQL, filesystem paths to open, or unrestricted commands; every command is typed and validated in Rust or in the store.

## Implemented boundaries

- **UI shell (`src/app`):** One window, a compact status/summary header, and a Phase 0 validation harness. It is intentionally not the final tabbed LiNote interface. It uses system UI fonts and light/dark theme tokens from `prefers-color-scheme`.
- **Backend bridge (`src/lib/backend.ts`):** The only module that calls Tauri `invoke`. Components call named functions, so command names and payload shapes stay in one place. Browser preview is detected explicitly and reported to the user instead of faking success.
- **Tauri command surface (`src-tauri/src/lib.rs`):** `app_info`, `create_validation_record`, `get_validation_record`, `update_validation_record`, `delete_validation_record`, and `count_validation_records`. The capability allowlist contains only `core:default`; no shell, filesystem, or SQL command is exposed. The CSP restricts scripts/styles to the app and permits only IPC plus the Vite dev websocket.
- **SQLite store (`crates/linote-store`):** Owns the `rusqlite` connection, applies migrations through `PRAGMA user_version`, enables foreign keys, WAL, a busy timeout, and normal synchronous mode, validates label/value bounds, and returns typed records. The database file is created in the app-data directory with `0600`; the directory is `0700` on Unix.
- **Editing state (`src/editor/editingState.ts`):** Creates a ProseMirror `EditorState` with the history plugin and replaces the whole document in a single transaction, so a plain-mode reconciliation is one undoable step.
- **Editor model (`src/editor/model`):** Schema, projection, reconciliation, and `.linote` codec. It has no React dependency and is tested directly with Vitest.

## Document model and mode semantics

The canonical document is a ProseMirror document tree. Phase 0's deliberately small schema contains:

- blocks: paragraphs, headings level 1–3, flat bullet lists, flat ordered lists, list items containing paragraphs;
- marks: bold, italic, underline, link (`href`), text colour, font size.

Nested lists, blockquotes, images, tables, and other nodes are not in the Phase 0 schema. Adding them requires extending the projection and reconciliation tests first.

Each note will have exactly one canonical in-memory document and one canonical persisted representation. Rich mode edits that document. Plain mode displays a **projection**; it is not a second source of truth.

### Plain projection

- Every leaf block (paragraph, heading, or paragraph inside a list item) becomes one line.
- Lines are joined with `"\n"`; inline text may not contain literal newlines in the Phase 0 schema.
- List markers are not included. A list item projects as its text, so plain mode is genuinely plain text.
- Projection is read-only and never mutates or replaces the document.

### Reconciliation policy

`applyPlainTextEdit(document, editedText)` rebuilds a new canonical document; it does not edit the old one. The algorithm is deterministic:

1. **Line anchors.** Lines whose text is byte-for-byte unchanged are copied exactly, including marks and block style. This prevents inserted text from matching unrelated characters in another block.
2. **Token anchors inside changed regions.** In a changed region, tokens (runs of whitespace, word characters, or punctuation) that are unchanged are anchored first.
3. **Character alignment between anchors.** Unchanged characters keep their original marks and source block. A full LCS table is capped at 1,000,000 cells; past the cap the changed region is treated as a contiguous replacement.
4. **Inserted characters** inherit marks from the nearest preceding character in the same line, otherwise the nearest following character, otherwise no marks. Typing after a space therefore uses the space's marks (usually none); typing inside a bold word keeps bold.
5. **Block style** comes from the line's first surviving character. A completely new line is a paragraph. Splitting a heading duplicates the heading level on both lines; splitting a paragraph duplicates the paragraph style.
6. **Separators.** Deleting a newline merges lines and the first line's block style wins while each character keeps its marks. Inserting a newline splits the line.
7. **Lists.** A list item line keeps its list type while edited. A newly inserted line between list items is a paragraph, which splits the list into two lists around it. Deleting an item line removes that item.
8. **Self-check.** After rebuilding, the document must project back to exactly the edited text or the operation fails instead of silently altering input.

### Known limitations

- A completely replaced line loses its old marks and becomes the default paragraph style. There is no cursor or selection in a plain textarea, so the system cannot know whether a wholesale rewrite means “keep the heading.”
- Formatting cannot be recovered for text whose original characters were deleted; only the text and formatting actually retained can be mapped.
- Ambiguous whitespace edits follow the anchored-token rule rather than an inferred cursor position. For example, text inserted after an existing space does not inherit the preceding word's bold.
- Alignment caps degrade large rewrites to contiguous replacement. This is deliberate to protect UI responsiveness; the result still reproduces the edited text exactly.
- The Phase 0 schema's flat-list limitation is a schema constraint, not a reconciliation guarantee for arbitrary future nodes.
- Undo/redo is validated at the editing-state level. Wiring it to keyboard shortcuts and toolbar controls belongs to Phase 2.

### Mode switching vs external formats

These are different operations and must not be conflated:

- **Mode switch:** the canonical rich document is retained; plain mode edits are reconciled back into it.
- **`.linote`:** the native, versioned JSON envelope for the canonical document (`format: "linote-document"`, `formatVersion: 1`, `schemaVersion: 1`). Round-tripping is tested for the Phase 0 schema.
- **TXT export:** plain text only; formatting is inherently lost.
- **Markdown export:** a defined subset; unsupported marks/nodes cannot be represented. Lossy export must be disclosed and must never silently overwrite the only rich source.

No file-save or export UI exists in Phase 0; those semantics remain Phase 4 work.

## Phase 0 validation schema

The validation table is intentionally unrelated to the future notes schema:

```sql
CREATE TABLE validation_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

`PRAGMA user_version` records schema version 1. A database with a newer version is rejected instead of downgraded. Phase 3 will replace this with `Note`, `SessionTab`, `Session`, `Setting`, and `PendingClose` tables, each introduced by a numbered migration.

## Planned data entities (Phase 3)

- `Note`: stable ID, canonical document payload, timestamps, optional saved path/format metadata, schema version.
- `SessionTab`: note ID, title, order, last active mode, optional cursor/selection state.
- `Session`: active tab ID and ordered open tabs.
- `Setting`: validated key/value for theme, accent, font family, font size, and editor preferences.
- `PendingClose`: temporary-note snapshot/tombstone and expiry deadline for the Undo window.

Do not store a plain-text projection as authoritative content. Document JSON will be stored as a bounded, validated payload; schema/version checks prevent silently loading an incompatible note.

## Actual project structure

```text
src/                     React shell, validation harness, typed backend wrapper
src/editor/model/        Schema, alignment, projection/reconciliation, .linote codec
src/editor/editingState.ts  Editor state and undo/redo
src-tauri/               Tauri 2 shell, commands, capabilities, icons
src-tauri/src/lib.rs     Typed command layer and application setup
crates/linote-store/     SQLite store, migrations, CRUD tests
tests/e2e/               Playwright browser smoke tests
```

Keep editor schema and mode mapping independent of React components; keep SQL and filesystem work in Rust; keep format codecs separate from the database.

## Testing architecture and boundaries

- **Vitest + Testing Library:** projection/reconciliation cases, alignment, serialization validation, undo/redo, command-wrapper arguments, and React shell behavior. `jsdom` supplies the DOM.
- **Cargo tests:** store CRUD, input validation, migration idempotence, schema downgrade rejection, and file persistence across reopen. `rusqlite` is built with the `bundled` feature, so these tests do not need a system SQLite development package.
- **Playwright:** runs the Vite production preview in Chromium and exercises mode switching, reconciliation, undo, and the browser fallback. It does not launch the native window; Tauri E2E requires `tauri-driver`/WebKitWebDriver and is deferred.
- **Manual smoke:** the release binary is launched on the current desktop session to prove the window and database initialization work.

## Operational concerns

Autosave should be debounced for responsiveness but flushed at mode changes, tab close, app shutdown, and before file export. Persistence failures must be visible and recoverable; do not mark a note clean until a successful commit. On database corruption, preserve the database for recovery and offer a safe recovery path instead of silently replacing it. Logs must exclude note text, filenames where avoidable, and secrets.

The SQLite path uses WAL and a five-second busy timeout. Phase 3 must add transactions around multi-row session updates and recovery tests for interrupted writes. The app performs no network calls in Phase 0.
