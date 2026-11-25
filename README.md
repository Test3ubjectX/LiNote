# LiNote

LiNote is a lightweight, local-first Linux desktop notepad inspired primarily by Windows Notepad. It is designed around a simple tabbed workflow, automatic local persistence, and optional rich-text formatting without growing into a full word processor.

> **Project status: Phase 3 complete — persistent notes, tab management, and session recovery.** Internal notes, tab order, active tab, editing mode, cursor/selection/scroll, appearance settings, and short-lived closed tabs are stored in local SQLite. Rich/plain editing, formatting, links, undo/redo, statistics, and zoom remain available. External file open/save is still Phase 4 work, and no release exists. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## Product scope

- One application window with a top tab strip and no sidebar. One tab is one note; new tabs are empty and start in rich-text mode.
- Temporary notes persist locally and all open tabs return after restart. Closing a temporary note deletes it after a short Undo window; closing a saved note tab leaves its file on disk.
- Switch between rich-text and plain-text editing without destructively converting the internal note. With no plain-mode edits, switching back restores original formatting. Plain-text and Markdown files cannot encode every rich-text feature; see [DECISIONS.md](DECISIONS.md) for import/export semantics and the limits of reconciling arbitrary edits.
- Save/open `.txt`, `.md`, and native `.linote` files. `.linote` is intended as the lossless format for supported rich structures.
- Compact formatting toolbar, status bar, light/dark/system themes, custom accent, and adjustable editor font/size.
- Fedora and Debian first, with AppImage, RPM, and DEB packages. GitHub Releases and a verified installation script are planned. Update checks notify only; they never automatically install updates.

## Technology stack

The stack has been validated through Phases 0–3 on Fedora Linux 44 (x86_64):

| Component | Technology | Validated version |
|---|---|---|
| Desktop framework | Tauri 2 | CLI 2.12.6, `tauri` crate 2.12.7 |
| Backend | Rust | 1.100.0 |
| Frontend | React | 19.3.1 |
| Language | TypeScript (strict) | 6.0.3 |
| Frontend tooling | Vite | 8.3.8 |
| Editor / document model | ProseMirror | view 1.44.0, model 1.25.13, state 1.4.4, commands 1.7.2, keymap 1.2.3, schema-list 1.6.1 |
| Local database | SQLite via `rusqlite` (`bundled`) | 0.43.0 / SQLite 3.51.2 |
| Single instance | `tauri-plugin-single-instance` | 2.5.5 |
| Icons | Lucide React | 1.80.0 |
| Unit tests | Vitest + Testing Library | 5.1.1 |
| Browser smoke tests | Playwright | 1.65.1 |
| Backend tests | Cargo test | Rust 1.100.0 |

The production editor uses raw ProseMirror rather than Tiptap so the validated custom schema and reconciliation engine remain the single canonical model (D-025). Decisions and consequences are recorded in [DECISIONS.md](DECISIONS.md).

## What works in this build

- Rich-text editing with paragraphs, headings 1–3, flat bullet/ordered lists, bold, italic, underline, strikethrough, links, text colour, highlight, font family, font size, and alignment.
- A real plain-text mode. Switching back reconciles edits into the canonical document and preserves formatting/alignment where the mapping is unambiguous; no-edit switches are exact no-ops.
- Selection-aware toolbar, Ctrl+B/I/U/Z/Y/A/K, Ctrl+Shift+7/8 lists, undo/redo, validated link dialog, and zoom (50–200%).
- Accurate block line/column (Unicode code points), word and character counts, mode, UTF-8, and save status.
- SQLite-backed notes: new empty notes, automatic 500 ms debounced saves, canonical rich content, rename, independent tabs, drag reorder (plus Ctrl+Shift+PageUp/Down), close/middle-click/context close, and last-closed-first Undo.
- Workspace restoration after restart: tab order, active tab, rich/plain mode, cursor/selection, and scroll. A 5-second close-retention window keeps closed temporary notes recoverable; expired ones are removed.
- Appearance settings persist in SQLite; Phase 1 local-storage values migrate once.
- Single-instance launch focuses the existing window.
- Not yet: external TXT/Markdown/`.linote` open/save/export, printing, or updates. Internal notes are not exposed as files.

## Interface preview

![LiNote with a saved note and close Undo toast](docs/screenshots/linote-workspace-light-preview.png)

*Saved rich-text note, tab, and the non-blocking close/Undo toast, captured from the Chromium preview.*

![LiNote dark theme with the Undo toast](docs/screenshots/linote-workspace-dark-preview.png)

*Dark theme with the violet accent and the SQLite-backed close-retention toast.*

![LiNote workspace at 640×480](docs/screenshots/linote-workspace-narrow-preview.png)

*Narrow 640×480 layout: tabs, menus, mode switch, status, and Undo toast remain usable; the toolbar scrolls horizontally.*

The native Tauri window was also launched and inspected in WebKitGTK: [native empty-state screenshot](docs/screenshots/linote-workspace-native-light.png). Native schema migration, restored workspace state, single-instance behavior, and file modes were verified separately.

## Documentation index

- [AGENTS.md](AGENTS.md) — coding-agent working rules and product constraints.
- [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) — phases, acceptance criteria, and quality gates.
- [ARCHITECTURE.md](ARCHITECTURE.md) — implemented boundaries, data model, and mode-reconciliation behavior.
- [DESIGN_GUIDELINES.md](DESIGN_GUIDELINES.md) — layout, visuals, interaction, and accessibility.
- [SECURITY.md](SECURITY.md) — threat model, required controls, and verification plan.
- [DECISIONS.md](DECISIONS.md) — accepted decisions and provisional choices.
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — current phase and evidence.
- [CHANGELOG.md](CHANGELOG.md) — release history (currently empty/unreleased).
- [DEPENDENCY_POLICY.md](DEPENDENCY_POLICY.md) — package manager, lockfile, update, and audit rules.
- [LOGGING.md](LOGGING.md) — privacy-preserving frontend and backend logging rules.

## Developer setup

### Prerequisites

- Node.js 22 or newer (validated with 24.22.3) and npm (validated with 11.19.1).
- Rust 1.77.2 or newer (validated with 1.100.0) with `rustfmt` and `clippy`. The repository pins `1.100.0` in `rust-toolchain.toml`; remove or update that file if your environment needs a different toolchain.
- Linux development libraries for Tauri 2. Fedora 44:

  ```bash
  sudo dnf install gtk3-devel webkit2gtk4.1-devel libsoup3-devel \
    javascriptcoregtk4.1-devel openssl-devel librsvg2-devel \
    libappindicator-gtk3-devel sqlite-devel
  ```

  Debian/Ubuntu package names used by Tauri 2 (not yet exercised by this project; verify on your release):

  ```bash
  sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev \
    libjavascriptcoregtk-4.1-dev libssl-dev librsvg2-dev \
    libayatana-appindicator3-dev libsqlite3-dev build-essential pkg-config curl file
  ```

  Tauri 2 needs the WebKitGTK **4.1** development package. Distributions that only ship 4.0 cannot build current Tauri 2 without changes.

### Install and run

```bash
npm install
npm run tauri:dev        # desktop window with Vite hot reload
```

The browser-only frontend preview (`npm run dev`) shows the shell, but Rust commands and the SQLite check are unavailable there; the UI says so explicitly. The Phase 0 validation harness remains available at `http://localhost:1420/#/prototype` (or `/#/prototype` from the Tauri dev server).

### Build and test

```bash
npm run typecheck        # strict TypeScript
npm run lint             # ESLint
npm run format:check     # Prettier
npm run test:run         # Vitest (shell, themes, tabs, menus, model, IPC wrapper)
npm run build            # production frontend bundle
npm run test:e2e         # Playwright smoke tests against the Vite preview
npm run verify:web       # typecheck + lint + format + unit tests + build

cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
npm run verify:rust      # all three Rust gates

npm run tauri:build -- --no-bundle   # production desktop binary (no packages yet)
```

`npm run verify` runs the web and Rust gates together. A GitHub Actions workflow (`.github/workflows/ci.yml`) runs the same web and Rust gates; it requires the GitHub remote to be configured before it can run. Playwright does not launch the native Tauri window (D-017); see [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the test-boundary rationale.

### Local data

The desktop app creates its database at the Tauri application data directory, normally:

```text
~/.local/share/dev.linote.app/linote.db
```

The directory is created with mode `0700`; the database and WAL/SHM files use `0600` on Unix. Schema v2 stores internal notes, ordered workspace tabs, active tab, cursor/selection/scroll, 5-second close-retention records, and settings (including the migrated appearance preference). Notes are unencrypted by product decision; protection relies on the OS account and filesystem permissions. External TXT/Markdown/`.linote` files remain Phase 4 work.

The browser preview uses a localStorage repository so tab/autosave/restore flows can be tested without Tauri. It is a development fallback only; the native application always uses SQLite.

## Project layout

```text
src/app/                Application entry wrapper and integration tests
src/ui/components/      Shell regions and reusable controls
src/ui/menus/           Menu definitions and enabled/disabled policy
src/ui/styles/          Design tokens, base reset, shell and control styles
src/ui/theme/           Appearance service, provider, selector
src/ui/workspace/       Persistent controller, autosave/flush, retention, session hook
src/lib/persistence/    Repository contract, Tauri client, preview fallback, DTOs
src/dev/                Phase 0 validation harness at #/prototype
src/editor/model/       ProseMirror schema, links, text styles, projection/reconciliation, .linote codec
src/editor/view/        ProseMirror React mount, plain editor, link dialog
src/editor/commands.ts  Formatting, list, alignment, and link commands
src/editor/editorState.ts  History, keymaps, and placeholder plugin
src/editor/statistics.ts   Line/column, word, and character calculations
src/lib/backend.ts      Typed wrapper around the Tauri command surface
src-tauri/              Tauri lifecycle, single instance, typed commands, capabilities
crates/linote-store/    SQLite migrations, notes/workspace/settings/retention repositories
tests/e2e/              Playwright browser tests for the shell and prototype
docs/screenshots/       Verified interface screenshots
```

## Editor shortcuts

| Shortcut | Action |
|---|---|
| Ctrl+B / Ctrl+I / Ctrl+U | Bold / italic / underline |
| Ctrl+Shift+X | Strikethrough |
| Ctrl+Z / Ctrl+Y or Ctrl+Shift+Z | Undo / redo (rich mode) |
| Ctrl+A | Select all |
| Ctrl+K | Insert/edit link |
| Ctrl+Shift+7 / Ctrl+Shift+8 | Numbered / bulleted list |
| Ctrl+= / Ctrl+- / Ctrl+0 | Zoom in / out / reset |
| Ctrl+N | New empty tab |
| Ctrl+W | Close the active tab (with 5 s Undo) |
| Ctrl+Shift+PageUp / PageDown | Move the active tab left / right |
| Enter | New paragraph; next list item inside a list |
| Escape | Close menus, appearance settings, link dialog, or rename |

Shift+Enter is not supported because the Phase 2 schema has no hard-break node; use Enter to create a new block. In plain mode, Ctrl+Z is the textarea's native undo. Menus, tabs, toolbar controls, and the appearance dialog are fully keyboard accessible.

## Editing and persistence limitations

Switching modes never replaces the canonical document with a text file. Plain mode is a projection, and edits are reconciled with a deterministic policy: unchanged lines are copied, changed regions are anchored by tokens, and formatting/alignment is inherited from the nearest retained content. Formatting on completely rewritten or newly inserted content can be lost — that is a documented limitation, not a hidden conversion. Undo after an explicit reconciliation reverts the rich document but does not restore the plain editing session; if a debounced autosave already committed the draft, that edit is not in the rich undo stack. Details, test cases, and performance measurements are in [ARCHITECTURE.md](ARCHITECTURE.md) and [DECISIONS.md](DECISIONS.md).

Autosave has a 500 ms debounce. A hard process kill can lose edits made since the last committed save; closing through the window flushes first. Revision conflicts are surfaced as save errors and never overwrite newer data. A malformed stored document is removed from the visible tab list with a warning while its row is retained for future recovery tooling. Tabs closed for longer than 5 seconds are permanently deleted.

## Installation and releases

No installable package or release exists yet. Do not run installation commands copied from placeholder documentation. Once releases exist, this section must list tested developer setup, supported distro versions, verified package links, checksums/signatures, and the exact installation command. Never use an unchecked `curl | sh` pattern. Repository placeholders: `https://github.com/<OWNER>/<REPOSITORY>`.

## Release checklist

- [ ] Phase gates and acceptance criteria complete; status and changelog agree.
- [ ] Fedora and Debian support matrix and clean install/upgrade/uninstall checks recorded.
- [ ] AppImage, RPM, and DEB artifacts built and smoke-tested.
- [ ] Checksums and available signatures/provenance published and verified.
- [ ] Security/dependency review complete; no unresolved critical/high findings.
- [ ] Data migration, backup/recovery, and file-format compatibility reviewed.
- [ ] Update check verified to notify only; no automatic download or installation.
- [ ] Installation instructions and script use confirmed repository/release origin and verified artifacts.
- [ ] Keyboard/accessibility, light/dark/system themes, and core note lifecycle reviewed.
- [ ] Release notes and version/date added to [CHANGELOG.md](CHANGELOG.md).

## License and contribution

License, contribution process, code of conduct, and security contact have not been selected. Add them before public contribution or release; do not imply a license applies until a license is chosen.
