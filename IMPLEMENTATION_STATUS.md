# Implementation Status

**Overall:** Phase 6 (stabilisation, security audit, Linux compatibility) complete on Fedora Linux 44; Phase 0–5 behaviour preserved
**Last updated:** 2026-11-25
**Current phase:** Phase 6 complete — awaiting review and explicit approval to start Phase 7
**Repository:** Local Git repository on `main`. Phase 0 `c5bda4e`, Phase 1 `32dff69`, Phase 2 `973a661`, Phase 3 `4ed84b3`, Phase 4 `d901498`, Phase 5 `359d8de`; Phase 6 changes are uncommitted pending review. No remote is configured. Nothing was committed, pushed, reset, cleaned, stashed, or amended by this work.

## Environment used for validation

| Tool / library | Version |
|---|---|
| Distribution | Fedora Linux 44 (KDE Plasma 6, Wayland), x86_64 |
| Node.js / npm | 24.22.3 / 11.19.1 |
| Rust / Cargo | 1.100.0 / 1.100.0 (MSRV declared 1.90) |
| Tauri CLI / `tauri` crate | 2.12.6 / 2.12.7 |
| GTK 3 / WebKitGTK 4.1 | 3.24.52 / 2.54.2 |
| SQLite / rusqlite | 3.51.2 bundled / 0.43.0 |
| React / TypeScript / Vite | 19.3.1 / 6.0.3 / 8.3.8 |
| ProseMirror | view 1.44.0, model 1.25.13, state 1.4.4, commands 1.7.2, keymap 1.2.3, schema-list 1.6.1 |
| Markdown parser | `markdown-it` 14.3.3 |
| Spell checking | `spellbook` 0.4.2 + system Hunspell (`hunspell-en` 0.20260225) |
| Backup | `zip` 9.8.2, `sha2` 0.10.9, `tempfile` 3.27.0 |
| Printing/PDF | `webkit2gtk` 2.0.2, `gtk` 0.18.2, `glib` 0.18.5 |
| Property tests | `fast-check` 4.11.0 (TS), `proptest` 1.12.0 (Rust, dev-only) |
| Vitest / Playwright | 5.1.1 / 1.65.1 |
| Audit tools | `cargo-audit` 0.23.0, `npm audit` |

## Phase tracking

| Phase | Status | Evidence / next action |
|---|---|---|
| 0. Project foundation and technical validation | Complete for foundation scope | Commit `c5bda4e`. |
| 1. Design system and main application interface | Complete | Commit `32dff69`. |
| 2. Document editor and editing engine | Complete | Commit `973a661`. |
| 3. Persistent notes, tab management, session recovery | Complete | Commit `4ed84b3`. |
| 4. Standard file formats and document interoperability | Complete | Commit `d901498`; native dialog interaction unverified (NATIVE_VERIFICATION.md). |
| 5. Productivity features | Complete | Commit `359d8de`. |
| 6. Security, performance, compatibility | Complete | Audit, fixes, property tests, baselines, Fedora + Debian validation; see below. |
| 7. Release candidate and first release | Not started | Awaits explicit approval; packaging, installers, update notification. |

## Completed in Phase 6

### Native desktop verification

Detailed results and the manual procedure are in [NATIVE_VERIFICATION.md](NATIVE_VERIFICATION.md).

- Release build launches and renders under the hardened CSP; 3-tab workspace, order and active tab restored from a seeded SQLite database.
- Rich rendering verified visually (H1, bold, italic, link, underline, strike, bullets, wrapping, Unicode) in light and dark themes with a custom accent.
- A deliberately invalid note was isolated: dropped with a visible per-tab warning while the other tabs loaded.
- Plain-mode spell checking verified natively; flagged words matched `hunspell -l en_US` exactly for a 7-word sample.
- Editor font family/size setting verified by applying `mono` at 20 px and observing the rendering.
- `SIGKILL` during a session left `PRAGMA integrity_check = ok`; relaunch restored all three tabs.
- Single instance verified at process level: a second launch exits 0 and the process count stays at one.
- A real 7-page A4 PDF was produced through the same WebKit `PrintOperation` settings and the real print stylesheet; `pdftotext` confirmed Unicode, headings, lists and marks.
- **Not executable here:** native menu clicks and file/print/PDF/backup dialogs (no `xdotool`/`ydotool`/`wtype`, no passwordless `sudo`, Wayland session). Documented as unverified with a 15-minute manual procedure.

### Settings

- Appearance, spell and editor preferences reviewed end to end; every value is parsed field by field with a safe default, so one invalid field cannot block startup.
- Removed the global **editor text** (font family/size) group from the appearance panel after review: the formatting toolbar already applies font family and size to the selection, so two controls changed the same visual property. The appearance panel is theme and accent only (D-047).
- New tabs and opened/imported TXT files now open in **plain-text mode**; Markdown still opens rich (D-047). Existing notes keep their stored mode.
- Confirmed zoom is intentionally session state; per-tab zoom reset after restart is documented rather than changed.
- Settings persistence and migration verified by unit tests and by restarting the real application.

### Security

Full findings, severities and dispositions are in [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

- Tightened the production CSP and split dev-only origins into `devCsp`; `img-src 'none'`, and object/frame/form/base-uri denied.
- Mapped all storage errors to user-facing text; removed raw SQLite detail from the interface.
- Made load failures visible instead of an empty workspace.
- Upgraded `zip` to 9.8.2, clearing six advisories (one critical).
- Added dictionary size limits and read-only target rejection for backup/PDF.
- Confirmed capabilities remain exactly `["core:default"]`, dialogs stay in Rust, and every path is dialog-selected or an SQLite association.

### Dependencies

- `npm audit --audit-level=high`: 0 vulnerabilities.
- `cargo audit`: 0 vulnerabilities; 6 warnings remain (glib unsoundness in an unused API, and unmaintained transitive crates in Tauri's GTK/D-Bus stack), each with a recorded disposition.
- Direct-dependency licences reviewed (MIT/Apache-2.0, `spellbook` MPL-2.0 unmodified). `cargo deny` deliberately not adopted.

### Property-based and fuzz-style testing

- Rust (`proptest`, 96–128 cases each): arbitrary document payloads never panic and round-trip verbatim when accepted; titles trim or reject; settings persist or reject; non-UUID identifiers are rejected; backup and PDF path validation is total and strict; NUL bytes rejected.
- TypeScript (`fast-check`, 80–250 runs each): serialise/parse round-trips, reconciliation idempotence, search ordering/coverage/whole-word boundaries, replace-all leaves no match, spell extraction excludes URLs/emails/acronyms, text normalisation idempotence, Markdown decode either succeeds or raises `DocumentFormatError`, re-encode stability, unsafe link schemes rejected.

### Performance

Baselines, method and environment are in [PERFORMANCE.md](PERFORMANCE.md).

- Engine: 50,000-word projection 22 ms, reconcile 48 ms, literal search 0.06–0.11 ms, spell candidates 10 ms.
- Persistence: autosave 0.09–0.65 ms, workspace load 1.9 ms, 21-note database 1.6 MB.
- Backup: create 9.5 ms, validate 2.1 ms, restore 17.6 ms for a 21-note workspace.
- Startup: ~400 ms to a usable editor (backend ready ~90 ms); populated restoration adds no measurable cost.
- No optimisation was applied: measurements show no user-visible bottleneck. Work was bounded instead (spell chunking, streaming hashes, size limits).

### Reliability and recovery

- New tests for interrupted restore: missing live database, corrupt live database, healthy live database, and no-marker cases.
- `SIGKILL` recovery verified on the release binary.
- WAL durability, revision conflicts, close retention and malformed-document isolation remain covered by earlier tests.

### Linux compatibility

Recorded in [LINUX_COMPATIBILITY.md](LINUX_COMPATIBILITY.md).

- **Fedora 44:** full build, test and runtime verification on the real desktop.
- **Debian 13 (trixie)** in a rootless podman container: `npm ci`, `npm run build`, `cargo test --workspace --locked` (53 tests at that point) and `cargo build --release` all pass; `ldd` shows 0 missing libraries; WebKitGTK 2.54.3 and `hunspell-en-us` available. Vitest cannot run on Debian's Node 20.19 — a toolchain requirement, not a defect.
- Documented hard requirements discovered: Rust ≥1.90 (Debian's 1.85.1 is too old), Node ≥22.19 for the test runner.

### Defects fixed

1. Silent workspace-load failure → visible alert.
2. Discarded IPC error strings → consistent `describeError` handling.
3. Raw SQLite error text in the UI → mapped messages.
4. Escape not always closing the find bar → document-level handler.
5. Six `zip` advisories → upgrade.
6. Production CSP carried dev origins and weak directives → tightened.
7. Stale Rust MSRV and Node engine floor → corrected.

## Post-Phase-6 interface refinements (uncommitted)

Requested by the product owner before Phase 7, implemented with tests and verified on
the rebuilt release binary:

1. Toolbar font/size/paragraph selects normalised to one height, padding and drawn chevron, so they align (`controls.css`, `FormattingToolbar.tsx`).
2. Plain text is the default for new tabs and TXT files (`DEFAULT_EDITING_MODE`, D-047).
3. Text colour and highlight open a palette panel — presets, a crossed-out “no colour” swatch that removes the mark, and a custom colour field (`ColourPicker.tsx`, `colourPalette.ts`).
4. A `--border-subtle` hairline token now draws the chrome dividers, and the note surface fills the editor region (the 840 px centred column and large padding are gone, leaving a 12/16 px inset).
5. The new-tab `+` sits after the last tab inside the scrollable strip.
6. The appearance panel keeps theme and accent only; editor-text controls were removed.
7. The OS title bar is gone: the `main` window is undecorated and the tab strip carries minimise/maximise-restore/close, drags the window, and toggles maximise on double click. Eight fixed edge strips keep an undecorated Wayland window resizable (`WindowControls.tsx`, D-048; capabilities gained only the matching window permissions).
8. The app icon is the Lucide `notepad-text` glyph in muted orange, bevelled into a solid 3D object (extrusion, light rim and gradient face as three stacked SVG layers plus one drop shadow) on transparency; `src-tauri/icons/README.md` records the layer recipe, the ISC licence and regeneration commands. The taskbar shows it through a `dev.linote.app.desktop` entry with `Icon=linote-3d` (installed for the development checkout, not a packaged artefact).
9. **Muted orange** is the default accent (`#b85c2b` light, `#efa97e` dark) — a new `orange` preset, `DEFAULT_APPEARANCE`, and the `--accent` fallback. Saved preferences are not rewritten by the app.
10. The app mark (`AppMark`) draws the same bevelled notepad glyph before the first tab, inline so the `img-src 'none'` CSP stays; a unit test guards drift from the packaged SVG.
11. The menu bar carries File, Edit, View and Help only; the placeholder Format menu and the single-feature Tools menu are removed, and spell checking moved into Edit.
12. Visual refresh (D-051): pill tab chips on one chrome surface, 8/10/14 px radius scale, circular toolbar targets with 18 px group spacing, capsule mode switch, floating find bar, save pill, and the menu geometry fix so every dropdown opens under its trigger and stays on screen.
13. The DesignGuidelines token table, corner scale, row heights and component descriptions match the refreshed interface; the Help-menu regression is covered by a Playwright geometry test.

Coverage added: toolbar alignment structure is visual; clear-mark behaviour, plain
default, tab-strip placement and appearance scope have unit/Playwright assertions.
`WindowControls` has unit tests for minimise/maximise/restore/close and edge resize,
and the real window was driven through AT-SPI: `New tab` produced a plain tab with the
`Plain` toggle pressed, `Maximise window` became `Restore window`, and `Close window`
flushed and exited (see NATIVE_VERIFICATION rows 22–24).
The one pre-existing flaky property (Markdown trailing-whitespace round trip) was
reproduced (a code span whose content ends in whitespace), reformulated as a
fixed-point property, and kept as an explicit regression test.

## Verified versus unverified

| Area | Verified | Not verified |
|---|---|---|
| Startup, theming, rendering, restoration | Real desktop build | — |
| Spell checking | Real dictionary, native underlines, CLI cross-check | Context-menu clicks |
| Crash recovery | `SIGKILL`, integrity check, relaunch | Power loss / filesystem failure |
| Single instance | Process count and exit code | Visual focus raise |
| PDF | Platform print pipeline + real print CSS | Menu/dialog path in the app |
| Backup/restore | Real archives in integration tests, rollback, interrupted recovery | Native dialogs |
| File Open/Save/Import/Save As | Rust boundary tests | Native dialogs (since Phase 4) |
| Debian | Build, tests, linkage | Runtime, printing, dictionaries in a live session |

## Known issues and accepted limitations

- Native file, print, PDF and backup dialogs require manual verification; see NATIVE_VERIFICATION.md.
- PDF hyperlinks are text, not clickable annotations; no page numbers are added.
- Per-tab zoom resets to 100% after restart (documented, not changed).
- Backups are unencrypted, exclude external TXT/Markdown files, and replace rather than merge on restore.
- Final-component symlinks are rejected; parent-directory symlinks are not canonicalised (D-045).
- Non-UTF-8 Linux file names are unsupported through the UTF-8 path/IPC boundary.
- Markdown import flattens tables, images and nested structures into readable text.
- Spell dictionaries are system packages; installing a new one requires reopening LiNote.
- Plain Replace All relies on `execCommand('insertText')`; the `setRangeText` fallback may not preserve native undo in environments without it.
- The Phase 0 prototype route and its five validation commands ship in the release bundle (isolated table, no filesystem/network; accepted).
- Glib 0.18.5 unsoundness and unmaintained transitive crates from Tauri's GTK/D-Bus stack (no reachable path in LiNote's usage).
- CI has not run because no remote is configured.
- ARM64 is unverified.

## Build and test status (executed in Phase 6)

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | Pass |
| ESLint | `npm run lint` | Pass |
| Prettier | `npm run format:check` | Pass |
| Frontend tests | `npx vitest run` | Pass, 39 files / 288 tests (1 opt-in perf file skipped) |
| Playwright | `npm run test:e2e` | Pass, 25 tests |
| Rust formatting | `cargo fmt --all --check` | Pass |
| Clippy | `cargo clippy --workspace --all-targets --locked -- -D warnings` | Pass |
| Cargo tests | `cargo test --workspace --locked` | Pass, 66 tests (29 app modules + 32 store + 5 store property tests); 2 ignored perf tests |
| Frontend production build | `npm run build` | Pass; main JS 462.29 kB (142.94 kB gzip), Markdown 108.19 kB (48.23 kB gzip), CSS 26.07 kB (5.31 kB gzip) |
| Tauri release build | `npm run tauri:build -- --no-bundle` | Pass; `target/release/linote` |
| npm audit | `npm audit --audit-level=high` | 0 vulnerabilities |
| Rust audit | `cargo audit` | 0 vulnerabilities, 6 warnings (dispositions in SECURITY_AUDIT.md) |
| Engine benchmark | `LINOTE_PERF=1 npx vitest run src/editor/perf.test.ts` | Ran; results in PERFORMANCE.md |
| Persistence benchmark | `cargo test -p linote-store --release --test perf -- --ignored --nocapture` | Ran; results in PERFORMANCE.md |
| Backup benchmark | `cargo test -p linote --release --lib backup::tests::backup_performance -- --ignored --nocapture` | Ran; results in PERFORMANCE.md |
| Cold start | `scripts/perf/startup.sh` | Ran; ~400 ms fresh, ~370 ms restored |
| Crash recovery | `kill -9` + relaunch on the release binary | Pass |
| Single instance | second launch while running | Pass (process level) |
| PDF artifact | WebKit probe with the app print CSS | 7-page A4 PDF, content verified with `pdftotext` |
| Debian build/tests | podman `debian:trixie` | Pass (build + 53 tests at that point) |

## Phase 6 acceptance checklist

- [x] Outstanding native workflows verified or explicitly documented as unverified with reasons.
- [x] Settings consistent and persistent, with invalid values falling back safely.
- [x] Tauri capabilities reviewed and still `["core:default"]`.
- [x] Filesystem and backup security audited; issues fixed and recorded.
- [x] JavaScript and Rust dependencies reviewed.
- [x] Known dependency vulnerabilities investigated; the critical/high `zip` advisories fixed.
- [x] Targeted property-based testing performed at parsing and persistence boundaries.
- [x] Startup, editing, persistence and export performance measured.
- [x] Reliability and recovery tested, including `SIGKILL` and interrupted restore.
- [x] Single-instance behaviour verified at process level (focus raise not visually confirmed).
- [x] Fedora compatibility validated.
- [x] Debian compatibility validated for build and tests.
- [x] Known technical limitations documented accurately.
- [x] No proprietary document format introduced.
- [x] Relevant regression tests pass.
- [x] Documentation reflects the tested application.
- [x] The application builds in the available environments.

## Required user action

- Review the uncommitted Phase 6 changes and create a commit if satisfied (nothing was committed or pushed by this work).
- Run the manual native procedure in NATIVE_VERIFICATION.md to close the remaining native-dialog gaps.
- Decide whether the accepted limitations below are acceptable for the first release before Phase 7 packaging begins.
- Explicitly approve Phase 7 before any packaging work starts.

## Update rules

Change phase status only with evidence against the relevant [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) gate. Record blockers and exceptions with owner and next action. Release status must agree with [CHANGELOG.md](CHANGELOG.md) and [README.md](README.md).
