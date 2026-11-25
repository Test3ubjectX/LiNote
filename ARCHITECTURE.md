# Architecture

## Status and intent

Phase 0 validated the foundation; Phase 1 built the design system and shell; Phase 2 turns the editor placeholder into the production rich/plain editing engine. Document persistence, session restoration, file operations, and full tab lifecycle remain Phase 3–4 work. Decisions and their status live in [DECISIONS.md](DECISIONS.md).

## System shape

```text
React root (src/main.tsx, src/Root.tsx)
  ├─ #/prototype (lazy) ── Phase 0 validation harness
  └─ Application shell (src/ui)
       ├─ ThemeProvider / appearance settings service
       ├─ TabBar / MenuBar / FormattingToolbar / StatusBar
       ├─ EditorWorkspace
       │    ├─ RichTextEditor → ProseMirror EditorView + EditorState
       │    └─ PlainTextEditor → textarea over a plain projection
       └─ useWorkspace (per-tab in-memory EditorSession)
            └─ typed backend wrapper → Tauri → linote-store → linote.db

Editor core (src/editor)
  ├─ model/schema.ts       ProseMirror schema v2
  ├─ model/document.ts     flatten/projection/reconciliation/.linote codec
  ├─ model/{alignment,links,textStyle}.ts
  ├─ commands.ts           formatting, lists, alignment, links
  ├─ editorState.ts        history, keymaps, placeholder plugin
  ├─ statistics.ts         line/column, words, characters
  └─ view/                 EditorView adapter, plain editor, link dialog
```

The frontend owns rendering, editing state, and the canonical document model. Rust owns the database, app-data directory, and future filesystem/platform integration. There is one canonical document; the rich view and plain projection are interfaces to it, not separate stores.

## Application shell integration

- **`useWorkspace`** is Phase 2's temporary session store. Each placeholder tab owns an `EditorSession`:
  - `state`: ProseMirror `EditorState` (canonical document, selection, history).
  - `baseline`: document used to compute the editor-dirty state.
  - `mode`: `rich` or `plain` (view state, never serialized).
  - `draft`/`projection`/`plainCaret`: plain-mode projection, original projection, and caret.
  - `dirty` and `zoom`.
- Tabs and sessions live in memory only. Adding/closing/switching preserves content within the running process; nothing is saved, restored, or synchronized to SQLite. This is explicitly not Phase 3 tab lifecycle work.
- **`ApplicationShell`** wires the session to the toolbar, menus, status bar, link dialog, zoom shortcuts, and focus. It does not own document JSON.
- **`RichTextEditor`** mounts one `EditorView` and forwards transactions to `useWorkspace`. The view is kept mounted while plain mode is active (hidden) so rich selection/history survive mode switches.
- **`PlainTextEditor`** is a real textarea editing the projection. Its changes remain a draft until the user switches back to rich mode.
- **`FormattingToolbar`** derives every active state from the current `EditorState` and dispatches ProseMirror commands/transactions. It is disabled in plain mode; the mode switch remains available.
- **`MenuBar`** enables only actions that exist: New tab, Appearance, Undo/Redo when rich history is available, and View zoom. Other commands stay visibly disabled.
- **`StatusBar`** receives calculated statistics, mode, zoom, and dirty state. It never claims content was saved; a clean note is a “Temporary note”.

## Editor technology: raw ProseMirror

The production editor uses ProseMirror directly (`prosemirror-view`, `prosemirror-commands`, `prosemirror-keymap`, `prosemirror-schema-list`) rather than Tiptap (D-025).

Reasons:

- the validated custom schema is already the canonical source of truth; Tiptap's extension defaults use different node names and would require a translation layer or a schema rewrite;
- the plain-text reconciliation engine is coupled to the exact schema and needs direct control over marks/blocks;
- toolbar commands, selection state, and link validation are small and explicit with ProseMirror commands;
- fewer dependency and version-compatibility surfaces;
- the React adapter is a small mount/sync component (about 100 lines).

Tiptap's convenience benefits are real but would be offset by custom-extension work for this schema. The trade-off is more explicit command and view code in LiNote. Revisit only if the editor UI grows substantially.

## Canonical document model (schema version 2)

The document is a ProseMirror tree. Phase 2 supports:

- **Blocks:** paragraphs, headings 1–3, flat bullet lists, flat ordered lists. Paragraphs and headings carry an `align` attribute (`left`, `center`, `right`); list-item paragraphs do too.
- **Marks:** bold, italic, underline, strikethrough, link (`href`), text colour, highlight colour, font family (`sans`/`serif`/`mono`), font size (`10px`–`72px`).
- **Not supported:** nested lists, blockquotes, tables, images, attachments, hard breaks, and arbitrary HTML. These are not added merely because ProseMirror could support them.

Attribute validation rejects unsupported alignment, heading levels, colours, font sizes, font families, and unsafe links. Plain text may not contain literal newlines in the schema; one text block is one projection line.

### Identity and metadata

The `.linote` envelope is versioned:

- `format: "linote-document"`, `formatVersion: 1`;
- `schemaVersion: 2` for new documents;
- version 1 documents still load with schema defaults for the added alignment/attributes;
- unknown future versions are rejected.

No document ID, creation timestamp, or title is stored yet. Those belong to the Phase 3 persistence model and should not be invented before then. Editor mode, dirty state, zoom, selection, and history are session/view state, not document metadata.

### Serialization and validation

`serializeDocument` produces deterministic JSON. `parseDocument`:

- validates the envelope and supported schema versions;
- parses through the ProseMirror schema, rejecting unknown nodes/marks/attributes;
- runs `assertDocumentSafe` for link schemes, colours, font attributes, alignment, and heading levels;
- rejects malformed structures with `DocumentFormatError` rather than partially loading.

The `.linote` format is the only canonical representation; no editor-specific format is introduced.

## Rich-text editing flow

1. `useWorkspace` creates `EditorState` with history, keymaps, list behaviour, and a placeholder decoration.
2. `RichTextEditor` mounts an `EditorView` once and applies external state changes (tab/mode switch) with `view.updateState`.
3. User input produces a transaction; the view applies it, updates itself, and reports `(state, documentChanged)` upward.
4. `useWorkspace` stores the new state, recalculates dirty state against the baseline, and re-renders the toolbar/status.
5. Undo/redo updates the same state and never touches the persistent layer (there is none yet).

Keyboard bindings: Ctrl+B/I/U, Ctrl+Shift+X (strike), Ctrl+Z, Ctrl+Shift+Z/Ctrl+Y, Ctrl+A, Ctrl+Shift+7/8 for ordered/bulleted lists, Enter to split list items, plus ProseMirror/base text navigation. Ctrl+K, Ctrl+=/−/0 are handled at the shell level because they open UI or change zoom. Shift+Enter is not supported because the schema has no hard-break node; Enter creates a new block.

## Plain-text editing flow

### Projection

- Each leaf text block becomes one line; blocks are joined by `\n`.
- Inline marks are not rendered as syntax or HTML; list markers are omitted.
- Projection is read-only and never mutates the canonical document.

### Reconciliation

Edits are reconciled only when switching back to rich mode, not per keystroke or per render. `applyPlainTextEdit(document, editedText)` rebuilds a new document:

1. **Line anchors** copy byte-identical lines exactly, including marks, alignment, and block style.
2. **Token anchors** inside changed regions anchor unchanged whitespace/word/punctuation tokens.
3. **Character alignment** runs only between anchors; unchanged characters keep marks and source block. LCS work is capped (250,000 sequence cells, 1,000,000 character cells).
4. **Inserted characters** inherit the nearest preceding marks in the line, else the nearest following, else none.
5. **Block style** comes from the line's first surviving character. New lines are left-aligned paragraphs; splitting duplicates the style; merging keeps the first style; alignment travels with the descriptor.
6. **Self-check** requires the rebuilt document to project back to exactly the edited text.

Mode switching with no edits returns an equal document, creates no undo entry, and performs no reconciliation transaction.

### Caret mapping

- The projection stores line/column in Unicode code points.
- Rich → plain: selection anchor and head are mapped from ProseMirror positions to projection offsets, and set as the textarea range (direction preserved when reported).
- Plain → rich: the textarea range maps back to an anchor/head pair in the reconciled document, preserving a non-collapsed selection where the text still exists.
- Scroll position is not stored explicitly; focusing/mapping the caret makes the editor reveal it. Soft-wrapped visual rows are not represented in line/column.

### Limitations

- Completely rewritten lines lose old inline marks and become left-aligned paragraphs.
- Inserted lines are paragraphs; inserting one between list items splits the list.
- Formatting on deleted characters cannot be recovered; only surviving associations can.
- Mode switching does not attempt to reconcile while typing in plain mode; if the app terminates with an unapplied draft, the draft is lost (there is no persistence in Phase 2).
- The plain-textarea undo stack is the browser's; rich history and plain undo are not a single stack.
- Undo after reconciliation reverts the document but does not automatically return to plain mode.
- Ambiguous whitespace still follows the anchored-token rule rather than a cursor history.

### Mode switching vs external formats

- **Mode switch:** canonical rich document retained; projection edits reconciled back.
- **`.linote`:** versioned JSON for supported rich structures.
- **TXT export:** plain text; formatting lost.
- **Markdown export:** defined subset; unsupported marks/nodes cannot be represented.

No external file UI exists in Phase 2. Lossy-export disclosure remains Phase 4.

## Undo and redo

- ProseMirror history is attached to each `EditorState`, so history is per tab and survives tab switching.
- Text, formatting, blocks, lists, headings, alignment, links, colour, font, and plain reconciliation are normal transactions and therefore undoable.
- Plain reconciliation is one whole-document transaction; one undo reverts the reconciliation, not the individual plain keystrokes.
- Mode switches with no edits create no history entry. A selection-only return to rich mode is not undoable.
- In plain mode, native textarea undo applies to the draft; rich history/menu Undo is disabled to avoid mixing two histories.
- Zoom, theme, mode, and dirty state are not document transactions and are not undoable.

## Toolbar, statistics, and zoom

**Toolbar state** is derived from the current selection on every render:

- marks use active/inactive/mixed state (`aria-pressed="mixed"` where applicable);
- font family/size and colours show a mixed option/indicator when the selection differs;
- block style reflects the current heading, disabled inside list items (flat lists cannot contain headings);
- list buttons reflect the containing list type;
- alignment reflects the current text block;
- links open the validated link dialog.

**Statistics conventions:**

- line/column are 1-based; a line is a text block (paragraph/heading/list-item paragraph), not a soft-wrapped row;
- column counts Unicode code points, not UTF-16 code units;
- selection uses the head position;
- words are runs containing at least one Unicode letter/number, with internal apostrophes; punctuation/emoji alone are not words (`well-known` counts as two);
- characters count Unicode code points and include spaces and newlines;
- UTF-8 is the internal editing encoding, not a claim of an on-disk file.

**Zoom** is per-tab, 50–200% in 10% steps, default 100%. It is applied with CSS `zoom` on the editor surface only; toolbars/status do not scale, and document font marks are unchanged. View menu and Ctrl+=/−/0 control it.

## Security boundaries

- Links are absolute `http`, `https`, or `mailto` only; `javascript:`, `data:`, `file:`, and relative links are rejected in the schema parser, link dialog, and document validation.
- Editor links do not navigate the webview; clicks are intercepted.
- Content is rendered by ProseMirror's DOM construction, not raw HTML injection. The Phase 0 prototype's HTML preview continues to escape text and drop unsafe URLs.
- Colours, fonts, sizes, alignment, heading levels, and link schemes are validated before rendering.
- Tauri capabilities remain `core:default`; no filesystem/shell/network permissions were added.
- No note content is logged.

## Testing and performance

- **Vitest:** schema/round-trip/version and unsafe-link validation, reconciliation (including 5,000-word docs), commands, statistics, workspace mode/caret/history, toolbar, status, links dialog, appearance, shell.
- **Playwright:** real Chromium typing, marks, headings/lists, mode round-trip, undo/redo, links and unsafe-scheme rejection, per-tab documents, menu undo, zoom, narrow layout, prototype regression.
- **Manual/native:** the Tauri binary is built and launched; the empty rich editor is visually inspected in WebKitGTK.
- **Measured on Fedora 44 (5,000-word, 200-paragraph document):** projection ≈1.96 ms, serialization ≈0.49 ms, parse ≈1.02 ms, no-edit reconciliation ≈4.33 ms, one-word reconciliation ≈4.42 ms, statistics ≈0.84 ms per operation. These are local single-run averages, not release guarantees.

## Project structure

```text
src/app/                 App wrapper and shell integration tests
src/ui/components/       Shell regions, toolbar, editor workspace, status, dialogs
src/ui/menus/            Menu definitions/actions
src/ui/styles/           Tokens, base, shell, controls, editor styles
src/ui/theme/            Appearance service/provider/selector
src/ui/workspace/        In-memory tab sessions and mode transitions
src/editor/model/        Schema, alignment, links, text styles, projection/reconciliation, codec
src/editor/view/         ProseMirror adapter, plain editor, link dialog
src/editor/{commands,editorState,statistics}.ts
src/dev/                 Phase 0 harness at #/prototype
src-tauri/               Tauri shell, commands, capabilities
crates/linote-store/     SQLite store and migrations
tests/e2e/               Playwright browser coverage
docs/screenshots/        Verified interface screenshots
```

## Operational concerns

No persistence, autosave, session restore, or file I/O exists yet. When Phase 3 adds them, autosave should be debounced and flushed on mode switches, tab close, shutdown, and export; failures must be visible and must not mark a note clean. Database corruption must be recoverable rather than silently replaced. Logs must exclude note text and paths; see [LOGGING.md](LOGGING.md). The application makes no network calls.
