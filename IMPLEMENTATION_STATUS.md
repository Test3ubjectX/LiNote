# Implementation Status

**Overall:** Phase 3 persistent notes, tab management, and session recovery complete on Fedora Linux 44 (x86_64); Phase 4 not started
**Last updated:** 2026-11-25
**Current phase:** Phase 3 complete — awaiting approval to start Phase 4
**Repository:** Local Git repository on `main`. Phase 0 `c5bda4e`, Phase 1 `32dff69`, Phase 2 `973a661`; Phase 3 changes are uncommitted pending review. Git identity is configured; no remote is set.

## Environment used for validation

| Tool / library | Version |
|---|---|
| Distribution | Fedora Linux 44 (KDE Plasma), x86_64 |
| Node.js / npm | 24.22.3 / 11.19.1 |
| Rust / Cargo | 1.100.0 / 1.100.0 |
| Tauri CLI / `tauri` crate | 2.12.6 / 2.12.7 |
| Tauri single-instance plugin | 2.5.5 |
| GTK 3 / WebKitGTK 4.1 | 3.24.52 / 2.54.2 |
| SQLite / rusqlite | 3.51.2 bundled / 0.43.0 |
| React / TypeScript / Vite | 19.3.1 / 6.0.3 / 8.3.8 |
| ProseMirror | view 1.44.0, model 1.25.13, state 1.4.4, commands 1.7.2, keymap 1.2.3, schema-list 1.6.1 |
| Vitest / Playwright | 5.1.1 / 1.65.1 |

## Phase tracking

| Phase | Status | Evidence / next action |
|---|---|---|
| 0. Project foundation and technical validation | Complete for foundation scope | Commit `c5bda4e`. |
| 1. Design system and main application interface | Complete | Commit `32dff69`. |
| 2. Document editor and editing engine | Complete | Commit `973a661`. |
| 3. Persistent notes, tab management, session recovery | Complete | See below; external files remain Phase 4. |
| 4. File operations and settings | Not started | External TXT/Markdown/`.linote` workflows, dialogs, loss warnings, file association. |
| 5. Product polish and integration | Not started | Full tab UX polish, app shortcuts, single-instance UX review, update notice, accessibility/native E2E. |
| 6. Security, performance, compatibility | Not started | Debian/package validation, audits, fuzzing, profiling, distro matrix. |
| 7. Release candidate and first release | Not started | AppImage/RPM/DEB artifacts, signatures/checksums, verified installer, release notes. |

## Completed in Phase 3

- **SQLite schema v2:** `notes`, `workspace_tabs`, `workspace_state`, `pending_closes`, `settings`; indexes, foreign keys, WAL, `user_version` migrations. Phase 0 validation table preserved.
- **Migrations:** fresh v0→1→2, Phase 0 v1→2 with data retained, idempotent reopen, transaction rollback on a conflicting schema, newer-version rejection.
- **Repositories:** typed Rust operations for notes, workspace, views, retention, repair, and settings; typed Tauri commands and a frontend `WorkspaceRepository` contract.
- **Notes persistence:** canonical `.linote` envelopes with schema/mode/title/size validation, UUID identity, timestamps, optimistic revisions; deterministic serialization.
- **Workspace persistence:** ordered tabs, active tab, per-tab mode, cursor/selection, scroll, and retention records; restoration repairs invalid active/tab references.
- **Tab lifecycle:** empty rich new tab; select; drag reorder; Ctrl+Shift+PageUp/Down; rename (double-click/context menu/Enter/Escape); close button/middle-click/context/close-others/close-right/Ctrl+W; final-tab close.
- **Close retention:** 5 s SQLite-backed retention, non-blocking Undo toast, LIFO multiple-close behavior, position/view restoration, timer + startup + operation expiry cleanup.
- **Autosave:** 500 ms document debounce, 1 s view debounce, per-note save queue, revision-conflict rejection, no-op write avoidance, saving/saved/unsaved/error status only after backend confirmation.
- **Flush paths:** tab switch, close, mode switch, rename, shutdown, and pending plain draft reconciliation before persistence.
- **Recovery:** transaction-based consistency, startup expiry/repair, malformed-document removal from the visible workspace with warning while retaining note rows, load-error state instead of crash.
- **Settings migration:** Phase 1 appearance values imported once into `settings.appearance`; SQLite precedence on later launches; local storage retained as a mirror/fallback.
- **Single instance/lifecycle:** Tauri single-instance plugin focuses the existing window; close handler flushes with a 2 s timeout then uses a typed exit command.
- **Security:** validated IDs/titles/envelopes/settings; parameterized SQL; no SQL/path IPC; files/dir 0600/0700; no new Tauri permissions.
- **UI:** tab context menu, inline rename, drag feedback, Undo toast, save-state status, loading/empty states, recovery save-error banner.

## Partially completed or deliberately deferred

- **External file association/open/save** is Phase 4; `is_temporary` remains 1 for all notes.
- **Native close/keyboard automation:** the flush lifecycle is unit/controller tested and the close handler implemented, but X-button/Alt-F4 automation is not available here. Underlying `flushAll` and single-instance process behavior are tested.
- **Revision-conflict recovery UI:** conflicts are visible save errors and never overwrite newer data; a guided reload/merge flow is future work.
- **Orphan malformed notes:** retained in SQLite after workspace repair, but no recovery/export UI exists yet.
- **Per-tab zoom persistence:** zoom is per-session and resets to 100% on restart; cursor/selection/scroll/mode are persisted.
- **Autosave/startup profiling:** not separately benchmarked; Phase 2 document-engine numbers apply.
- **Native dark/close screenshots:** browser preview captures dark/undo; native light empty/restored states inspected.
- **CI:** workflow exists but has not run on GitHub (no remote).
- **Deferred:** Debian/packages, audits, fuzzing, budgets.

## Known issues and limitations

- A save failing (disk/database error) leaves the note unsaved in memory and shows “Save failed”; the user must retry or recover later. Closing aborts if the pre-close flush fails.
- Expired retention deletes a closed temporary note; undo after expiry fails safely.
- The visible recovery warning does not expose the retained malformed note bytes yet.
- Closing the final tab leaves the normal empty state; no new note is auto-created.
- Native process termination that bypasses the close handler can lose up to the 500 ms debounce window; committed saves and workspace/tab transactions survive.
- File permissions protect the DB through the `0700` directory; WAL/SHM files are also set to `0600`.

## Build and test status (executed 2026-11-25)

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | Pass |
| ESLint | `npm run lint` | Pass |
| Prettier | `npm run format:check` | Pass |
| Frontend tests | `npx vitest run` | Pass, 19 files / 158 tests |
| Playwright | `npx playwright test` | Pass, 19 tests (Chromium preview) |
| Rust formatting | `cargo fmt --all --check` | Pass |
| Clippy | `cargo clippy --workspace --all-targets --locked -- -D warnings` | Pass |
| Cargo tests | `cargo test --workspace --locked` | Pass, 21 store tests |
| Frontend production build | `npm run build` | Pass; app 411.69 kB JS (128.41 kB gzip), backend chunk 127.58 kB (39.75 kB gzip), CSS 20.55 kB (4.47 kB gzip) |
| Tauri release build | `npm run tauri:build -- --no-bundle` | Pass; `target/release/linote` |
| Native migration | launch against existing v1 database | v1→v2, validation data retained, new tables present |
| Native permissions | `stat` app data | directory `0700`, DB/WAL/SHM `0600` |
| Appearance migration | native settings row | `appearance` value imported from local storage |
| Single instance | launch second binary | second exited 0; one process remained |
| Dependency audit | `npm audit --audit-level=high` | 0 vulnerabilities |

### Migration and recovery tests (Rust)

- Fresh DB creates all six tables.
- Phase 0 v1 DB retains its validation row after v1→v2.
- Conflicting table causes migration failure with `user_version` still 1.
- Reopen/migration is idempotent; newer schema rejected.
- Revision conflicts rejected without overwriting.
- FK insert violations and note-delete cascades verified.
- Pending close expiry removes only unopened notes.
- Workspace repair removes invalid tab refs without deleting note rows.
- Workspace/reopen restores order, active tab, view state.
- Settings upsert/validation.

### Recovery test status

- Controller restart restores rich/plain content, mode, selection, and scroll.
- Malformed-doc workspace is repaired with a warning; valid tabs remain.
- Load failure returns a visible error state.
- Close/undo/multi-close/expiry and tab order persistence tested.
- Native process was launched and restored an existing saved workspace; exact X-button close automation is not available.

## Phase 3 acceptance checklist

- [x] Notes, workspace, settings repositories implemented.
- [x] Versioned migrations and Phase 0 compatibility.
- [x] Canonical documents persist; schema/mode/size validated.
- [x] Foreign keys and safe database errors.
- [x] New tabs empty; autosave; rename; content/formatting survive restart; plain edits reconciled; notes independent.
- [x] Multiple tabs, order/active/mode persistence, cursor/selection/scroll restoration, all valid tabs restored.
- [x] Close button, middle-click, context-menu close, rename, drag reorder, close Undo, multiple close, expiry, no confirmation.
- [x] Debounced autosave; flush on switch/close/mode/rename/shutdown; pending plain drafts; visible save failures; revision protection.
- [x] Crash recovery via transactions, startup cleanup, and workspace repair.
- [x] Appearance migration, theme/accent persistence, one-time import.
- [x] Single-instance implementation and process evidence.
- [x] TypeScript, ESLint, Prettier, frontend/Playwright tests, Rust fmt/Clippy/Cargo tests, production build, preserved Phase 0–2 tests.
- [x] Restrictive DB permissions; no unrestricted SQL IPC; no new Tauri permissions; no note content in logs.
- [x] Architecture, decisions, plan, status, security, changelog, README, screenshots updated.

## Required user action

- Review and create the Phase 3 commit. Nothing has been committed or pushed by this work.
- Approve Phase 4 before implementing external file operations.

## Update rules

Change phase status only with evidence against the relevant [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) gate. Record blockers and exceptions with owner and next action. Update dates using the project timezone once established. Release status must agree with [CHANGELOG.md](CHANGELOG.md) and [README.md](README.md).
