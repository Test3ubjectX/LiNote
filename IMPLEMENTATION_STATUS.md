# Implementation Status

**Overall:** Phase 1 design system and application shell complete on Fedora Linux 44 (x86_64); Phase 2 not started
**Last updated:** 2026-11-25
**Current phase:** Phase 1 complete — awaiting approval to start Phase 2
**Repository:** Local Git repository on `main`. Phase 0 is committed at `c5bda4e`; Phase 1 changes are uncommitted pending review. Git identity is configured. No remote is set.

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
| Lucide React | 1.80.0 |
| Vitest / Playwright | 5.1.1 / 1.65.1 |

## Phase tracking

| Phase | Status | Evidence / next action |
|---|---|---|
| 0. Project foundation and technical validation | Complete for foundation scope | Committed at `c5bda4e`; deferred Debian/package/budget items remain in Phase 6/7. |
| 1. Design system and main application interface | Complete | Shell, tokens, themes, components, tests, CI/policies and documentation implemented; see below. |
| 2. Core editor and document model | Not started | Requires Tiptap/ProseMirror editor surface, mode-switch integration, keyboard editing, status calculations. |
| 3. Local persistence and lifecycle | Not started | Requires notes/session schema, autosave, restore, close/Undo queue, crash recovery. |
| 4. File operations and settings | Not started | Requires codecs, loss warnings, dialogs, settings persistence (including migrating appearance preferences). |
| 5. Product polish and integration | Not started | Requires full tab UX, shortcuts, toolbar overflow handling, single-instance focus, update notice, accessibility review, native E2E. |
| 6. Security, performance, compatibility | Not started | Requires Debian validation, package smoke tests, dependency audits, fuzzing, performance budgets. |
| 7. Release candidate and first release | Not started | Requires AppImage/RPM/DEB artifacts, checksums/signatures, verified install script, release notes. |

## Completed in Phase 1

- **Application shell:** fixed vertical order (tabs → menu bar → formatting toolbar → editor → status bar), no sidebar, editor fills remaining height, shell does not scroll, only the editor does.
- **Design system:** centralised tokens for light/dark surfaces, text, borders, accent, status colours, spacing, radii, typography, control/row sizes, motion, focus, and layering. Components consume semantic variables.
- **Themes:** light (default), dark, and follow-system with live `prefers-color-scheme` changes. Five preset accents plus custom hex; readable foreground chosen by luminance; values persist under `linote.appearance.v1` through a replaceable settings service.
- **Tabs:** active/inactive/hover/unsaved states, close controls, new-tab control, horizontal overflow, roving focus and Arrow/Home/End navigation. Representative tabs are in-memory only.
- **Menus:** File/Edit/View/Format/Help with accessible dropdowns, disabled planned actions, enabled New tab and Appearance actions, Escape/outside-click dismissal, Arrow Left/Right menu switching, and focus return.
- **Formatting toolbar:** grouped bold/italic/underline/strikethrough, text and highlight colours, font family/size, paragraph style, lists, link, and alignment controls with pressed/disabled states, accessible labels, tooltips, and a visible `Preview` boundary. It scrolls horizontally at narrow widths.
- **Editor workspace:** non-editable, theme-aware placeholder with honest empty states for an open note and no open notes. The Phase 0 harness remains separately reachable.
- **Status bar:** line/column, words, characters, encoding, zoom, and save state placeholders; compact and anchored at the bottom.
- **Reusable components:** `IconButton`, `ToolbarButton`, `ColourPicker`, `Separator`, `TabItem`, `TabBar`, `MenuBar`/`MenuDropdown`, `FormattingToolbar`, `EditorWorkspace`, `StatusBar`, `ApplicationShell`, `ThemeProvider`, `ThemeSelector`.
- **Prototype preservation:** Phase 0 harness moved to lazy `#/prototype`, with scoped styles and no inclusion in the default bundle.
- **Foundation:** GitHub Actions CI (frontend + Rust), dependency policy, logging policy, capability review (unchanged `core:default`), and clean-copy installation verification.
- **Screenshots:** verified native light screenshot and Chromium dark/narrow previews under `docs/screenshots/`.

## Partially completed or deliberately deferred

- **Native dark-theme screenshot** was not captured; dark and narrow layouts were visually inspected in the Chromium preview, and the native light window was inspected in WebKitGTK. Theme behaviour itself is covered by component/Playwright tests.
- **Playwright** still runs against Vite preview only; it does not exercise the native Tauri window. `tauri-driver`/WebKitWebDriver remains deferred (D-017).
- **CI** is implemented but has not executed on GitHub because no remote exists. The same commands were run locally and in a clean temporary copy.
- **Cargo dependency audit** (`cargo audit`/`cargo deny`) and license review are still Phase 6.
- **Appearance persistence** uses WebKit `localStorage`; Phase 4 must migrate it into the settings table.
- **Toolbar overflow** uses an internal horizontal scroll. A discoverable overflow menu is deferred to Phase 5.
- **Menu actions** other than New tab and Appearance are intentionally disabled until their phases exist.
- **Tab behaviours** such as drag reorder, middle-click close, context menu, rename, and undo-close are deferred as specified.

## Known issues and limitations

- Tabs create only placeholder records; closing or adding tabs creates no document and survives nothing after reload.
- The editor is a placeholder; no text can be entered until Phase 2.
- Formatting controls change their own pressed/selected state only, clearly marked `Preview`; they do not modify a document.
- Status counts are placeholders, not document statistics.
- The native window uses the platform title bar; custom window chrome is out of scope.
- The appearance control hides its text label below 760px and keeps an icon-only labelled button.
- Below 560px the status bar hides word/character placeholders to preserve the save state. The configured minimum window is 640px.
- The appearance side-effect writes defaults on first mount; this is harmless but will be replaced by the Phase 4 settings service.
- No network calls, telemetry, or note-content persistence exist in Phase 1.

## Build and test status (executed 2026-11-25)

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | Pass, no diagnostics |
| ESLint | `npm run lint` | Pass, no diagnostics |
| Prettier | `npm run format:check` | Pass |
| Frontend unit/component tests | `npx vitest run` | Pass, 12 files / 90 tests |
| Frontend production build | `npm run build` | Pass; shell 249.63 kB (78.28 kB gzip), lazy prototype 101.62 kB (31.15 kB gzip) |
| Playwright | `npx playwright test` | Pass, 7 tests |
| Rust formatting | `cargo fmt --all --check` | Pass |
| Clippy | `cargo clippy --workspace --all-targets -- -D warnings` | Pass, no warnings |
| Cargo tests | `cargo test --workspace --locked` | Pass, 8 store tests + doc tests |
| Desktop release build | `npm run tauri:build -- --no-bundle` | Pass; binary at `target/release/linote` |
| Native launch + screenshot | `./target/release/linote` + active-window capture | Window rendered the shell with live Rust data; screenshot saved |
| Clean-checkout install | temp copy: `npm ci`, `npm run verify:web`, `cargo test --workspace --locked` | Pass |
| Dependency audit | `npm audit --audit-level=high` | 0 vulnerabilities |

## Phase 1 acceptance checklist

- [x] Tab bar at the top.
- [x] Menu bar below the tabs.
- [x] Formatting toolbar below the menu.
- [x] Editor workspace in the central remaining area.
- [x] Status bar at the bottom.
- [x] No sidebar introduced.
- [x] Layout behaves at 640×480 and desktop widths; page does not overflow horizontally.
- [x] Centralised design tokens implemented.
- [x] Light theme implemented.
- [x] Dark theme implemented.
- [x] Follow-system theme implemented and reacts to OS changes.
- [x] Accent colour system implemented (presets + custom).
- [x] Consistent typography and spacing.
- [x] Rounded visual language applied consistently.
- [x] One icon system (Lucide) with consistent sizing.
- [x] Tab bar visual component implemented.
- [x] Menu bar implemented.
- [x] Dropdown menus implemented with disabled planned actions.
- [x] Formatting toolbar implemented.
- [x] Editor placeholder implemented.
- [x] Status bar implemented.
- [x] Reusable components documented in architecture/design guidelines.
- [x] Keyboard focus visible.
- [x] Controls have accessible labels.
- [x] Menus have appropriate semantics and keyboard navigation.
- [x] Disabled states are clear.
- [x] Contrast reviewed and muted text adjusted for AA.
- [x] Keyboard interaction tested for tabs, menus, and the appearance popover.
- [x] CI workflow implemented (local equivalent verified; no GitHub remote yet).
- [x] Dependency policy documented.
- [x] Logging policy documented.
- [x] Fresh-checkout setup verified in a temporary copy.
- [x] Tauri capability baseline reviewed; no new permissions added.
- [x] TypeScript checks pass.
- [x] ESLint passes.
- [x] Prettier checks pass.
- [x] Frontend tests pass.
- [x] Rust formatting passes.
- [x] Clippy passes.
- [x] Cargo tests pass.
- [x] Production build passes.
- [x] Existing Phase 0 tests remain passing (model, store, prototype route).
- [x] Design guidelines updated.
- [x] Architecture updated.
- [x] Decisions updated.
- [x] Development plan updated.
- [x] Implementation status updated.
- [x] Changelog updated.
- [x] README updated with verified screenshots and commands.

## Required user action

- Review the Phase 1 working tree and create the Phase 1 commit. Nothing has been committed or pushed by this work.
- Approve Phase 2 before starting the editor implementation.
- Decide whether the Debian/package validation should remain in Phase 6/7.

## Update rules

Change phase status only with evidence against the relevant [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) gate. Record blockers and exceptions with owner and next action. Update dates using the project timezone once established. Release status must agree with [CHANGELOG.md](CHANGELOG.md) and [README.md](README.md).
