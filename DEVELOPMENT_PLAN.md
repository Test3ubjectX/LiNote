# Development Plan

> **Archived snapshot.** This plan records the gated work up to commit `36688cb` (2026-11-26), before the 0.1.0 release. It is kept for project history and is not a current gate. The shipped release and its evidence live in [docs/RELEASE.md](docs/RELEASE.md), [docs/NATIVE_VERIFICATION.md](docs/NATIVE_VERIFICATION.md) and [CHANGELOG.md](CHANGELOG.md).

This roadmap turns the agreed product brief into gated, testable work. Phase 0 established the repository, quality gates, and a validated technical foundation; Phase 1 delivered the design system and shell; Phase 2 delivered the production editor; Phase 3 delivered persistent notes, tab lifecycle, and session recovery; Phase 4 delivers standard TXT/Markdown file operations. Status must be kept in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). Product and technical choices are recorded in [DECISIONS.md](docs/DECISIONS.md), and system boundaries in [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Delivery principles

- Keep the first release small, local-first, and usable offline. Network access is limited to explicit release/update checks.
- Prefer correctness of note lifecycle, data integrity, security, and packaging over feature count.
- Validate the proposed stack and packaging on both Fedora and Debian before committing to implementation details.
- Define observable acceptance criteria for every phase; unfinished checks block phase completion.

## Phase 0 — Project foundation and technical validation

**Status:** Complete for the foundation scope defined for this phase. Cross-distribution, package-format, and numeric performance-budget validation are explicitly deferred to Phase 6/7 (D-018), not silently completed. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the evidence table.

**Work completed:**

- Initialised a Git repository on `main` and added a stack-appropriate `.gitignore`; the documentation-only starting state was preserved.
- Validated the Fedora 44 environment: Node 24.22.3, npm 11.19.1, Rust 1.100.0, GTK 3.24.52, WebKitGTK 4.1 (2.54.2), libsoup 3.6.6, SQLite 3.51.2, and Tauri CLI 2.12.6.
- Scaffolded Tauri 2 + React + strict TypeScript + Vite with a minimal window, typed IPC, a narrow `core:default` capability set, and a restrictive CSP.
- Validated SQLite through `rusqlite` with bundled SQLite, versioned migrations, a backend-only store crate, input validation, and file persistence across reopen.
- Prototyped the canonical ProseMirror document, plain-text projection, deterministic reconciliation, an internal versioned document envelope, and undo/redo; added a validation harness to the shell.
- Established type checking, ESLint, Prettier, Vitest + Testing Library, Playwright browser smoke tests, `cargo fmt`, Clippy, and `cargo test`.
- Built and launched the release binary on Fedora 44 and updated all project documentation.

**Acceptance criteria evidence:**

- **Support matrix:** Fedora 44 x86_64 is validated. Debian is a first-release target but was not available in this environment; Debian 13 or a release providing `libwebkit2gtk-4.1-dev` is the expected baseline. AppImage/RPM/DEB artifacts were not produced. These items move to Phase 6/7 under D-018.
- **Build and launch:** The release binary built with `npm run tauri:build -- --no-bundle` and launched successfully on Fedora 44; it returned valid application info over IPC and created `linote.db` at schema version 1. Package formats remain future work.
- **Mode switching:** Rich → plain → rich with no edits returns an equal canonical document. Edited projections follow the documented line/token/character anchoring policy. Formatting on unchanged text is preserved; completely rewritten or newly inserted content uses documented default styles. Tests cover the ambiguous cases, and no hidden-content claim is made.
- **Internal envelope:** Versioned envelope (`formatVersion: 1`, `schemaVersion: 2`) with round-trip fixtures for every supported node and mark; invalid format/schema versions are rejected. This envelope later became SQLite-only storage, not a user-facing format.
- **Commands and budgets:** Web, Rust, and end-to-end commands are recorded in [README.md](README.md) and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). Numeric startup/memory/autosave budgets are not yet set; they belong to Phase 6 profiling and must be agreed before release.

## Phase 1 — Design system and main application interface

**Status:** Complete (2026-11-25). Phase numbering reflects this brief: the repository-foundation leftovers from the original plan are completed here rather than kept as a separate phase (D-019). See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for command-level evidence.

**Work completed:**

- Added the token-based design system: light/dark palettes, semantic colours, spacing, radii, typography, control sizes, motion, focus, and layering tokens.
- Built the fixed shell: tab bar, menu bar with accessible dropdowns, compact formatting toolbar, editor workspace placeholder, and status bar. No sidebar or permanent panels.
- Implemented light, dark, and follow-system themes with live OS preference changes; added preset and custom accent colours, WCAG contrast selection, and persistence behind the `appearanceSettings` service.
- Added reusable components (`IconButton`, `ToolbarButton`, `ColourPicker`, `Separator`) and a consistent Lucide icon system.
- Preserved the Phase 0 validation harness at the lazy `#/prototype` route with its own scoped styles.
- Added GitHub Actions CI for frontend and Rust gates; documented the dependency and logging policies; reviewed the Tauri capability baseline; verified a clean-copy install, full web verification, and Cargo tests.
- Added component/integration tests and extended Playwright for the shell, menus, themes, narrow layout, and prototype regression.

**Acceptance evidence:**

- **Layout:** Tab bar → menu bar → formatting toolbar → editor → status bar is asserted in component and Playwright tests. No sidebar exists; the editor occupies the remaining height; narrow (640×480) layout keeps the page at viewport width and scrolls the toolbar internally.
- **Design system:** Tokens are centralised in `src/ui/styles/tokens.css`; light, dark, system, and accent choices are implemented and tested; typography, spacing, corners, icon style, and control states are consistent.
- **Components:** Tabs, menus, dropdowns, toolbar, editor placeholder, status bar, and the appearance selector are implemented with typed props and no business logic in presentation components.
- **Accessibility:** Icon-only controls have labels and tooltips; menus use menubar/menu/menuitem semantics with keyboard navigation and Escape focus return; tabs use tablist/tab semantics, roving tabindex, and arrow/Home/End navigation; focus is always visible; disabled items are not colour-only.
- **Foundation:** `.github/workflows/ci.yml` runs the required web and Rust gates; [DEPENDENCY_POLICY.md](docs/DEPENDENCY_POLICY.md) and [LOGGING.md](docs/LOGGING.md) are written; a clean-copy `npm ci` + `verify:web` + `cargo test --workspace --locked` passed; the capability allowlist remains `core:default`.
- **Quality:** TypeScript, ESLint, Prettier, 90 Vitest tests, 7 Playwright tests, Rust formatting, Clippy, Cargo tests, production frontend build, and the Tauri release build all pass. The native window was launched and visually inspected.
- **Documentation:** Design guidelines, architecture, decisions, plan, status, changelog, README, and security notes are updated.

## Phase 2 — Document editor and editing engine

**Status:** Complete (2026-11-25). See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for command-level evidence and [ARCHITECTURE.md](docs/ARCHITECTURE.md) for the final design.

**Work completed:**

- Selected and documented raw ProseMirror for the production editor (D-025); no editor framework was added.
- Expanded the canonical schema to v2 with strikethrough, highlight, font family, font size, and text alignment while retaining flat lists and the existing reconciliation engine.
- Implemented the rich editor mount, formatting/list/alignment/link commands, selection-aware toolbar, keyboard shortcuts, undo/redo, and validated link dialog.
- Implemented real plain-text editing with projection-on-entry, reconciliation-on-return, caret mapping, dirty state, and no-edit no-op mode switches.
- Connected the status bar to real line/column, word, character, mode, zoom, and editor-dirty values.
- Added per-tab in-memory editor sessions so tab switching preserves content/history within the running process; no persistence was added.
- Added validated link/document safety checks, light/dark editor presentation, zoom, and accessible interaction semantics.
- Added comprehensive model/editor/workspace/toolbar/dialog tests, Playwright editing flows, and a 5,000-word performance measurement.

**Acceptance evidence:**

- **Architecture:** Raw ProseMirror decision recorded; one canonical `EditorState` per tab; toolbar dispatches commands; document JSON is never modified by UI components directly.
- **Rich text:** Text entry, paragraphs, headings, lists, bold, italic, underline, strikethrough, links, text colour, highlight, font family, font size, alignment, selection state, and undo/redo are implemented and tested. Playwright exercised typing, Ctrl+B/I/U, headings, lists, links, mode switching, and history in Chromium.
- **Plain text:** Editable textarea; projection and reconciliation reuse the Phase 0 line → token → character engine; no-edit switches produce an equal document and no history entry; edits preserve mappable marks/alignment; caret maps both ways. All previous reconciliation tests remain, with new schema/alignment/large-document cases.
- **State:** Mode switching, deterministic caret mapping, selection-aware toolbar, keyboard shortcuts, undo/redo, independent per-tab sessions, and dirty state are tested.
- **Status/appearance:** Statistics conventions are documented and tested (1-based code-point columns, block lines, Unicode word rule, characters including whitespace). UTF-8 is labelled as the internal model; the save state says “Temporary note”/“Unsaved changes”, never “saved”. Zoom 50–200% affects editor content only and is tested in Chromium.
- **Security:** Links allow only http/https/mailto and are validated at paste, dialog, and document-parse boundaries. Unsafe schemes are rejected; link clicks do not navigate; no unsafe HTML rendering was added in the editor; capabilities remain `core:default`.
- **Quality:** TypeScript, ESLint, Prettier, 142 Vitest tests, 14 Playwright tests, Rust formatting, Clippy, Cargo tests, frontend production build, and Tauri release build pass. The native editor shell was launched and visually inspected.
- **Performance:** On a 5,000-word/200-paragraph document: projection ≈1.96 ms, serialize ≈0.49 ms, parse ≈1.02 ms, no-edit reconciliation ≈4.33 ms, one-word reconciliation ≈4.42 ms, statistics ≈0.84 ms per operation (local averages; not release guarantees).

## Phase 3 — Persistent notes, tab management, and session recovery

**Status:** Complete (2026-11-25). Saved-file association remains Phase 4 because external files are out of scope. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [ARCHITECTURE.md](docs/ARCHITECTURE.md).

**Work completed:**

- Extended SQLite to schema v2 with notes, ordered workspace tabs, active workspace state, pending closes, and settings; migrations preserve Phase 0 data and roll back atomically on failure.
- Built typed note/workspace/settings repositories and Tauri commands; canonical internal document envelopes, revisions, identifiers, titles, modes, and retention records are validated in Rust.
- Replaced the in-memory workspace with a persistent controller: restore, create, rename, drag/keyboard reorder, close (button/middle/Ctrl+W/context menu), close others/right, retention Undo, toast, expiry, and recovery repair.
- Added 500 ms debounced autosave, per-note write serialization, revision conflict rejection, explicit flush on tab switch/close/mode/rename/shutdown, and plain-draft reconciliation before persistence.
- Restored tab order, active tab, mode, cursor/selection, and scroll from SQLite; malformed documents are removed from the workspace with a warning while their note rows are retained.
- Migrated Phase 1 appearance preferences from local storage into `settings.appearance` once, with the database taking precedence afterwards.
- Implemented single-instance focus and a best-effort shutdown flush followed by a typed exit command.
- Added comprehensive Rust/controller/UI/E2E coverage and native migration/single-instance/permission checks.

**Acceptance evidence:**

- **Database:** notes/workspace/settings repositories, v1→v2 migration with retained data, failed-migration rollback, FK constraints, revision conflicts, retention expiry, settings upsert, and reopen persistence are covered by 21 Rust tests.
- **Notes/tabs:** new tabs are empty rich notes; rename, close, middle-close, context close/others/right, drag and keyboard reorder, LIFO Undo, final-tab close, and independent note contents are implemented and tested.
- **Workspace:** restored order/active/mode/cursor/scroll and independent notes verified in controller tests and Chromium reload flows; native launch restored an existing saved workspace.
- **Autosave:** 500 ms debounce, no-op saves, flush on switch/close/mode/rename, plain-draft reconciliation, save errors, and confirmation-only Saved status are tested.
- **Recovery:** committed transactions, stale expiry cleanup, active-tab repair, malformed-document repair, reopen persistence, and restart restoration tested. Native schema migration and file modes 0700/0600 verified.
- **Settings/lifecycle:** appearance migration precedence tested; a native settings row was created from the Phase 1 value. Single-instance second launch exits 0 and leaves one process.
- **Quality:** TypeScript, ESLint, Prettier, 158 Vitest tests, 19 Playwright tests, Rust formatting, Clippy, 21 Cargo tests, frontend build, and Tauri release build pass.
- **Documentation:** architecture, decisions, status, security, changelog, README, and screenshots updated.

## Phase 4 — Standard file formats and document interoperability

**Status:** Complete (2026-11-25). No proprietary document format is introduced or required. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for command-level evidence and [ARCHITECTURE.md](docs/ARCHITECTURE.md) for the implemented boundaries.

**Work completed:**

- Added TXT and Markdown codecs independent of React/editor/SQLite/Tauri, with typed decode/encode results and formatting-loss reports.
- TXT import/export handles UTF-8, optional BOM, CRLF/CR/LF, blank lines, Unicode, empty files, and rejects NUL/invalid encodings. Export is the plain projection with no inserted markers.
- Markdown uses CommonMark via `markdown-it` with GFM strikethrough, safe links, escaping, flat lists, headings 1–3, and documented flattening for unsupported structures. Raw HTML is never rendered.
- Removed `.linote` as a user-facing format and documentation claim; the internal SQLite envelope remains an implementation detail.
- Added schema migration 3 with nullable external path/format/fingerprint/mtime/size/save-time/reflected-revision columns, preserving Phase 0/3 data; fresh creation, rollback, and newer-version rejection are tested.
- Added typed repository operations for creating an opened note, associating Save As, and recording an external save; temporary and file-associated notes remain distinct.
- Added Rust-only native open/save dialogs and file commands with absolute-path/extension/UTF-8/size/symlink/traversal validation, atomic writes, permission preservation, conflict fingerprints, and stable errors.
- Added controller workflows for Open, Import, Save, Save As, lossy-export confirmation, overwrite confirmation, conflict Reload/Overwrite/Cancel, deleted-file Save As, reload persistence, and per-note save serialization.
- Added File menu actions, Ctrl+O/S/Shift+S, external filename tabs, external dirty indicators, disabled rename for associated tabs, and conflict/loss dialogs using existing design tokens.
- Kept SQLite autosave independent of external writes and documented the separation.

**Acceptance evidence:**

- **Formats:** TXT and Markdown codecs pass import/export tests for empty files, BOM, CRLF, blank lines, Unicode, headings, emphasis, strikethrough, lists, links, escaping, malformed Markdown, unsupported formatting, and round trips. No `.linote` user format remains.
- **Canonical document:** Saving TXT/Markdown never mutates the canonical document; tests reload the stored document and confirm formatting survives a lossy export.
- **Loss disclosure:** Formatting-loss detection is unit-tested independently; the UI lists affected features and allows cancel/continue. No warning is shown when nothing is lost.
- **Database:** Migration 2→3 preserves Phase 3 notes/tabs; fresh v3 creation, failed-migration rollback, newer-version rejection, associations, and reopen persistence are covered by Rust tests.
- **Files:** Rust tests cover BOM/CRLF, invalid UTF-8/UTF-16, size/path limits, traversal, symlinks, read-only files, conflicts, deletions, atomic writes, and temporary cleanup. Controller tests cover Open, Import, Save, Save As, already-open files, cancelled dialogs, missing/conflicted files, reload, failed writes, typing during save, and repeated saves.
- **UI/security:** Menus and shortcuts are wired to the file service; tabs display filenames and external dirty state; capabilities remain `core:default`; no network access or unrestricted filesystem API is exposed.
- **Quality:** TypeScript, ESLint, Prettier, Vitest, Playwright, Rust formatting, Clippy, Cargo tests, frontend production build, and Tauri release build results are recorded in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## Phase 5 — Productivity features

**Status:** Complete (2026-11-25). Remaining product-polish/update-notification work is carried with Phase 6/7. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for command-level evidence and [ARCHITECTURE.md](docs/ARCHITECTURE.md) for the implemented design.

**Work completed:**

- Find/replace across rich and plain modes with literal Unicode matching, case-sensitive/whole-word toggles, all-match highlighting, current/total counts, navigation, and undoable replacement.
- Offline spell checking through system Hunspell dictionaries (`spellbook`), with suggestions, ignore, personal dictionary, enable/disable, language selection, and decoration-only rendering.
- Document-only printing through the WebKitGTK print dialog and PDF export through a temporary file plus atomic rename, both using a print-only portal and light A4 layout.
- Local backup/restore: SQLite online snapshot in a validated `.linote-backup` ZIP, explicit confirmation, private staging, integrity/schema/checksum rejection, safety copy, rollback, interrupted-restore recovery, and reload after success.
- Menus and shortcuts: Edit Find/Replace/Find next/previous and spell controls (moved to Edit in D-050), File Print/Export PDF/Backup/Restore; Ctrl+F/H/P; F3/Shift+F3.
- Persisted spell preferences in the existing settings table; no schema migration required.

**Acceptance evidence:**

- Find/replace: navigation, counts, case sensitivity, whole word, Unicode, punctuation, empty and repeated queries, rich mark preservation, plain native undo, and replace-all tests pass; Playwright covers both modes.
- Spell checking: correct/misspelled words, suggestions, ignore, personal dictionary, language/enable settings, unavailable dictionaries, link/URL filtering, large/debounced checks, and offline service tests pass; installed en_US dictionary loading was verified.
- Printing/PDF: print-only HTML excludes UI and decorations, preserves headings/lists/marks/links/Unicode, plain mode is preformatted, empty/long documents render, and source documents are unchanged. Native print/PDF dialogs could not be automated; the generated content and command boundaries are tested.
- Backup/restore: empty/multiple/rich/file-associated notes, settings, workspace state, checksum/integrity, unsupported version, corrupt archive, traversal/symlink entries, failed-restore rollback, and reopen persistence are covered by Rust tests. Native dialog interaction remains manual.
- Regression: all Phase 0–4 tests remain and pass; capabilities remain `core:default`; no network access was added.

**Known limitations:** Dictionary packages are external system dependencies; native print preview/pagination is platform-provided; page numbers are not added; PDF export requires WebKitGTK's print-to-file backend; backups are unencrypted and do not include external document files.

## Phase 6 — Security, performance, and compatibility hardening

**Status:** Complete (2026-11-25). Evidence in [SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md),
[PERFORMANCE.md](docs/PERFORMANCE.md), [LINUX_COMPATIBILITY.md](docs/LINUX_COMPATIBILITY.md),
[NATIVE_VERIFICATION.md](docs/NATIVE_VERIFICATION.md) and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

**Work completed:**

- Native desktop verification on the release build: startup, theming, restoration,
  per-tab failure isolation, plain-mode spell underlines cross-checked with
  `hunspell -l`, `SIGKILL` recovery, single-instance process count, and a real
  7-page A4 PDF through the same WebKit print settings and print stylesheet.
  Menu/native-dialog interaction could not be automated and is documented with a
  manual procedure.
- Settings review: field-by-field validation confirmed; added editor font family and
  size settings inside the existing appearance model; zoom intentionally session-only.
- Security audit: CSP tightened with a dev/prod split, storage errors mapped to
  user-facing text, IPC rejections no longer discarded, load failures made visible,
  dictionary and target-size limits, capabilities reviewed and unchanged.
- Dependency audit: `npm audit` clean; `cargo audit` clean after upgrading `zip`
  2.6.1 → 9.8.2 (six advisories incl. one critical); remaining warnings are
  transitive and documented with dispositions. Licences reviewed; `cargo deny`
  deliberately not adopted.
- Property-based testing with `proptest` and `fast-check` across document envelopes,
  codecs, search/replace, settings, identifiers and backup/PDF path validation.
- Measured baselines for engine, SQLite persistence, backup/restore and cold start;
  no optimisation applied because no user-visible bottleneck was found.
- Reliability: interrupted-restore recovery tests and `SIGKILL` recovery verified.
- Compatibility: Fedora 44 tested fully; Debian 13 built and tested in a container;
  Rust ≥1.90 and Node ≥22.19 recorded as hard requirements.

**Acceptance evidence:** see the checklist in IMPLEMENTATION_STATUS.md. All automated
gates pass (36 Vitest files / 270 tests, 21 Playwright tests, 66 Cargo tests, plus
2 opt-in performance tests). No check is claimed that was not executed; the
unverifiable native interactions are listed explicitly in NATIVE_VERIFICATION.md.

**Known limitations carried forward:** native dialogs manual-only; PDF links are not
clickable annotations and page numbers are absent; zoom resets per restart; backups
unencrypted and external-file-free; restore replaces; parent symlinks not
canonicalised; non-UTF-8 file names unsupported; Markdown import flattens unsupported
structures; ARM64 unverified.

## Phase 7 — Release candidate and first release

**Work:** Build signed or checksum-verified AppImage, RPM, and DEB artifacts; publish notes and verified installation script to GitHub Releases; test clean installs, upgrades, uninstall, and update notification metadata. Do not invent repository ownership: replace placeholders only when confirmed.

**Acceptance criteria:** [README.md](README.md) installation steps match tested artifacts; artifacts are reproducible or provenance documented; checksums/signatures and release metadata are published and independently verified; no automatic installation occurs; release checklist in [README.md](README.md) is complete; [CHANGELOG.md](CHANGELOG.md) has release notes.

## Quality gates

Every change must pass relevant formatting, linting, type checks, unit tests, and security-sensitive review. Before a phase is complete, pass its acceptance criteria and record evidence in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). Release builds additionally require integration and end-to-end suites, package installation smoke tests on both distro families, vulnerability review, and the release checklist.

