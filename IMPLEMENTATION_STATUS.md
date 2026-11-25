# Implementation Status

**Overall:** Phase 0 foundation and technical validation complete on Fedora Linux 44 (x86_64); Phase 1 not started
**Last updated:** 2026-11-25
**Current phase:** Phase 0 complete — awaiting approval to start Phase 1
**Repository:** Local Git repository on `main`; no remote configured; no commit created because Git identity is not configured.

## Environment used for validation

| Tool / library | Version |
|---|---|
| Distribution | Fedora Linux 44 (KDE Plasma), x86_64 |
| Node.js / npm | 24.22.3 / 11.19.1 |
| Rust / Cargo | 1.100.0 / 1.100.0 |
| Tauri CLI / `tauri` crate | 2.12.6 / 2.12.7 |
| GTK 3 | 3.24.52 |
| WebKitGTK 4.1 | 2.54.2 |
| libsoup 3 | 3.6.6 |
| SQLite | 3.51.2 (bundled through rusqlite 0.43.0) |
| React / TypeScript / Vite | 19.3.1 / 6.0.3 / 8.3.8 |
| Vitest / Playwright | 5.1.1 / 1.65.1 |

## Phase tracking

| Phase | Status | Evidence / next action |
|---|---|---|
| 0. Project foundation and technical validation | Complete for foundation scope | See checklist and deferred items below; evidence recorded in this file. |
| 1. Repository foundation | Not started | Phase 0 created workspace, lockfiles, capability baseline, store, migrations, fixtures, and setup docs. Remaining: CI, formal toolchain/dependency policy, logging policy, fresh-checkout proof. |
| 2. Core editor and document model | Not started | Requires Tiptap UI decision, full schema, keyboard/accessibility work, and the Phase 0 reconciliation baseline. |
| 3. Local persistence and lifecycle | Not started | Requires notes/session schema, autosave, session restore, close/Undo queue, and crash recovery tests. |
| 4. File operations and settings | Not started | Requires import/export codecs, loss warnings, dialogs, and settings persistence. |
| 5. Product polish and integration | Not started | Requires tabs, menus, shortcuts, single-instance focus, update notice, accessibility review, and native E2E. |
| 6. Security, performance, compatibility | Not started | Requires Debian validation, package smoke tests, dependency audits, fuzzing, and numeric performance budgets. |
| 7. Release candidate and first release | Not started | Requires AppImage/RPM/DEB artifacts, checksums/signatures, verified install script, and release notes. |

## Completed in Phase 0

- Git repository initialised on `main`; `.gitignore` covers Node, Rust/Tauri output, test reports, local databases, logs, and environment files. Dependency lockfiles are present and intended for version control.
- Tauri 2 application scaffold with a React 19 + strict TypeScript frontend, Vite dev server, and Rust backend.
- Typed frontend/backend bridge (`app_info` and validation-record commands) verified in the running desktop window.
- Minimal Tauri capability allowlist (`core:default`) and a CSP limited to the app, IPC, and the Vite dev websocket.
- SQLite store crate with bundled SQLite, `PRAGMA user_version` migrations, input bounds, CRUD, and typed errors. The app creates `linote.db` under `~/.local/share/dev.linote.app/` with directory mode `0700` and file mode `0600`.
- Canonical ProseMirror document model with paragraphs, headings 1–3, flat bullet/ordered lists, and bold/italic/underline/link/colour/font-size marks.
- Plain-text projection, line → token → character reconciliation, `.linote` versioned JSON codec, and undo/redo helpers.
- Phase 0 validation harness in the app shell showing backend information, a real SQLite CRUD check, and the rich/plain mode prototype.
- Quality tooling: strict TypeScript, ESLint, Prettier, Vitest + Testing Library + jsdom, Playwright, `cargo fmt`, Clippy with `-D warnings`, and Cargo tests.
- Documentation updated across README, ARCHITECTURE, DECISIONS, DEVELOPMENT_PLAN, IMPLEMENTATION_STATUS, CHANGELOG, and SECURITY.

## Partially completed or deliberately deferred

- **Debian validation** — not exercised. Debian 13 (or a release with `libwebkit2gtk-4.1-dev`) is the expected baseline. Deferred to Phase 6/7 (D-018).
- **Package formats** — AppImage, RPM, and DEB were not built; `tauri build` was run with `--no-bundle`. Deferred to Phase 7.
- **Numeric performance budgets** — commands are recorded, but startup/memory/autosave budgets need profiling in Phase 6.
- **`.linote` migration** — version fields and rejection of unknown versions exist; automated migration/versioned codecs are deferred to Phase 3/4.
- **Native-window end-to-end automation** — Playwright runs only against the Vite preview. `tauri-driver`/WebKitWebDriver is not installed; native UI coverage is manual for now (D-017).
- **Tiptap** — not introduced. Phase 0 validated ProseMirror core directly; the editor UI layer is a Phase 2 decision (D-016).
- **Git commit** — no commit was created because `user.name` and `user.email` are unset. No history was rewritten and no remote was added.

## Known issues and limitations

- Plain-mode reconciliation cannot preserve formatting on completely rewritten lines: such a line loses old marks and becomes a paragraph. Inserted lines are paragraphs; splitting a heading duplicates the heading; inserting a paragraph between list items splits the list; deleting a separator keeps the first line's block style. These are tested, documented behaviors, not silent conversions.
- Nested lists, blockquotes, images, tables, and other rich nodes are outside the Phase 0 schema and must not be claimed as supported.
- The alignment algorithm caps LCS work (250,000 sequence cells, 1,000,000 character cells). Very large rewrites degrade to contiguous replacement but still reproduce the edited text exactly.
- The validation table (`validation_records`) is a Phase 0 proof, not the notes schema. It must be removed or migrated when Phase 3 introduces real tables.
- The browser preview cannot reach the backend or database; the UI reports that explicitly.
- The application currently makes no network calls. Update checking is not implemented.
- License, contribution process, security contact, and repository URL remain unset placeholders.

## Build and test status (executed 2026-11-25)

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | Pass, no diagnostics |
| ESLint | `npm run lint` | Pass, no diagnostics |
| Prettier | `npm run format:check` | Pass, all matched files formatted |
| Frontend unit tests | `npx vitest run` | Pass, 5 files / 49 tests |
| Frontend production bundle | `npm run build` | Pass (Vite 8.3.8) |
| Playwright smoke | `npx playwright test` | Pass, 2 tests (Chromium 1255) |
| Rust formatting | `cargo fmt --all --check` | Pass |
| Clippy | `cargo clippy --workspace --all-targets -- -D warnings` | Pass, no warnings |
| Cargo tests | `cargo test --workspace` | Pass, 8 store tests + doc tests |
| Desktop release build | `npm run tauri:build -- --no-bundle` | Pass; binary at `target/release/linote` |
| Desktop launch smoke | `./target/release/linote` (12 s timeout) | Process stayed alive with no errors; window shown; database created |
| SQLite persistence across restart | `cargo test -p linote-store persists_records_across_reopen` | Pass |

The launch smoke created `~/.local/share/dev.linote.app/linote.db` with `PRAGMA user_version = 1` and the `validation_records` table. A screenshot check confirmed the window displays live application info from Rust (name, version, backend, schema version, database path) and the editor prototype.

## Phase 0 acceptance checklist

- [x] Existing repository and documentation safely inspected; no history existed to preserve.
- [x] Git workflow established without destructive changes (repository initialised on `main`; nothing committed yet).
- [x] Appropriate `.gitignore` configured.
- [x] Dependency and tool versions documented.
- [x] Development setup instructions available (README).
- [x] Tauri 2 application scaffold established.
- [x] React and strict TypeScript frontend working.
- [x] Rust backend working.
- [x] Frontend/backend communication verified in the running window.
- [x] Desktop application launches successfully on Fedora 44.
- [x] Production build succeeds with `--no-bundle` in the available environment.
- [x] SQLite integration validated.
- [x] CRUD operations tested (Rust and through the live IPC wrapper).
- [x] Persistence across application restarts verified by reopening the database file.
- [x] Database integration decision documented (D-014).
- [x] Editor technology evaluated (D-013, D-016).
- [x] Unified document model investigated.
- [x] Rich/plain switching prototype implemented.
- [x] Formatting preservation tests implemented.
- [x] Text-editing edge cases investigated and tested.
- [x] External TXT/Markdown export limitations documented.
- [x] Remaining architectural risks identified (D-013, D-015, D-017).
- [x] TypeScript checks pass.
- [x] ESLint checks pass.
- [x] Formatting checks pass.
- [x] Frontend tests pass.
- [x] Rust formatting passes.
- [x] Clippy passes with no warnings.
- [x] Cargo tests pass.
- [x] Production build passes.
- [x] Architecture documentation updated.
- [x] Technical decisions documented.
- [x] Development plan updated.
- [x] Implementation status updated.
- [x] Changelog updated.
- [x] README updated.

## Required user action

- Configure Git identity (`git config user.name "…"`, `git config user.email "…"`) and review the initial commit. Nothing has been committed or pushed.
- Approve Phase 1 before further feature work.
- Decide whether Debian/package validation must move earlier than Phase 6/7; the current plan defers it explicitly.

## Update rules

Change phase status only with evidence against the relevant [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) gate. Record blockers and exceptions with owner and next action. Update dates using the project timezone once established. Release status must agree with [CHANGELOG.md](CHANGELOG.md) and [README.md](README.md).
