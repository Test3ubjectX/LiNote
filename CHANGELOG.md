# Changelog

## Unreleased — Phase 6: stabilisation, security audit and Linux compatibility

### Security

- Replaced the production Content Security Policy with a least-privilege one: same-origin scripts, `ipc:` connections, inline styles only where ProseMirror requires them, and no objects, frames, form submissions or base-uri changes. Vite dev origins moved to `devCsp`; images are denied (`img-src 'none'`).
- Upgraded `zip` from 2.6.1 to 9.8.2, clearing six RustSec advisories (one critical) in the backup archive dependency. LiNote never called the affected `extract()` helpers.
- Added a 32 MiB cap on Hunspell dictionary files before loading.
- Read-only backup and PDF targets are now rejected before writing.

### Fixed

- A workspace that failed to load showed "No notes open" with no explanation. Load failures now render an alert above the empty state.
- Backend errors were discarded: Tauri rejects with strings, but the interface only read `Error.message`, so file, backup, spell and storage failures appeared as generic text. All error paths now use `describeError`, and storage errors are mapped to user-facing messages so raw SQLite detail (column names, SQL types) never reaches the interface.
- Escape did not always close the find bar after Replace All moved focus out of it; it now closes from anywhere while open.
- The declared Rust MSRV (`1.77.2`) was far below what the lockfile requires; it is now `1.90`. The Node engine floor is now `22.19`, matching Vitest's requirement.

### Added

- Editor font family (sans/system/serif/monospace) and size (12–28 px) settings, persisted with the appearance preferences and included in backups.
- Property-based tests: `proptest` for document envelopes, titles, settings, identifiers and backup/PDF path validation; `fast-check` for document round-trips, projection reconciliation, search/replace invariants, text normalisation and Markdown import stability.
- Opt-in performance harnesses (engine, persistence, backup/restore, cold start) and measured baselines in PERFORMANCE.md.
- Opt-in startup tracing (`LINOTE_STARTUP_TRACE`) that prints elapsed milliseconds only.
- Documentation: SECURITY_AUDIT.md, PERFORMANCE.md, LINUX_COMPATIBILITY.md, NATIVE_VERIFICATION.md.

### Changed

- `scripts/perf/startup.sh` measures cold start of the release binary.
- Fedora 44 and Debian 13 (trixie) build/test results are recorded; Debian requires Rust ≥1.90 via rustup and Node ≥22.19 for the test runner.

### Known limitations confirmed in this phase

- PDF links are underlined text, not clickable annotations; no page numbers are added by the WebKit print path.
- Per-tab zoom still resets to 100% after restart.
- Backups remain unencrypted and exclude external files; restore replaces rather than merges.
- Native menu/dialog workflows (Open/Save/Print/PDF/Backup) could not be automated in this environment; the manual procedure is in NATIVE_VERIFICATION.md.

## Unreleased — Phase 5: productivity features

### Added

- Find/replace bar with literal Unicode search, case-sensitive and whole-word modes, all-match highlighting, match navigation, Replace, and Replace All in rich and plain modes.
- Offline spell checking through installed Hunspell dictionaries, with suggestions, Ignore, personal dictionary, enable/disable, language selection, and decoration-only underlines.
- Document-only printing through the native WebView print dialog and PDF export through WebKitGTK, with a light A4 print layout.
- Manual `.linote-backup` ZIP backup and confirmed staged restore, including manifest/version/checksum validation, SQLite integrity checks, rollback safety copy, and interrupted-restore recovery.
- Spell preferences persisted in `settings`; File/Edit/Tools menu actions and Ctrl+F, Ctrl+H, Ctrl+P, F3/Shift+F3 shortcuts.
- Tests for search/replacement, spell checking, print HTML, backup/restore validation and rollback, and UI flows.

### Changed

- The main frontend bundle grew with the new productivity UI; Markdown remains lazy-loaded.
- Backups are intentionally unencrypted and exclude external TXT/Markdown files (associations are included).

### Fixed

- Spell/search highlights and print rendering never modify the canonical document or undo history.

## Unreleased — Phase 4: standard file formats and interoperability

### Added

- TXT and Markdown codecs with BOM, CRLF/LF, Unicode, blank-line, escaping, safe-link, and formatting-loss handling.
- Native Open, Import, Save, and Save As for `.txt` and `.md`, with a File menu and Ctrl+O, Ctrl+S, Ctrl+Shift+S.
- External file associations stored in SQLite schema v3 (path, format, fingerprint, mtime, size, save time, reflected revision).
- Fingerprint-based conflict detection with Reload/Overwrite/Cancel, deleted-file Save As, overwrite confirmation, formatting-loss disclosure, and Save/Discard/Cancel when closing a stale file tab.
- Rust-only file commands with absolute-path/extension/UTF-8/size/symlink/traversal validation and atomic writes.
- File-associated tab titles and external dirty indicators; rename disabled for associated tabs.
- Migration and file-operation test coverage, including Phase 3→4 data preservation and failed-migration rollback.

### Changed

- External document formats are now exactly TXT and Markdown. `.linote` is removed as a user-facing format and documentation claim; the internal versioned envelope remains SQLite-only.
- The canonical document size limit is 32 MiB to accommodate the 10 MiB external file limit; Markdown parsing is bounded to 100,000 blocks.
- SQLite autosave remains independent of external saves; file writes are explicit and serialised per note.

### Fixed

- A save to TXT or Markdown cannot strip formatting from the internal canonical document.
- Failed, cancelled, or conflicted file operations never claim success or change the existing association.

All notable user-facing changes will be recorded here. Format follows Keep a Changelog conventions, with versions following Semantic Versioning once release policy is established.

## [Unreleased]

### Added — Phase 3 persistence and tab lifecycle

- SQLite schema v2 with notes, ordered workspace tabs, active workspace state, temporary-close retention, and settings; transactional migrations preserve Phase 0/Phase 2 databases.
- Persistent temporary notes with UUID identities, internal canonical documents, revision-checked saves, titles/timestamps, and independent per-tab documents.
- Workspace restoration after restart: tab order, active tab, rich/plain mode, cursor/selection, and scroll, with repair warnings for unreadable notes.
- Real tab lifecycle: new empty notes, rename via double-click/context menu, drag and keyboard reorder, close/middle-click/Ctrl+W/context close, close others/right, and a 5-second last-closed-first Undo toast.
- Debounced autosave (500 ms) with one shared flush path for tab switch, close, mode switch, rename, plain-draft reconciliation, and shutdown; visible Saving/Saved/Unsaved/Save failed status.
- One-time migration of Phase 1 appearance preferences into SQLite; the database takes precedence on later launches.
- Single-instance focus behavior and a best-effort shutdown flush before exit.
- Recovery/cleanup of expired close records, invalid active references, and unparseable workspace documents without deleting retained note rows.

### Validated — Phase 3

- 158 Vitest tests, 19 Playwright browser flows, 21 Rust store tests, TypeScript/ESLint/Prettier, Rust fmt/Clippy, frontend and Tauri release builds all pass.
- Phase 0 database migrated to schema v2 with existing data preserved; native file/directory modes verified as 0600/0700.
- Native launch restored an existing persisted workspace; a second launch exited 0 while one process remained (single instance).
- Appearance migration produced a SQLite settings row from the Phase 1 local value.

### Added — Phase 2 editor

- Production rich-text editor built directly on ProseMirror with paragraphs, headings, flat lists, bold/italic/underline/strikethrough, links, text colour, highlight, font family/size, and text alignment.
- Real plain-text editing mode using the validated line → token → character reconciliation engine; mode switches do not destructively replace the canonical document, and caret position maps both ways.
- Selection-aware formatting toolbar with active/inactive/mixed states and a visible Rich/Plain mode switch.
- Keyboard shortcuts (Ctrl+B/I/U/Z/Y/A/K and Ctrl+Shift+7/8), list editing, undo/redo, validated link dialog with safe-scheme enforcement, and no in-editor link navigation.
- Real status values: block line/column in Unicode code points, Unicode-aware word count, code-point character count, mode, UTF-8, zoom, and editor-dirty state.
- Per-tab in-memory editing sessions with independent documents, selection, mode, zoom, and history; zoom 50–200% affects editor content only.
- Schema v2 with backward-compatible reading of v1 documents and rejection of unknown versions, unsafe links, and invalid attributes.
- 5,000-word performance benchmark and expanded Chromium editing flows.

### Validated — Phase 2

- TypeScript, ESLint, Prettier, 142 Vitest tests, 14 Playwright tests, Rust formatting, Clippy, Cargo tests, frontend production build, and Tauri release build pass.
- Native Tauri window launched with the production editor; formatted light/dark and narrow layouts visually inspected.
- A dark-theme highlight contrast defect was found during visual review and fixed with computed foreground colour.
- No new Tauri permissions; editor links accept only http/https/mailto and unsafe internal-document links are rejected.

### Added — Phase 1 interface

- Complete application shell: top tab bar, File/Edit/View/Format/Help menu bar, compact formatting toolbar, central editor workspace, and bottom status bar with no sidebar.
- Centralised design-token system with light, dark, and follow-system themes, five preset accent colours, a custom accent colour, and persisted appearance preferences.
- Reusable shell components: tabs, menu dropdowns, toolbar controls, colour pickers, icon buttons, separators, appearance selector, editor placeholder, and status bar.
- Accessible keyboard behaviour for tab traversal, menu opening/arrow navigation/Escape, and appearance settings, with visible focus and labelled icon controls.
- Lazy developer route at `#/prototype` preserving the Phase 0 document/SQLite validation harness outside the production shell.
- GitHub Actions CI for frontend and Rust quality gates, plus written dependency and logging policies.
- Verified interface screenshots in `docs/screenshots/`.

### Validated — Phase 1

- TypeScript, ESLint, Prettier, 90 Vitest tests, 7 Playwright tests, Rust formatting, Clippy, Cargo tests, frontend and Tauri release builds all pass.
- Clean-checkout `npm ci`, full web verification, and `cargo test --workspace --locked` pass in a temporary copy.
- The native Tauri window was launched and inspected in the light theme; dark and narrow layouts were inspected in the Chromium preview.
- The Tauri capability baseline remains `core:default`; Phase 1 adds no filesystem, shell, network, or process permissions.

### Added — Phase 0 foundation

- Initial Tauri 2 desktop foundation: React 19 + strict TypeScript + Vite frontend, Rust backend, single application window, and a Phase 0 validation harness.
- Typed Tauri command bridge for application information and SQLite validation records; the capability allowlist contains only `core:default`.
- Local SQLite persistence through `rusqlite` with bundled SQLite, versioned migrations, input validation, CRUD operations, and a store test suite covering persistence across reopen.
- Canonical ProseMirror document prototype with paragraphs, headings, flat lists, and bold/italic/underline/link/colour/font-size marks.
- Plain-text projection and deterministic reconciliation that avoids destructive mode conversion, plus versioned internal document serialization and undo/redo helpers.
- Strict quality gates: ESLint, Prettier, Vitest + Testing Library, Playwright browser smoke tests, `cargo fmt`, Clippy, and `cargo test`.
- Developer documentation for Fedora 44 setup, scripts, test boundaries, and known editor-model limitations.

### Deferred

- Persistence, autosave, session restore, file operations, Debian clean-install validation, AppImage/RPM/DEB packaging, native-window E2E automation, internal document migrations, and migration of appearance preferences into SQLite. See D-018 and the Phase 3–7 plan.

## [0.1.0] — Unreleased

Initial release placeholder. Publish only after the release gates in [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) pass. Replace this entry with verified release date and actual changes; do not imply the release exists.
