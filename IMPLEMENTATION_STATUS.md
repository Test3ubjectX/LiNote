# Implementation Status

**Overall:** Phase 5 productivity features complete on Fedora Linux 44 (x86_64); Phase 0–4 behaviour preserved
**Last updated:** 2026-11-25
**Current phase:** Phase 5 complete — awaiting review and explicit approval to start Phase 6
**Repository:** Local Git repository on `main`. Phase 0 `c5bda4e`, Phase 1 `32dff69`, Phase 2 `973a661`, Phase 3 `4ed84b3`, Phase 4 `d901498`; Phase 5 changes are uncommitted pending review. Git identity is configured; no remote is set. Nothing was committed, pushed, reset, cleaned, or stashed by this work.

## Environment used for validation

| Tool / library | Version |
|---|---|
| Distribution | Fedora Linux 44 (KDE Plasma), x86_64 |
| Node.js / npm | 24.22.3 / 11.19.1 |
| Rust / Cargo | 1.100.0 / 1.100.0 |
| Tauri CLI / `tauri` crate | 2.12.6 / 2.12.7 |
| Tauri dialog plugin | 2.8.4 |
| Tauri single-instance plugin | 2.5.5 |
| GTK 3 / WebKitGTK 4.1 | 3.24.52 / 2.54.2 |
| SQLite / rusqlite | 3.51.2 bundled / 0.43.0 |
| React / TypeScript / Vite | 19.3.1 / 6.0.3 / 8.3.8 |
| ProseMirror | view 1.44.0, model 1.25.13, state 1.4.4, commands 1.7.2, keymap 1.2.3, schema-list 1.6.1 |
| Markdown parser | `markdown-it` 14.3.3 |
| Spell checking | `spellbook` 0.4.2 + system Hunspell dictionaries (en_US verified) |
| Backup | `zip` 2.6.1, `sha2` 0.10.9, `tempfile` 3.27.0 |
| Printing/PDF | `webkit2gtk` 2.0.2, `gtk` 0.18.2, `glib` 0.18.5 |
| Vitest / Playwright | 5.1.1 / 1.65.1 |

## Phase tracking

| Phase | Status | Evidence / next action |
|---|---|---|
| 0. Project foundation and technical validation | Complete for foundation scope | Commit `c5bda4e`. |
| 1. Design system and main application interface | Complete | Commit `32dff69`. |
| 2. Document editor and editing engine | Complete | Commit `973a661`. |
| 3. Persistent notes, tab management, session recovery | Complete | Commit `4ed84b3`. |
| 4. Standard file formats and document interoperability | Complete | Commit `d901498`; native dialog smoke test remains unverified. |
| 5. Productivity features | Complete | Find/replace, spell check, print/PDF, backup/restore; see below. |
| 6. Security, performance, compatibility | Not started | Awaits explicit approval; includes audits/fuzzing/Debian validation and remaining polish. |
| 7. Release candidate and first release | Not started | AppImage/RPM/DEB artifacts, signatures, installer, release notes. |

## Completed in Phase 5

- **Find/replace:** compact inline bar, Ctrl+F/H, F3/Shift+F3, case-sensitive and whole-word toggles, current/total counts, all-match highlighting, previous/next, Replace, Replace All, live updates after edits, no-match feedback, and Escape close.
- **Search engine:** literal Unicode-aware matching with escaped regex characters; rich matches mapped to ProseMirror positions; plain matches can cross line breaks.
- **Rich replacement:** one undoable transaction for Replace All; inserted text inherits marks at the start of the replaced text; untouched formatting/block attributes remain. Selection navigation and history verified.
- **Plain replacement:** native textarea editing command (with `setRangeText` fallback) preserves native undo/redo; Replace All is one undo step in the tested WebKit/Chromium flow.
- **Search/spell decorations:** ProseMirror plugins and a transparent plain-mode mirror; decoration transactions have `docChanged = false` and do not touch canonical content or undo history.
- **Spell checking backend:** `spellbook` parses system Hunspell `.aff`/`.dic` files from fixed directories; installed languages are listed; one dictionary is loaded at a time; bounded word batches and suggestions; no remote calls. en_US loading was verified against the system dictionary.
- **Spell checking frontend:** 450 ms debounce, per-language cache, unique candidate words only, URL/email/digit/acronym/link filtering, suggestion context menu, Ignore, Add to dictionary, enable/disable, language selection, and installation guidance when dictionaries are absent.
- **Spell preferences:** `spell.enabled`, `spell.language`, and `spell.personal` persist in the existing `settings` table; no schema migration was needed. Ignore is session-only.
- **Printing:** print-only DOM portalled to `body`, light A4 layout via `@media print`, document-only content from the canonical renderer or plain draft, WebKitGTK print dialog through the Tauri WebView, all app chrome/decorations excluded.
- **PDF export:** native `.pdf` save dialog, flush before generation, WebKitGTK `PrintOperation` with A4 page setup and output URI, temporary file plus atomic rename, non-empty output check, no association or saved-state changes.
- **Backup:** `.linote-backup` ZIP containing `manifest.json` and `linote.db`; SQLite online backup under the store lock; format/version/timestamp/app version/schema/SHA-256/size metadata; validates the generated archive before renaming; `0600` output.
- **Restore:** explicit confirmation, path/entry/symlink/duplicate/unknown-entry/size/checksum/version/schema validation, private staging, older-schema migration, SQLite integrity checks, `linote.db.pre-restore` safety copy, rollback on failure, interrupted-restore marker recovery, and WebView reload after success.
- **UI/integration:** File Print/Export PDF/Backup/Restore, Edit Find/Replace/Find next/previous, Tools spell toggle/settings; Ctrl+F/H/P, F3/Shift+F3; status/notice feedback; existing theme and dialog tokens.
- **Security:** no new Tauri capabilities; spell checking local-only; backup entry paths never used verbatim; print/PDF uses escaping renderer; all filesystem work remains in Rust.

## Partially completed or deliberately deferred

- **Native print/PDF dialog execution:** generated print/PDF content and command boundaries are tested, but actual native print dialogs and WebKit PDF output could not be automated in this environment. Manual verification remains required.
- **Native file/backup dialogs:** the Phase 4 native dialog smoke test was never reported complete; Phase 5 backup dialog interaction also remains manually unverified.
- **Print preview:** only the platform WebKitGTK print dialog is available; no custom preview.
- **PDF pagination/page numbers:** pagination comes from WebKit; page numbers are not added.
- **Spell dictionary installation:** dictionaries are system packages, not bundled. Changing installed dictionaries requires reopening LiNote; no live rescan.
- **Backup encryption/scheduling/cloud:** explicitly out of scope.
- **CI:** workflow exists but has not run on GitHub because no remote is configured.
- **Deferred to Phase 6/7:** Debian/package validation, Rust dependency auditing/fuzzing/profiling, AppImage/RPM/DEB, update notifications, remaining product polish.

## Known issues and limitations

- Find in rich mode operates within text blocks; plain mode supports cross-line matches. Rich replacement is single-line.
- Plain Replace All relies on native `execCommand('insertText')`; the fallback path may not preserve native undo in environments without `execCommand`.
- Spell checking depends on Hunspell dictionary packages; suggestions are dictionary-driven.
- Print/PDF output may differ with WebKitGTK versions; page numbers are absent; PDF export requires the print-to-file backend.
- Backups are unencrypted and do not include external TXT/Markdown files; they include external absolute paths as recorded, which may be invalid on another machine.
- Restore replaces rather than merges. The safety copy is retained at `linote.db.pre-restore`.
- A hard process kill during a non-restore external save is still bounded by the Phase 4 atomic-write design; autosave remains the internal recovery path.
- A malformed stored document is removed from the workspace with a warning while its row is retained, as in Phase 3.

## Build and test status (executed 2026-11-25)

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | Pass |
| ESLint | `npm run lint` | Pass |
| Prettier | `npm run format:check` | Pass |
| Frontend tests | `npx vitest run` | Pass, 33 files / 251 tests |
| Playwright | `npm run test:e2e` | Pass, 21 tests (Chromium preview) |
| Rust formatting | `cargo fmt --all --check` | Pass |
| Clippy | `cargo clippy --workspace --all-targets --locked -- -D warnings` | Pass |
| Cargo tests | `cargo test --workspace --locked` | Pass, 53 tests (31 store + 22 Tauri module tests) |
| Frontend production build | `npm run build` | Pass; main JS 460.88 kB (142.47 kB gzip), Markdown chunk 108.19 kB (48.23 kB gzip), CSS 25.27 kB (5.22 kB gzip); below the 500 kB warning threshold |
| Tauri release build | `npm run tauri:build -- --no-bundle` | Pass; `target/release/linote` |
| Native launch | `timeout 6s ./target/release/linote` | Starts without panic/error; existing schema-v3 workspace opened |
| Dependency audit | `npm audit --audit-level=high` | 0 vulnerabilities |
| Native dictionaries | installed `en_US` Hunspell load/check/suggest | Pass |
| Native print/PDF/backup dialogs | manual desktop interaction | Not automated in this environment |

### Rust tests

- **Store (31):** fresh/migrated schemas, rollback, newer-schema rejection, notes/workspace/settings, associations, revision conflicts, close retention, backup/restore API, and reopen persistence.
- **Tauri modules (22):** file I/O and path/symlink/encoding/conflict limits; spell dictionary validation, embedded dictionary checks/suggestions, and installed en_US loading; print/PDF path validation and symlink/read-only rejection; backup creation/validation/restore, empty/multi-tab/file-associated workspace snapshots, traversal/symlink/duplicate/missing-entry/corrupt-checksum/bad-version rejection, failed-restore rollback/safety copy, and restart persistence.

### Frontend and browser tests

- **Vitest:** search/replace (navigation, counts, case/whole-word, Unicode, punctuation, empty/repeated queries, rich mark preservation, undo, block structure), spell hooks (misspellings, suggestions, ignore, personal words, enable/disable, language, unavailable guidance), spell preferences persistence, spell decorations, print HTML escaping/layout/plain mode, find bar, spell/restore dialogs, backup menu flows, print/PDF flows, plus all Phase 0–4 regressions.
- **Playwright:** find/replace in rich and plain mode including highlight counts and native undo, plus all previous shell/editor/tab/theme/link/reload/prototype flows.

## Phase 5 acceptance checklist

- [x] Find works in both editor modes with highlights, counts, navigation, case, and whole-word modes.
- [x] Replace/Replace All preserve unaffected formatting and work in both modes.
- [x] Rich replacement uses undoable ProseMirror transactions; plain replacement preserves native undo in tested flows.
- [x] Spell checking is local/offline and never transmits document content.
- [x] Spell checking only decorates text; it never edits content automatically.
- [x] Printing produces a clean document-only layout.
- [x] PDF export preserves supported structure/formatting via the print renderer.
- [x] PDF export does not alter the TXT/Markdown association or saved state.
- [x] Manual backups include the complete internal workspace database.
- [x] Backup creation uses SQLite's online backup API and validates the archive.
- [x] Restore validates format/version/entries/checksum/schema/integrity before replacement.
- [x] Failed restore rolls back to the safety copy and preserves the existing database.
- [x] Successful restore recovers notes, formatting, tabs, settings, and workspace state; the app reloads.
- [x] Existing Phase 0–4 behaviour and tests remain intact.
- [x] Backup/restore security paths are tested (traversal, symlink, corruption, version, rollback).
- [x] Documentation reflects the implementation and known limitations.
- [x] The application builds successfully in the available environment.

## Required user action

- Review the uncommitted Phase 5 changes and create a commit if satisfied (nothing was committed or pushed by this work).
- Manually verify native print, PDF export, and backup/restore dialogs in `npm run tauri:dev`, plus the outstanding Phase 4 native Open/Save/Save As smoke test.
- Explicitly approve Phase 6 before any further phase work begins.

## Update rules

Change phase status only with evidence against the relevant [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) gate. Record blockers and exceptions with owner and next action. Update dates using the project timezone once established. Release status must agree with [CHANGELOG.md](CHANGELOG.md) and [README.md](README.md).
