# Implementation Status

**Overall:** Phase 4 standard TXT/Markdown file operations complete on Fedora Linux 44 (x86_64); no proprietary document format is introduced or required
**Last updated:** 2026-11-25
**Current phase:** Phase 4 complete — awaiting review and explicit approval to start Phase 5
**Repository:** Local Git repository on `main`. Phase 0 `c5bda4e`, Phase 1 `32dff69`, Phase 2 `973a661`, Phase 3 `4ed84b3`; Phase 4 changes are uncommitted pending review. Git identity is configured; no remote is set. Nothing was committed, pushed, reset, cleaned, or stashed.

## Environment used for validation

| Tool / library | Version |
|---|---|
| Distribution | Fedora Linux 44 (KDE Plasma), x86_64 |
| Node.js / npm | 24.22.3 / 11.19.1 |
| Rust / Cargo | 1.100.0 / 1.100.0 |
| Tauri CLI / `tauri` crate | 2.12.6 / 2.12.7 |
| Tauri dialog plugin | 2.8.4 (`rfd` 0.17.2) |
| Tauri single-instance plugin | 2.5.5 |
| GTK 3 / WebKitGTK 4.1 | 3.24.52 / 2.54.2 |
| SQLite / rusqlite | 3.51.2 bundled / 0.43.0 |
| React / TypeScript / Vite | 19.3.1 / 6.0.3 / 8.3.8 |
| ProseMirror | view 1.44.0, model 1.25.13, state 1.4.4, commands 1.7.2, keymap 1.2.3, schema-list 1.6.1 |
| Markdown parser | `markdown-it` 14.3.3, `@types/markdown-it` 14.2.0 |
| Vitest / Playwright | 5.1.1 / 1.65.1 |

## Phase tracking

| Phase | Status | Evidence / next action |
|---|---|---|
| 0. Project foundation and technical validation | Complete for foundation scope | Commit `c5bda4e`. |
| 1. Design system and main application interface | Complete | Commit `32dff69`. |
| 2. Document editor and editing engine | Complete | Commit `973a661`. |
| 3. Persistent notes, tab management, session recovery | Complete | Commit `4ed84b3`. |
| 4. Standard file formats and document interoperability | Complete | External TXT/Markdown only; schema v3; see below. |
| 5. Product polish and integration | Not started | Awaits explicit approval. |
| 6. Security, performance, compatibility | Not started | Debian/package validation, audits, fuzzing, profiling. |
| 7. Release candidate and first release | Not started | AppImage/RPM/DEB artifacts, signatures, installer, release notes. |

## Completed in Phase 4

- **Format policy:** exactly `.txt` and `.md`. `.linote` is removed as a user-facing format and documentation claim; the internal versioned ProseMirror envelope remains SQLite-only.
- **Codec layer:** `src/editor/formats` contains independent TXT and Markdown codecs, extension/name helpers, and formatting-loss detection. No codec imports React, editor state, SQLite, or Tauri.
- **TXT:** UTF-8 with optional BOM, CRLF/CR/LF normalization, blank-line and Unicode preservation, empty-file handling, control-character rejection. Export is the plain projection with LF endings and no inserted Markdown/HTML markers.
- **Markdown:** CommonMark 0.30 via `markdown-it` 14 with GFM strikethrough; HTML disabled; headings 1–3, paragraphs, bold, italic, strikethrough, flat bullet/ordered lists, and safe `http`/`https`/`mailto` links. BOM/CRLF handling, escaping, nested emphasis, unsafe-link rejection, control-character rejection, and documented flattening for headings 4–6, nested lists, code blocks, tables, images, and HTML.
- **Loss disclosure:** Detects unsupported/omitted formatting per format independently from the UI; the dialog lists affected features, explains that LiNote keeps them, and allows Cancel or Save anyway. No warning when nothing is lost.
- **Canonical document:** External export never mutates the internal document. Rich content survives TXT/Markdown saves and tab restore.
- **SQLite schema v3:** Nullable `external_path`, `external_format`, `external_fingerprint`, `external_mtime_ms`, `external_size_bytes`, `external_saved_at_ms`, and `external_saved_revision`, plus an index. Migration 3 is transactional and preserves all Phase 0/3 data.
- **Repositories/Tauri commands:** create a file-associated tab, associate after Save As, record an external save, and expose typed commands. Temporary notes stay `is_temporary=1`; Import never associates.
- **Rust file boundary:** native open/save dialogs, a session allowlist of dialog-selected and stored association paths, UTF-8 validation, 10 MiB limit, 4096-byte absolute paths without `..`, `.txt`/`.md` only, final-component symlink rejection, read-only protection, atomic temp-file+rename writes, permission preservation, stable error codes, FNV-1a size/mtime/content fingerprints.
- **Controller workflows:** Open, Import, Save, Save As, overwrite confirmation, changed-file Reload/Overwrite/Cancel, deleted-file Save As, reload persistence, per-note serialization, flush before encode, no false saved state, Save/Discard/Cancel when closing a stale file tab, and recovery of internal content through SQLite autosave.
- **UI:** File menu actions; Ctrl+O/S/Shift+S; external filename tab titles; external dirty indicator; rename disabled for associated tabs; loss/overwrite/conflict/reload/close dialogs using existing tokens.
- **Separation:** SQLite autosave remains a 500 ms internal persistence mechanism; it never writes user files. External saves are explicit and update metadata only after a successful write.
- **Dependencies:** `markdown-it` parses Markdown and is lazy-loaded so it is not in the startup bundle; `tauri-plugin-dialog` is used from Rust only. Tauri capabilities remain `core:default`.

## Partially completed or deliberately deferred

- **Native dialog interaction:** the Rust commands and dialog configuration are built, but native open/save dialog interaction cannot be automated in this environment (no WebDriver for the WebKitGTK window). File service behaviour is covered with an injected fake in controller tests.
- **True Process shutdown during a file write:** atomic temporary-file writes prevent a partial target file, and shutdown awaits the controller mutation chain within the existing 2 s timeout. A hard kill during a write was not automated.
- **Reload recovery copy:** reload replaces the internal document after confirmation; no second durable copy of the previous canonical document is kept. SQLite rollback/WAL covers interrupted writes, not deliberate reload replacement.
- **Per-tab zoom persistence:** unchanged from Phase 3; zoom resets to 100% on restart.
- **Native dark/close screenshots and X-button/Alt+F4 automation:** still manual/unavailable.
- **CI on GitHub:** workflow exists but has not run because no remote is configured.
- **Deferred:** Debian/packages, dependency/license auditing beyond `npm audit`, fuzzing, profiling, AppImage/RPM/DEB, update checks.

## Known issues and limitations

- Markdown cannot represent underline, colour, highlight, font family/size, or non-left alignment; these are omitted only after disclosure.
- Markdown import flattens nested lists and imports headings 4–6 as paragraphs; code/table/image/HTML content is preserved as readable text, not structure.
- TXT export intentionally contains no list markers or other formatting syntax. The file is the same projection shown in plain mode.
- Final-component symbolic links are rejected for external files; parent-directory symlinks are not separately resolved.
- Conflict detection is for accidental external edits, not deliberate forgery.
- A failed external write leaves the external dirty indicator set and keeps the internal note; the user can retry or use Save As.
- A save failing at the SQLite layer still leaves the note unsaved in memory and shows “Save failed”, as in Phase 3.
- Closing the final tab leaves the normal empty state; no new note is auto-created.
- If the process is killed without the close handler, up to the 500 ms SQLite debounce may be lost; committed saves and workspace transactions survive.

## Build and test status (executed 2026-11-25)

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | Pass |
| ESLint | `npm run lint` | Pass |
| Prettier | `npm run format:check` | Pass |
| Frontend tests | `npx vitest run` | Pass, 24 files / 213 tests |
| Playwright | `npm run test:e2e` | Pass, 19 tests (Chromium preview) |
| Rust formatting | `cargo fmt --all --check` | Pass |
| Clippy | `cargo clippy --workspace --all-targets --locked -- -D warnings` | Pass |
| Cargo tests | `cargo test --workspace --locked` | Pass, 37 tests (29 store + 8 file I/O) |
| Frontend production build | `npm run build` | Pass; main JS 429.10 kB (132.99 kB gzip), lazy Markdown chunk 108.19 kB (48.23 kB gzip), document 62.73 kB, backend 65.44 kB, CSS 21.71 kB |
| Tauri release build | `npm run tauri:build -- --no-bundle` | Pass; `target/release/linote` |
| Dependency audit | `npm audit --audit-level=high` | 0 vulnerabilities |
| Native migration | launch release binary against the existing v2 database | v2→v3; 1 note and 1 tab preserved; external columns NULL; directory `0700`, DB `0600` |
| Native file dialogs | manual interaction | Not automated in this environment |

### Migration and file tests (Rust)

- Fresh v3 database creates all tables and columns.
- Phase 0 v1 → v3 retains validation data.
- Phase 3 v2 → v3 retains notes and workspace tabs; existing notes stay temporary with NULL external metadata.
- Conflicting schema causes Phase 4 migration rollback with `user_version` still 2 and no later columns.
- Reopen/migration is idempotent; newer schema is rejected.
- Associations survive reopen; extension/path/fingerprint validation and matching-path record saves are enforced.
- Rename advances an in-sync external revision but not an already-stale one.
- File I/O covers BOM/CRLF, invalid UTF-8/UTF-16, size/path/traversal limits, symlinks, read-only files, atomic conflicts, deleted files, and temporary cleanup.

### Controller and UI tests (Vitest)

- TXT and Markdown codecs: empty files, Unicode, BOM, CRLF/LF, blank lines, large text, headings, emphasis, strikethrough, lists, links, escaping, nested marks, malformed Markdown, unsafe schemes, HTML literals, unsupported formatting, and round trips.
- Formatting-loss detection independently from the UI.
- Open TXT/Markdown, already-open activation, parse failure without a partial tab, Import independence, Save As association, restart persistence, TXT loss warning/cancel/continue, no-loss no-warning, pending-autosave flush, typing during save, conflict cancel/overwrite/reload, deleted-file Save As, failed write recovery, repeated saves, and duplicate Save As prevention.
- File dialogs (loss/overwrite/conflict/reload/close), menu actions, Ctrl+O/S/Shift+S, filename tab titles, external dirty indicator, and disabled rename for associated tabs.
- Closing a stale file tab with Save, Discard, and Cancel; Cancel keeps the tab.

### Browser flows (Playwright)

- Shell regions/menu, themes, narrow layout, rich formatting, plain-mode round-trip, links, independent tabs, undo/redo menu state, zoom, tab reorder/rename/overflow, reload restoration, close/Undo, and Phase 0 prototype regression. File menu now exposes Open/Import/Save states; native dialogs are not automated.

## Phase 4 acceptance checklist

- [x] TXT and Markdown are the only external formats; no proprietary extension is required or introduced.
- [x] Rich-text editing remains fully functional; the canonical document stays in SQLite.
- [x] TXT export preserves text/line structure and intentionally removes formatting without markers.
- [x] Markdown export preserves supported Markdown formatting with escaping and safe links.
- [x] Unsupported formatting is disclosed; loss detection is tested independently.
- [x] Exporting never damages the internal canonical document.
- [x] Open, Save, Save As, and Import work for both formats. Open and Import are distinct; already-open files activate their tab.
- [x] Associations survive restart; temporary/file-associated notes are distinct.
- [x] SQLite autosave is independent of external saving; external saves are serialised and explicit.
- [x] External changes cannot be silently overwritten (Reload/Overwrite/Cancel); deleted files offer Save As.
- [x] Failed/cancelled operations do not change the association or claim success.
- [x] Existing notes and session restoration remain intact across migration.
- [x] Migration 2→3 preserves Phase 3 data; fresh creation, rollback, and newer-version rejection tested.
- [x] Tauri permissions remain `core:default`; all filesystem work is in Rust.
- [x] File handling and security tests pass (encoding, size, traversal, symlink, read-only, conflict, atomic write).
- [x] Relevant Phase 0–3 regression tests pass.
- [x] Documentation describes the new format policy, dialect, loss behaviour, conflicts, storage, and shortcuts.
- [x] The application builds successfully (`target/release/linote`).

## Required user action

- Review the uncommitted Phase 4 changes and create the commit (nothing was committed or pushed by this work).
- Explicitly approve Phase 5 before any further phase work begins.

## Update rules

Change phase status only with evidence against the relevant [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) gate. Record blockers and exceptions with owner and next action. Update dates using the project timezone once established. Release status must agree with [CHANGELOG.md](CHANGELOG.md) and [README.md](README.md).
