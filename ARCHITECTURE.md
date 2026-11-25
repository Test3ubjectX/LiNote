# Architecture

## Status and intent

Phase 0 implemented and validated the foundation on Fedora Linux 44 (x86_64). Phase 1 adds the design system and complete application shell as a visual interface. The rich-text editor and document lifecycle do not exist yet; the shell's tabs, menus, toolbar, and statistics are presentation state only. Decisions and their status live in [DECISIONS.md](DECISIONS.md).

## System shape

```text
React root (src/main.tsx, src/Root.tsx)
  ├─ #/prototype (lazy) ── Phase 0 validation harness
  │                           ├─ document model demo
  │                           ├─ SQLite round-trip demo
  │                           └─ typed backend status
  └─ Application shell (src/ui)
       ├─ ThemeProvider / appearance settings service
       ├─ TabBar → TabItem
       ├─ MenuBar → MenuDropdown → ThemeSelector
       ├─ FormattingToolbar → ToolbarButton / ColourPicker
       ├─ EditorWorkspace (placeholder, role=tabpanel)
       └─ StatusBar
            └─ typed backend wrapper (src/lib/backend.ts)
                 └─ Tauri commands → linote-store → linote.db

Editor model (src/editor)
  ├─ ProseMirror schema, projection, reconciliation, .linote codec
  └─ editing state and history
```

The frontend owns rendering, transient UI state, appearance preferences, and the editor document model. Rust owns the database, application data directory, and future filesystem/platform integration. The frontend never receives SQL, filesystem paths to open, or unrestricted commands.

## Application shell architecture

- **`ApplicationShell`** composes the five fixed regions and owns the minimum cross-region state: placeholder tabs from `usePlaceholderTabs` and whether the appearance popover is open. It does not own editor or document data.
- **`TabBar` / `TabItem`** render representative notes and support selection, close, new-tab, unsaved indicators, horizontal overflow, and roving tab keyboard navigation. Closing/adding changes array state only; there is no persistence or document creation. The component shape leaves room for drag/reorder, context menus, and middle-click close later.
- **`MenuBar` / `MenuDropdown`** implement the top-level File/Edit/View/Format/Help menus, disabled planned commands, roving focus, arrow navigation, Escape/outside-click dismissal, and the single enabled View action that opens appearance settings.
- **`FormattingToolbar`** is a visual control surface with grouped marks, colour swatches, selects, list/link/alignment toggles, and a `Preview` badge. Its pressed state is local to the toolbar and never claims to edit a document.
- **`EditorWorkspace`** occupies all remaining height, uses the editor surface token, and renders an honest empty state. It is a `tabpanel` labelled by the active tab. Phase 2 replaces only its inner surface with the real editor.
- **`StatusBar`** renders placeholder line/column, word/character counts, encoding, zoom, and a save state derived from the current tab's visual `unsaved` flag. It performs no document statistics.
- **Reusable primitives:** `IconButton` (label + tooltip + size), `ToolbarButton`, `ColourPicker`, and `Separator`. They keep accessible naming and hit-area rules in one place.

State deliberately stays local: no global store, no context for tabs, and no premature document service. The appearance context is the only global context because theme and accent cross every component.

## Theme architecture

- `appearanceSettings.ts` holds the data model, defaults, validation, preset accents, contrast calculation, and a `SettingsStorage` adapter. It is the only module that knows the persistence key (`linote.appearance.v1`) and currently uses `localStorage`, with an in-memory fallback.
- `ThemeProvider` loads preferences once, resolves `system` against `matchMedia('(prefers-color-scheme: dark)')`, subscribes to system changes, applies `data-theme` plus accent custom properties to `document.documentElement`, and saves non-critical preferences.
- `ThemeSelector` is a dialog popover with native radio groups for theme and accent, plus a custom colour input. It owns no persistence and calls the context setters.
- CSS tokens in `src/ui/styles/tokens.css` define light and dark palettes. Components use semantic variables only, so a theme switch does not require component changes.
- Accent contrast is computed with WCAG relative luminance; presets have separate light/dark values so accent text stays readable.

This service is intentionally small and replaceable. Phase 4 can move its storage implementation to the Rust/SQLite settings table without changing `ThemeProvider` or any component.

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

No file-save or export UI exists; those semantics remain Phase 4 work.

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
src/app/                 Application entry wrapper and shell tests
src/ui/components/       Shell regions and reusable controls
src/ui/menus/            Menu definitions and enabled/disabled policy
src/ui/styles/           Tokens, base reset, shell and control styles
src/ui/theme/            Appearance settings service, provider, selector
src/ui/workspace/        In-memory placeholder tabs
src/dev/                 Phase 0 validation harness at #/prototype
src/editor/model/        Schema, alignment, projection/reconciliation, .linote codec
src/editor/editingState.ts  Editor state and undo/redo
src/lib/backend.ts       Typed wrapper around the Tauri command surface
src-tauri/               Tauri 2 shell, commands, capabilities, icons
crates/linote-store/     SQLite store, migrations, CRUD tests
tests/e2e/               Playwright browser tests for the shell and prototype
docs/screenshots/        Verified interface screenshots
```

Keep editor schema and mode mapping independent of React components; keep SQL and filesystem work in Rust; keep format codecs separate from the database.

## Testing architecture and boundaries

- **Vitest + Testing Library:** design-system and appearance settings, theme resolution/system changes, tabs, menus, toolbar states, status bar, shell ordering, persistence, and the preserved Phase 0 prototype. `jsdom` supplies the DOM.
- **Cargo tests:** store CRUD, input validation, migration idempotence, schema downgrade rejection, and file persistence across reopen. `rusqlite` is built with the `bundled` feature.
- **Playwright:** runs the Vite production preview in Chromium: region order, menu dismissal, theme/accent persistence, narrow layout, and the prototype route. It does not launch the native window; Tauri E2E requires `tauri-driver`/WebKitWebDriver and is deferred.
- **Manual smoke:** the release binary was launched on Fedora 44 and its active window was captured and inspected in the light theme. Dark and narrow layouts were inspected in the Chromium preview.

## Operational concerns

Autosave should be debounced for responsiveness but flushed at mode changes, tab close, app shutdown, and before file export. Persistence failures must be visible and recoverable; do not mark a note clean until a successful commit. On database corruption, preserve the database for recovery and offer a safe recovery path instead of silently replacing it. Logs must exclude note text, filenames where avoidable, and secrets; see [LOGGING.md](LOGGING.md).

The SQLite path uses WAL and a five-second busy timeout. Phase 3 must add transactions around multi-row session updates and recovery tests for interrupted writes. The Phase 1 shell makes no network calls. Appearance preferences are the only persisted frontend state and contain no note content.
