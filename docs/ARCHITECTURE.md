# Architecture

## Status and intent

The Tauri/React/Rust foundation, the design system and shell, and the rich/plain editing engine came first. The workspace is persistent in SQLite, external file operations are explicit and limited to standard `.txt` and `.md` files, and find/replace, offline spell checking, document printing/PDF export, and local backup/restore are implemented. The canonical rich document remains in SQLite; there is no proprietary external document format.

## System shape

```text
React root (src/main.tsx, src/Root.tsx)
  ├─ #/prototype (lazy) ── technical validation harness
  └─ Application shell (src/ui)
       ├─ ThemeProvider / appearance settings service
       ├─ TabBar / MenuBar / FormattingToolbar / StatusBar / UndoToast
       ├─ EditorWorkspace (ProseMirror or plain textarea)
       └─ WorkspaceController (persistent session + autosave)
            ├─ WorkspaceRepository interface
            │    ├─ Tauri repository → typed commands → linote-store → SQLite
            │    └─ Preview repository → localStorage (browser/E2E fallback only)
            ├─ ProseMirror EditorState per tab
            ├─ debounced save + flush queue
            └─ close retention / Undo + recovery

Editor core (src/editor)
  ├─ schema v2, projection/reconciliation, internal SQLite envelope
  ├─ TXT and Markdown codecs + formatting-loss detection
  ├─ commands, history/keymap/placeholder
  ├─ statistics
  └─ view adapters + link dialog

External files (src/lib/files + src-tauri/src/file_io.rs)
  ├─ FileService contract → typed Tauri commands
  ├─ native open/save dialogs (Rust dialog plugin API)
  ├─ path/extension/UTF-8/size/symlink validation
  ├─ fingerprint conflict detection
  └─ atomic writes (temporary file + rename)

Productivity
  ├─ Find/replace: pure search + undoable ProseMirror replacement + FindBar
  ├─ Spell: local Hunspell parsing (spellbook) + search/spell decoration plugins
  ├─ Print/PDF: print-only portal + WebKit print operation
  └─ Backup/restore: SQLite online backup + validated ZIP + staged rollback
```

## Persistence architecture

### Database location and access

- SQLite file: `<Tauri app-data dir>/linote.db`, normally `~/.local/share/dev.linote.app/linote.db`.
- Directory mode `0700`; database and WAL/SHM files mode `0600` on Unix.
- Only the Rust backend opens the database. The frontend calls typed commands; no SQL or filesystem path crosses the IPC boundary.
- WAL, foreign keys, a five-second busy timeout, and normal synchronous mode are enabled.

### Schema (version 3)

Migration 1 is the original `validation_records` table. Migration 2 adds the notes, tabs, settings and retention tables; migration 3 adds nullable external-file association columns. `PRAGMA user_version` tracks the version; a newer database is rejected instead of downgraded.

```sql
notes (
  id TEXT PRIMARY KEY,                 -- UUID generated in Rust
  title TEXT NOT NULL,
  document_json TEXT NOT NULL,          -- internal canonical document envelope
  document_schema_version INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (rich|plain),
  revision INTEGER NOT NULL,            -- optimistic concurrency token
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  last_accessed_at_ms INTEGER NOT NULL,
  is_temporary INTEGER NOT NULL,
  external_path TEXT NULL,             -- absolute path from a native dialog
  external_format TEXT NULL CHECK (txt|md),
  external_fingerprint TEXT NULL,      -- size + mtime + FNV-1a content hash
  external_mtime_ms INTEGER NULL,
  external_size_bytes INTEGER NULL,
  external_saved_at_ms INTEGER NULL,
  external_saved_revision INTEGER NULL -- canonical revision the file reflects
)

workspace_tabs (
  note_id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,            -- authoritative tab order
  cursor_anchor INTEGER NOT NULL,
  cursor_head INTEGER NOT NULL,
  scroll_top REAL NOT NULL,
  updated_at_ms INTEGER NOT NULL
)

workspace_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  active_note_id TEXT REFERENCES notes(id) ON DELETE SET NULL,
  updated_at_ms INTEGER NOT NULL
)

pending_closes (
  id TEXT PRIMARY KEY,                  -- UUID of the retention record
  note_id TEXT UNIQUE REFERENCES notes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,            -- original tab position
  cursor_anchor/head, scroll_top,
  closed_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL
)

settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
)
```

Indexes cover note modification time, tab order, and pending-close expiry. List positions are rewritten contiguously after close/repair; active-tab references are repaired on load.

### Migrations

- Each migration runs in its own transaction and updates `user_version` inside that transaction.
- A failed migration rolls back completely; tests cover conflicting tables leaving the previous version intact.
- Databases from earlier builds migrate in place with notes, tabs, and validation rows intact.
- Fresh databases run all migrations; reopening an already migrated database is a no-op.
- The file-association migration creates no duplicate user-format data: existing notes stay temporary with NULL external columns.

### Repository boundaries

`linote-store` exposes typed operations rather than SQL:

- notes: `get_note`, `create_note_tab`, `create_file_note_tab`, `associate_note_file`, `record_external_save`, `save_note`, `rename_note`, `list_temporary_notes`
- workspace: `load_workspace`, `set_active_tab`, `save_tab_view`, `reorder_tabs`, `close_tabs`, `undo_close`, `cleanup_expired_closes`, `repair_workspace`
- settings: `load_settings`, `get_setting`, `save_setting`

The Tauri layer maps these to camelCase commands. The frontend's `WorkspaceRepository` interface is the only persistence API used by the controller. A localStorage preview implementation mirrors the semantics for browser preview/Playwright and is not used by the native application.

## State ownership

| State | Owner |
|---|---|
| Canonical document | ProseMirror `EditorState` per tab in `WorkspaceController`; SQLite after a confirmed save |
| Editor transaction/history | `EditorState` per tab |
| Tab order / active tab | Controller; SQLite is authoritative after each operation |
| Editing mode | Controller session; persisted on `notes.mode` |
| Cursor/selection/scroll | Controller session; persisted in `workspace_tabs` |
| Dirty/save status | Controller session (`saved`, `saving`, `unsaved`, `error`) |
| External file association | `notes` columns in SQLite; mirrored in each editor session |
| External save queue | Controller per-note mutation chain; never part of the autosave timer |
| Find/replace state | Application shell + `useFindReplace`; highlights are editor decorations, never document content |
| Spell preferences | SQLite `settings` (`spell.enabled`, `spell.language`, `spell.personal`); ignored words are session-only |
| Spell candidates/cache | `useSpellcheck`; words only, debounced, never persisted as text |
| Print/PDF snapshot | Rendered print-only DOM portalled to `body`; never written back to the document |
| Backup/restore | Rust commands + SQLite backup API; restore safety copy in app data |
| Pending autosaves | Controller debounce timers + per-note promise chain |
| Close retention / Undo stack | SQLite `pending_closes` + controller toast state |
| Appearance | `appearanceService`; SQLite `settings.appearance` with local mirror |
| Update check | `useUpdateCheck` + Rust `update` module; no document data, preferences in `settings.updates.*` |

The frontend may display unsaved in-memory state, but the UI only reports **Saved** after the repository promise resolves. SQLite is the durable authority.

## Notes persistence

- New notes store an internal canonical document envelope built with `serializeDocument` (format version 1, document schema version 2). The envelope exists only in SQLite; HTML and plain-text projections are never authoritative and the envelope is never offered as a file format.
- `create_note_tab` generates a UUID and inserts the note, appends a tab at the next position, and sets it active in one transaction. `create_file_note_tab` does the same with validated external association metadata for Open.
- `save_note` validates the envelope size/JSON (`format`, `formatVersion`, supported schema versions, object payload), validates mode, and updates content/mode/view state in one transaction.
- Saves are revision-checked: `WHERE id = ? AND revision = ?`; a stale write returns `RevisionConflict` instead of overwriting newer content. The revision is returned and used by the next save.
- Renaming validates a trimmed 1–200 byte title, preserves the document, increments the revision, and updates the timestamp. If the external file reflected the previous revision, it is advanced with the rename (title changes alone do not make the file stale).
- `associate_note_file` records a successful Save As: absolute path, `txt`/`md`, fingerprint, mtime, size, save time, and the current revision; it does not alter document content or increment the revision.
- `record_external_save` updates only metadata and the reflected revision for an already-associated note. The external file is a representation of the canonical revision, not a source of truth.
- Temporary notes keep `is_temporary = 1` and NULL external columns. Imported files use this path; only Open and Save As create associations.

## Workspace restoration

`workspace_load` (and the preview equivalent):

1. expires stale pending-close records;
2. repairs an active note that is not open;
3. reads tabs joined with notes ordered by `position`, plus the active ID and pending closes.

The frontend then:

1. parses every canonical document with the schema-validating `parseDocument`;
2. restores mode, plain draft/projection, selection/caret, and scroll per tab;
3. drops tabs whose document cannot be parsed, reports a recovery warning, and calls `repair_workspace` to remove only those workspace references (the note row is retained);
4. restores the active tab and tab order exactly; it never sorts alphabetically or by modification time;
5. shows the normal empty state if there are no valid tabs.

Corrupt positions fall back deterministically to the document start. An unreadable database leaves the shell in a visible load-error state rather than crashing.

## Autosave and flush

- Debounce: **500 ms** after the last editing transaction (`AUTOSAVE_DEBOUNCE_MS`). View-only changes use a 1 s debounce.
- Only document-changing transactions mark a note dirty; selection/scroll changes schedule view-state persistence.
- One save chain per note serializes commits; newer edits made during an in-flight save remain dirty and schedule another save after the first completes.
- Document saves include the current cursor/selection/scroll, so content and view state commit together.
- `flushAll` is used on tab switch, close, mode switch, and shutdown. Locking/invalid operations do not auto-create notes.
- The UI status is exactly `saved`, `saving`, `unsaved`, or `error`; failure messages retain the note as unsaved and do not claim success.

### Plain-mode drafts

The single flush path reconciles a pending plain draft before writing:

1. `applyPlainTextEdit` rebuilds the canonical document;
2. the rebuilt document is validated by the normal schema/projection self-check;
3. the document state and projection baseline update;
4. `save_note` persists the richer canonical document;
5. only a successful commit clears dirty/sets Saved.

Autosave reconciliation uses `addToHistory: false` (so background saves do not fill undo history); an explicit mode switch reconciles as a normal undoable step. A draft cannot be lost simply because the 500 ms debounce had not elapsed before a tab switch/close: those paths flush first and abort the operation if the save fails.

## Productivity features

### Find and replace

`src/editor/search.ts` performs literal, Unicode-aware matching over strings and maps block-local matches to ProseMirror positions. Search is case-insensitive by default; whole-word checks use Unicode letter/number/underscore boundaries. Regular-expression punctuation is literal. Rich mode searches within each text block; plain mode can match across line breaks.

Rich replacement uses one `prosemirror-history` transaction for Replace All and one transaction per single replacement. Inserted text inherits the marks at the start of the replaced text, so untouched runs keep formatting. Plain replacement delegates to the textarea's native editing command (`execCommand('insertText')`, with a `setRangeText` fallback), preserving native undo/redo; Replace All selects all first, making it one native undo step in WebKit. Search highlights are ProseMirror decorations or a transparent plain-mode mirror; neither is document content. Rich Replace only accepts single-line replacement text.

### Spell checking

`spellbook` parses system Hunspell `.aff`/`.dic` pairs from `/usr/share/hunspell`, `/usr/share/myspell/dicts`, `/usr/share/myspell`, and local equivalents. The Rust `SpellService` loads one dictionary at a time under a mutex. The frontend sends only unique candidate words (bounded to 10,000 per call and 200 bytes each), debounced 450 ms and cached per language. URLs, emails, digits, all-uppercase acronyms, and linked text are excluded. Suggestions are fetched only when a context menu opens. Ignore is session-only; personal words are stored in SQLite settings.

Rich misspellings are a decoration plugin; plain misspellings are underlined in the transparent mirror. Decorations produce transactions with `docChanged = false`, so content and undo history are unchanged. Dictionaries are not bundled; when none are present the UI reports installation guidance and the application remains usable.

### Printing and PDF export

A print-only document is generated from the canonical document using the existing escaping renderer (or the plain draft as a `<pre>`), portalled directly to `body`. `@media print` hides `#root`, forces a light palette and A4 margins, and excludes all editor decorations and chrome. `window.print()` goes through Tauri's WebView print dialog; it is the only print-preview surface.

PDF export uses the same DOM through WebKitGTK's `PrintOperation` with an `output-uri` and `output-file-format=pdf`, A4 page setup, and a temporary file in the target directory. The PDF is renamed into place only after a non-empty file is produced. This path does not touch the note's TXT/Markdown association or saved revision. Page numbers are not added by the WebKit print path.

### Backup and restore

Backups use a ZIP container with `manifest.json` and `linote.db`. The database is copied with SQLite's online backup API while the store lock is held; the archive manifest carries the format identifier, format version, timestamp, app version, schema version, SHA-256, and byte size. Creation validates the generated archive before renaming it into place with `0600` permissions.

Restore accepts only `formatVersion: 1`, a schema no newer than the build, exactly the expected entries, no symlinks, bounded uncompressed sizes, and a matching checksum. The database is extracted into a private staging directory, migrated if older, and integrity-checked. The live database is copied to `linote.db.pre-restore` and a `restore.pending` marker is written before the SQLite backup API replaces its contents. A failed copy is rolled back from the safety copy. Startup checks an interrupted marker and prefers the safety copy when the live database is missing or corrupt. Successful restore reloads the WebView so all repositories and sessions reinitialise. No merge path exists.

### Update notification

`src-tauri/src/update.rs` owns the whole network surface for updates. It resolves one manifest URL (`LINOTE_UPDATE_MANIFEST_URL`, compiled in by the release workflow or supplied at runtime for verification), fetches it with a blocking `reqwest` client on a `spawn_blocking` thread, and validates `schema == 1`, a semver version and an HTTPS release URL on the manifest's host. The body is capped at 64 KiB and the request at 8 s. Versions are compared with the `semver` crate, so prereleases sort correctly.

The command `check_for_update(manual)` returns a state (`available`, `current`, `disabled`, `unconfigured`, `throttled`, `unavailable`) rather than an error for network and metadata failures, so the UI can stay quiet on a background check. Automatic checks are limited to once per day using `updates.lastCheckedAt`; a release is announced once using `updates.lastNotifiedVersion`; `updates.enabled = false` turns automatic checks off. The dialog (`UpdateDialog`) shows installed and available versions, release notes, a link and the switch, and offers no install action.

Release links never reach the webview or a shell: the `open_release_url` command re-validates the URL against the manifest host and spawns `xdg-open` directly. This keeps the Tauri capability set and the production CSP unchanged.

### External save workflow

External saving is a separate, explicit workflow and never runs from the autosave timer:

1. Flush the thread's pending plain draft and SQLite document.
2. Resolve the target: the associated path, or a native Save As dialog whose extension selects `.txt`/`.md`.
3. Check the file's current fingerprint. Changed files require Reload/Overwrite/Cancel; missing files route to Save As; new Save As destinations may require an overwrite confirmation.
4. Encode through the format codec and, if formatting cannot be represented, ask for explicit confirmation. The internal document is never modified.
5. Flush again, capture the document and revision, and write atomically through Rust with the expected fingerprint.
6. Only after a successful write, record the new metadata and reflected revision in SQLite.

Saves are serialised per note through the same controller mutation chain as tab operations. Typing during a write leaves an unpersisted in-memory change; the external dirty flag compares the current document with the captured one so the tab still shows unsaved external changes. A failed write never updates metadata or claims success. Reload replaces the canonical document only after confirmation and persists it through the normal revision-checked path.

Closing a file-associated tab whose external file is stale prompts Save/Discard/Cancel after the normal flush. Cancel keeps the tab open; Save runs the normal external-save workflow (including loss and conflict dialogs) and aborts the close if it does not complete. Discard is an explicit user decision. Temporary notes retain the normal close/Undo flow without this prompt.

## Tab lifecycle and close retention

- **New tab:** repository transaction creates an empty note, appends it, makes it active; the session starts rich mode at the document start. No content/title is inherited.
- **Switch:** flush the outgoing tab, update the active ID in the UI, then persist `workspace_state.active_note_id`.
- **Reorder:** drag/drop (HTML5) or Ctrl+Shift+PageUp/PageDown; the order is persisted and the active identity is preserved. The backend validates that the supplied ID set exactly matches open tabs.
- **Rename:** double-click or context menu → inline input. Enter commits, Escape cancels, empty names cancel. Rename flushes first to avoid a revision race.
- **Close:** close button, middle-click, context menu, or Ctrl+W. Pending changes flush first; then one transaction removes the tab, records a `pending_closes` row with original position/view, reindexes remaining tabs, and selects the nearest remaining tab.
- **Undo:** restores the note at its previous position, its view state, and makes it active. Multiple closes form a last-closed-first stack (newest toast wins); each Undo removes one record.
- **Retention:** **5,000 ms**, defined once as `CLOSE_RETENTION_MS` in Rust and mirrored only by the preview fallback. SQLite stores `expires_at_ms`. Expiry cleanup runs at startup, from the controller timer, and during normal operations; it deletes the retention record and only then deletes a note that is not open. Undo after expiry fails safely.
- No confirmation dialog is used for normal temporary-note closure.

## Crash recovery

- Each close/undo/reorder/save is a SQLite transaction, so a killed process cannot leave a half-closed tab.
- Last committed autosaves survive; the next startup restores tabs, order, active tab, mode, cursor/selection, and scroll from committed rows.
- Startup always expires stale close records and repairs an invalid active reference.
- Unparseable note documents are not silently deleted: their workspace reference is removed and a warning is shown; the note row remains available for future recovery tooling.
- There is no second copy/checkpoint of every document. The earlier committed revision is the recovery point if a write is interrupted.

## Appearance settings

Mode (light/dark/system) and accent colour (preset or custom hex) are stored as one
JSON value under the `appearance` setting, parsed field by field so a single invalid
field falls back to its default without discarding the others. Font family and size are
not appearance preferences: the formatting toolbar applies them to the selection as
`font_family`/`font_size` marks, so text styling lives with the text it affects. The
older local-storage value migrates once and remains a mirror for browser preview.
Per-tab zoom is session state, not a persisted preference. New tabs and TXT files open
in plain-text mode (`DEFAULT_EDITING_MODE`); Markdown opens rich because the file
carries structure.

## Appearance settings migration

- `main.tsx` awaits `loadPersistedAppearance` before the first render.
- If SQLite has `settings.appearance`, it wins; invalid fields fall back per-field.
- If absent, the `linote.appearance.v1` local value is validated, written to SQLite, and returned. Local storage is retained only as a mirror/fallback; later startups read SQLite and do not re-import stale local values.
- Theme/accent changes update both SQLite and the local mirror.

## Single-instance lifecycle

`tauri-plugin-single-instance` is registered before setup. On Linux a second launch exits (verified: second process exit 0, one process remains) and the callback unminimizes/shows/focuses the existing `main` window. No shell or extra filesystem permissions are involved.

Window closing is intercepted in the frontend: autosave/view saves flush (with a 2 s timeout), then a typed `exit_app` command terminates the process. If the process is killed before the callback, committed autosaves remain recoverable.

## Window chrome

The `main` window is created with `decorations: false`; LiNote draws its own chrome
(D-048). The tab bar is the drag region (`data-tauri-drag-region="deep"`, which the
injected Tauri script skips for interactive elements) and a double click toggles
maximise. `WindowControls` renders minimise, maximise/restore and close at the right
end of the strip, plus eight fixed resize strips that call `startResizeDragging` so an
undecorated window is still resizable under Wayland; those strips are removed while
maximised. The close button calls the normal `Window.close()`, so the existing
`onCloseRequested` flush path runs before `exit_app`.

The window's taskbar icon comes from the desktop environment, not from the webview: on
Wayland the compositor matches the window's app id to a `.desktop` entry and its `Icon`.
The app id is the binary name, `linote`, not the Tauri identifier — `WAYLAND_DEBUG=1`
shows `xdg_toplevel.set_app_id("linote")` — so Plasma finds the entry through
`StartupWMClass=linote`, which the packaged `LiNote.desktop` and the development entry
both set. `src-tauri/icons` holds the PNG set used by the window and by packages; with
no matching entry the taskbar shows the compositor's generic Wayland fallback.

### Opening a note from outside the app

A launcher passes `linote <path>`. `open_paths::collect` keeps existing `.txt`/`.md`
files and text files without an extension (opened as plain text), resolves relative
arguments against the working directory and canonicalises them, so `..` and symlinks
never reach the file commands, which reject both. The paths join the
session allowlist and a Rust queue. The frontend drains it with `take_pending_opens` once
the workspace is ready and again on every `open-paths` event, then opens each path exactly
like a file chosen in the Open dialog; an unreadable path is reported by name and the rest
of the batch still opens. A second launch is forwarded by the single-instance plugin,
which queues its arguments, emits the event and focuses the existing window, so one window
and one database remain the rule (D-061).

### Choosing the default application

Settings shows whether `text/plain` and `text/markdown` currently open in LiNote and offers a
button that asks the desktop to change both. `default_app::status` reads each association with
`xdg-mime query default`; `make_default` runs `xdg-mime default LiNote.desktop text/plain
text/markdown` with literal arguments, then re-reads both, because the tool's exit status is not
reliable proof on every desktop. The returned state is what the UI shows, so a partial change is
visible. The control is unavailable when no desktop entry is installed (an AppImage that was not
integrated) or `xdg-mime` is missing, and the packages depend on `xdg-utils` for it. Installing
LiNote still claims no default (D-061, D-065).

## Editor architecture

The production editor uses raw ProseMirror (D-025) with the canonical schema v2: paragraphs, headings 1–3, flat lists, and bold/italic/underline/strikethrough/link/colour/highlight/font-family/font-size/alignment marks. Plain mode is a projection; replacement edits are reconciled with line anchors → token anchors → character alignment. Unchanged content keeps marks/alignment; inserted characters inherit nearest marks; completely rewritten lines lose marks; new lines are paragraphs; splits/merges follow the documented block rules. The rendering and reconciliation guarantees and limitations are unchanged.

## Security boundaries

- SQLite access, identifiers, titles, document envelopes, modes, setting keys/values, and retention records are validated in Rust. Parameterized statements and transactions are used throughout.
- Document envelopes are bounded to 32 MiB and validated structurally; the frontend validates ProseMirror schema/links on load.
- Unsafe link schemes are rejected in schema parsing, the link dialog, Markdown import, and document validation; editor links do not navigate the webview.
- External file work is Rust-only. Commands accept only absolute paths of at most 4096 bytes without `..`, reject symbolic links, require a `.txt`/`.md` extension or no extension at all (plain text), and reject files over 10 MiB or invalid UTF-8/UTF-16. A session allowlist contains paths chosen in a native dialog, associated paths loaded from SQLite at startup, and launcher arguments after they are resolved and canonicalised; every read/stat/write must match it. Writes preserve existing permissions and use a temporary file plus rename.
- Conflict fingerprints combine size, modification time, and an FNV-1a content hash. They detect accidental external edits, not deliberate forgery.
- The frontend receives text and metadata, never a file descriptor or unrestricted filesystem API. The Tauri capability allowlist is `core:default` plus the window-management permissions the app-drawn title bar needs (minimise, toggle-maximise, is-maximised, close, start-dragging, internal toggle-maximize, start-resize-dragging); the dialog plugin is used from Rust, not exposed as a frontend command, and there is no shell, unrestricted filesystem, network or SQL permission.
- Spell checking is entirely local. Only candidate words cross IPC (bounded and debounced); no document text is sent to a remote service, and dictionary loading is restricted to fixed system directories with validated language identifiers.
- Backups are ZIPs with exactly `manifest.json` and `linote.db`; entry names are never used as paths. Restore rejects traversal, symlinks, duplicates, unknown entries, oversized entries, bad checksums, unsupported formats/versions, and newer schemas. Staging and the pre-restore safety copy use private app-data directories/files with `0600` permissions. No backup encryption is implemented (out of scope).
- Print/PDF use the same escaping renderer as the editor preview and never inject imported HTML. PDF targets are absolute `.pdf` paths from a dialog, reject traversal/symlinks/read-only files, and are written through a temporary file.
- The production CSP permits only same-origin scripts, same-origin/`ipc:` connections, inline styles (required by ProseMirror style attributes), and denies objects, frames, form submissions and base-uri changes; Vite's dev origins exist only in `devCsp` (D-045).
- Every storage failure is mapped to user-facing text by `StoreError::user_message()`, and the frontend normalises `Error`, string and `{ message }` rejections through `describeError`; no SQLite internals reach the interface (D-046). A workspace that fails to load shows an alert instead of an empty state.
- `zip` is pinned to 9.x; the 2.6.x advisories do not apply to LiNote's non-`extract()` usage, but the upgrade removes them (SECURITY_AUDIT.md).
- Note content is never logged.
- Update checking reads one HTTPS JSON manifest, never downloads or executes code, and sends no note text, filenames or identifiers (D-054). The manifest host must match the release link host, and the fetch is bounded in size and time. With no configured address the feature makes no request. `open_release_url` accepts only a validated host and spawns `xdg-open` without a shell, so the capability list stays `core:default` plus window management.
- Release packages install no scripts; they declare `text/plain` and `text/markdown` associations as an editor without taking the default handler. User data lives outside the package and is untouched by install, upgrade or removal (D-052, D-061). Release integrity rests on SHA-256 checksums until signing is configured (D-053).

## Testing and performance

- **Rust:** store tests cover fresh creation, migrations from earlier schema versions, failed migration rollback, schema rejection, CRUD, revision conflicts, rename validation, reordering, close retention/undo/expiry, cascade/foreign keys, repair, settings, external associations, and persistence across reopen. `file_io` tests cover BOM/CRLF, invalid UTF-8/UTF-16, size and path limits, traversal, symlinks, read-only files, atomic writes, conflicts, deletion, and temporary-file cleanup.
- **Vitest:** schema/editor/reconciliation regressions, TXT/Markdown codecs and escaping, formatting-loss reporting, search/matching and undoable rich replacement, spell hooks/decorations/preferences, print HTML rendering, backup/restore dialogs, appearance migration, controller autosave/flush/restore/retention/recovery, external Open/Import/Save/Save As/conflict/reload/race flows, file dialogs, tab components, status, shortcuts, and shell.
- **Playwright (Chromium preview):** create/rename/reorder by drag, reload restoration, independent notes, formatting/mode round-trips, close/Undo, plain-mode reload, find/replace in rich and plain mode (including native undo), overflow/narrow layout, file menu actions, prototype regression. Native dialogs, printing, PDF export, and dictionary selection are not automatable here; services are injected in tests.
- **Native checks:** v2→v3 migration with data preserved, settings import row, single-instance process count, restored existing workspace, file modes 0700/0600, and installed Hunspell dictionary loading.
- **Property-based tests:** `proptest` for document envelopes, titles, settings, identifiers, backup paths and PDF paths; `fast-check` for document round-trips, projection reconciliation idempotence, search/replace invariants, text normalisation and Markdown import/re-encode stability.
- **Performance harnesses:** opt-in Vitest engine measurements, ignored Cargo persistence and backup baselines in release mode, and `scripts/perf/startup.sh` for cold start. Results are recorded in PERFORMANCE.md rather than asserted as thresholds.
- **Native desktop verification:** launch/rendering in light and dark, workspace restoration, per-tab failure isolation, load-failure banner, plain-mode spell underlines cross-checked against `hunspell -l`, `SIGKILL` crash recovery, single-instance process count, and a real WebKit PDF artifact. Menu/dialog interaction is documented as unverified in NATIVE_VERIFICATION.md.

Measured document-engine performance remains applicable (5,000 words: projection ~1.96 ms, reconciliation ~4.4 ms, statistics ~0.84 ms). Startup, autosave, and external-save latency were not separately profiled; file work is asynchronous and off the UI thread. Markdown parsing is bounded by the 10 MiB file limit, a 100,000-block limit, and markdown-it's nesting limit. The added Markdown parser increases the frontend bundle; this is recorded rather than hidden.

Spell checks are debounced 450 ms and send only uncached unique words; searches are literal `indexOf`/regex scans of the active document (no second representation); rich replacements use one transaction; backup/PDF work runs on Rust threads and is awaited without blocking the WebView. The main bundle grew with the productivity UI but remains below the previous 500 kB warning threshold; Markdown remains lazily loaded. No profiler measurements of these features were taken, so no optimisation is claimed beyond these bounds.

## Project structure

```text
src/app/                     App wrapper + shell tests
src/ui/components/           Shell, tabs/context menu, toast, editor/status, dialogs
src/ui/workspace/            Persistent controller, config, hook, tests
src/ui/theme/                Appearance service/provider/selector + DB migration
src/lib/persistence/         Repository interface, Tauri client, preview client, DTOs
src/lib/backend.ts           Typed Tauri command wrapper
src/editor/                  Schema/model/reconciliation/commands/statistics/view
src/editor/formats/          TXT and Markdown codecs, loss detection, file-name helpers
src/editor/                  Search/replacement, spell/search decoration plugins
src/dev/                     technical prototype at #/prototype
src/lib/files/               File service contract, Tauri client, interaction types
src/lib/spell/               Spell service contract/client and DTOs
src/lib/printing/            Print/PDF service contract/client
src/lib/backup/              Backup service contract/client and manifest DTOs
src/ui/find/                 Find/replace hook
src/ui/spell/                Spell preferences and debounced checker
src-tauri/src/file_io.rs     External document file boundary
src-tauri/src/default_app.rs User-chosen default text handler, verified after the change
src-tauri/src/spell.rs       Local Hunspell dictionary service
src-tauri/src/printing.rs    WebView printing and PDF export
src-tauri/src/backup.rs      Backup archive, validation, staged restore
src-tauri/                   Tauri lifecycle, single instance, typed commands
crates/linote-store/         SQLite migrations, notes/workspace/settings repositories, backup API
tests/e2e/                   Playwright browser flows
docs/screenshots/            Verified screenshots
```
