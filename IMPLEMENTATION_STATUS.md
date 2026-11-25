# Implementation Status

**Overall:** Phase 2 editor and editing engine complete on Fedora Linux 44 (x86_64); Phase 3 not started
**Last updated:** 2026-11-25
**Current phase:** Phase 2 complete — awaiting approval to start Phase 3
**Repository:** Local Git repository on `main`. Phase 0 is committed at `c5bda4e`; Phase 1 at `32dff69`. Phase 2 changes are uncommitted pending review. Git identity is configured. No remote is set.

## Environment used for validation

| Tool / library | Version |
|---|---|
| Distribution | Fedora Linux 44 (KDE Plasma), x86_64 |
| Node.js / npm | 24.22.3 / 11.19.1 |
| Rust / Cargo | 1.100.0 / 1.100.0 |
| Tauri CLI / `tauri` crate | 2.12.6 / 2.12.7 |
| GTK 3 / WebKitGTK 4.1 | 3.24.52 / 2.54.2 |
| SQLite | 3.51.2 (bundled through rusqlite 0.43.0) |
| React / TypeScript / Vite | 19.3.1 / 6.0.3 / 8.3.8 |
| ProseMirror | view 1.44.0, model 1.25.13, state 1.4.4, commands 1.7.2, keymap 1.2.3, schema-list 1.6.1, history 1.5.2 |
| Lucide React | 1.80.0 |
| Vitest / Playwright | 5.1.1 / 1.65.1 |

## Phase tracking

| Phase | Status | Evidence / next action |
|---|---|---|
| 0. Project foundation and technical validation | Complete for foundation scope | Commit `c5bda4e`; Debian/packages/budgets remain Phase 6/7. |
| 1. Design system and main application interface | Complete | Commit `32dff69`; shell, themes, components, CI/policies. |
| 2. Document editor and editing engine | Complete | Rich/plain editing, toolbar, shortcuts, undo/redo, statistics, links, zoom, tests; see below. |
| 3. Local persistence and lifecycle | Not started | Replace in-memory sessions with SQLite notes/session repository, autosave/flush, restore, close/Undo queue, crash recovery. |
| 4. File operations and settings | Not started | TXT/Markdown/`.linote` flows, export warnings, dialogs, settings persistence (including appearance migration). |
| 5. Product polish and integration | Not started | Full tab UX, shortcuts/menus, single-instance focus, update notice, accessibility/native E2E review. |
| 6. Security, performance, compatibility | Not started | Debian/package validation, dependency audits, fuzzing, profiling budgets. |
| 7. Release candidate and first release | Not started | AppImage/RPM/DEB artifacts, checksums/signatures, verified installer, release notes. |

## Completed in Phase 2

- **Editor technology:** raw ProseMirror selected and documented (D-025); no Tiptap or new editor framework.
- **Schema v2:** paragraphs, headings 1–3, flat bullet/ordered lists; bold, italic, underline, strikethrough, links, text colour, highlight, font family, font size; paragraph/heading/list-item alignment. Version 1 documents load with defaults; unknown versions and unsafe content are rejected.
- **Rich editing:** text entry, multiple paragraphs, headings, lists, all supported marks, links, selection-aware formatting, block/alignment commands, keyboard shortcuts, list Enter behaviour, and undo/redo.
- **Toolbar:** connected to the active editor, disabled in plain mode, reflects active/inactive/mixed states, handles colours/fonts/sizes/headings/lists/links/alignment, and keeps editor focus after commands.
- **Plain mode:** real editable textarea over the projection; reconciliation only on return to rich; no-edit switches are no-ops; caret maps both directions; formatting/alignment on surviving content is preserved; errors are surfaced instead of switching destructively.
- **Toolbar/link dialog:** validated http/https/mailto links, prefill/edit/remove, modal focus containment, Escape handling, and unsafe-scheme errors.
- **History:** ProseMirror history per tab; reconciliation is one undoable transaction; no history for no-edit mode switches; plain draft uses native textarea undo.
- **Statistics:** accurate 1-based block line/column in Unicode code points, Unicode-aware word counts, code-point character counts including whitespace/newlines, mode, UTF-8, zoom, and non-misleading dirty state.
- **Zoom:** per-tab 50–200% in 10% steps via View menu and Ctrl+=/−/0, applied to editor content only.
- **Sessions:** one in-memory editor session per placeholder tab preserves content, selection, mode, zoom, and history while switching; no persistence.
- **Security:** schema/link validation, click interception, no raw HTML in the editor, no new Tauri permissions.
- **Tests:** component/model/workspace coverage plus real Chromium editing flows; 5,000-word performance benchmark.

## Partially completed or deliberately deferred

- **Persistence/session restore:** none. Tabs/sessions are memory-only and reload loses content.
- **Pending plain drafts:** if the process ends while plain mode has unapplied edits, the draft is lost (no autosave). Phase 3 must define flush behavior.
- **Native-window E2E:** Playwright still runs against Vite preview; native WebKit automation requires `tauri-driver` (D-017).
- **Native dark/zoom capture:** native light shell was visually inspected; dark and formatted editor screenshots are Chromium previews. Zoom was verified in Chromium; WebKitGTK zoom was not separately visually measured.
- **Shift+Enter:** unsupported because the schema excludes hard-break nodes; Enter creates blocks.
- **Nested lists, blockquotes, tables, images, attachments:** deliberately unsupported.
- **Pasted font families:** paste parsing ignores arbitrary CSS font stacks; toolbar offers sans/serif/mono only.
- **Mixed alignment across blocks:** toolbar reflects the current block, not a mixed state.
- **CI:** workflow exists; still not executed on GitHub because no remote exists.
- **Cargo audit/license review:** still Phase 6.
- **AppImage/RPM/DEB, Debian validation, performance budgets:** still Phase 6/7.

## Known issues and limitations

- A completely rewritten plain line loses inline marks and becomes a left-aligned paragraph; inserted lines are paragraphs; inserted paragraph lines split lists; merging keeps the first block style. These are tested/documented.
- Undo after reconciliation reverts the rich document but does not restore the plain-text editing session or its draft.
- Rich and plain histories are separate (ProseMirror vs native textarea).
- Line count uses text blocks, not soft-wrapped rows; columns/characters use code points.
- Word counting treats hyphenated terms as multiple words and punctuation/emoji-only runs as zero words.
- The editor link mark prevents webview navigation; external opening is intentionally not implemented yet.
- Tabs still have no rename/reorder/context menu/undo-close; these remain Phase 5.
- Displayed save state is editor-dirty/temporary only; no disk save exists.
- The font family stack depends on installed Noto/DejaVu/system fonts with graceful fallback.

## Build and test status (executed 2026-11-25)

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | Pass, no diagnostics |
| ESLint | `npm run lint` | Pass, no diagnostics |
| Prettier | `npm run format:check` | Pass |
| Frontend tests | `npx vitest run` | Pass, 18 files / 142 tests |
| Playwright | `npx playwright test` | Pass, 14 tests (Chromium) |
| Rust formatting | `cargo fmt --all --check` | Pass |
| Clippy | `cargo clippy --workspace --all-targets -- -D warnings` | Pass, no warnings |
| Cargo tests | `cargo test --workspace --locked` | Pass, 8 store tests |
| Frontend production build | `npm run build` | Pass; 493.03 kB JS (154.73 kB gzip), 18.06 kB CSS (4.16 kB gzip); lazy prototype 8.53 kB |
| Tauri release build | `npm run tauri:build -- --no-bundle` | Pass; `target/release/linote` |
| Native launch | `./target/release/linote` + active-window capture | Window rendered the empty rich editor, toolbar, status, and placeholder |
| Dependency audit | `npm audit --audit-level=high` | 0 vulnerabilities |
| Clean-copy install | temp copy: `npm ci`, `npm run verify:web`, `cargo test --workspace --locked` | Pass |

### Performance measurement (5,000 words, 200 paragraphs, mixed marks)

| Operation | Average |
|---|---|
| Projection | 1.96 ms |
| Serialization | 0.49 ms |
| Parsing/validation | 1.02 ms |
| Reconciliation, no edits | 4.33 ms |
| Reconciliation, one word | 4.42 ms |
| Statistics | 0.84 ms |

Measured with `vite-node` on the development machine; averages of 20–100 runs. Not release guarantees.

## Phase 2 acceptance checklist

- [x] Tiptap versus raw ProseMirror decision documented (D-025).
- [x] Production editor architecture implemented.
- [x] Canonical document remains the source of truth.
- [x] Schema validated and serializable; v1 read compatibility and v2 output.
- [x] Existing Phase 0 model/reconciliation tests preserved and expanded.
- [x] Text entry, paragraphs, headings, lists.
- [x] Bold, italic, underline, strikethrough.
- [x] Hyperlinks with safe-scheme validation.
- [x] Text colour, highlight, font family, font size, alignment.
- [x] Plain-text mode editable.
- [x] Projection correct.
- [x] Mode switching without edits is non-destructive and history-neutral.
- [x] Mode switching after edits reconciles and preserves mappable formatting.
- [x] Reconciliation deterministic; Phase 0 regressions pass.
- [x] Edge cases covered (insertions, deletions, splits, merges, lists, headings, links, Unicode, empty, large rewrites, 5,000 words).
- [x] Known limitations documented.
- [x] Mode switching and deterministic caret mapping.
- [x] Undo/redo works; documented mode-switch limitation.
- [x] Keyboard shortcuts work (Ctrl+B/I/U/Z/Y/A/K, Ctrl+Shift+7/8, zoom).
- [x] Toolbar reflects selection and mixed formatting.
- [x] Line/column, word, character, UTF-8, zoom, and dirty state accurate.
- [x] Zoom does not alter document formatting.
- [x] Editor works in light/dark/system themes.
- [x] TypeScript, ESLint, Prettier, frontend tests, Rust format/Clippy/Cargo tests, production build pass.
- [x] Existing Phase 0/1 tests pass.
- [x] No unsafe hyperlink schemes accepted.
- [x] No unsafe HTML rendering introduced in the editor.
- [x] No Tauri permissions added.
- [x] Architecture, decisions, plan, status, design guidelines, security, changelog, and README updated.

## Required user action

- Review and create the Phase 2 commit. Nothing has been committed or pushed by this work.
- Approve Phase 3 before implementing persistence/session lifecycle.
- Decide when to run the Debian/package validation.

## Update rules

Change phase status only with evidence against the relevant [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) gate. Record blockers and exceptions with owner and next action. Update dates using the project timezone once established. Release status must agree with [CHANGELOG.md](CHANGELOG.md) and [README.md](README.md).
