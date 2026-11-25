# LiNote

LiNote is a lightweight, local-first Linux desktop notepad inspired primarily by Windows Notepad. It is designed around a simple tabbed workflow, automatic local persistence, and optional rich-text formatting without growing into a full word processor.

> **Project status: Phase 6 complete — stabilisation, security audit and Linux compatibility.** Phases 0–5 are implemented and hardened: the security audit, dependency audit, property-based tests, measured performance baselines and Fedora/Debian validation are recorded in [SECURITY_AUDIT.md](SECURITY_AUDIT.md), [PERFORMANCE.md](PERFORMANCE.md), [LINUX_COMPATIBILITY.md](LINUX_COMPATIBILITY.md) and [NATIVE_VERIFICATION.md](NATIVE_VERIFICATION.md). Internal notes, workspace state, settings, and external file associations remain in local SQLite. No release exists yet. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## Product scope

- One application window with a top tab strip and no sidebar, and no OS title bar: the tab strip holds the app mark and the window controls, so the note uses the full height. One tab is one note; new tabs are empty and start in plain-text mode.
- Temporary notes persist locally and all open tabs return after restart. Closing a temporary note deletes it after a short Undo window; closing a saved note tab leaves its file on disk.
- Switch between rich-text and plain-text editing without destructively converting the internal note. With no plain-mode edits, switching back restores original formatting. Plain-text and Markdown files cannot encode every rich-text feature; see [DECISIONS.md](DECISIONS.md) for import/export semantics and the limits of reconciling arbitrary edits.
- Open, import, save, and export `.txt` and `.md` files. LiNote deliberately has **no proprietary document format**: the rich canonical document lives only in SQLite, and external files are standard text formats.
- Find and replace in rich and plain modes, with case-sensitive and whole-word options.
- Offline spell checking through installed Hunspell dictionaries, with suggestions, ignore, and a personal dictionary.
- Document-only printing and PDF export using the WebView print layout.
- Manual local backup and staged restore of the complete internal workspace.
- Compact formatting toolbar (font family, size, paragraph style, inline marks, colour and highlight with one-click clearing), status bar, and light/dark/system themes with a muted orange accent by default (changeable).
- Fedora and Debian first, with AppImage, RPM, and DEB packages. GitHub Releases and a verified installation script are planned. Update checks notify only; they never automatically install updates.

## Technology stack

The stack has been validated through Phases 0–4 on Fedora Linux 44 (x86_64):

| Component | Technology | Validated version |
|---|---|---|
| Desktop framework | Tauri 2 | CLI 2.12.6, `tauri` crate 2.12.7 |
| Backend | Rust | 1.100.0 |
| Frontend | React | 19.3.1 |
| Language | TypeScript (strict) | 6.0.3 |
| Frontend tooling | Vite | 8.3.8 |
| Editor / document model | ProseMirror | view 1.44.0, model 1.25.13, state 1.4.4, commands 1.7.2, keymap 1.2.3, schema-list 1.6.1 |
| Local database | SQLite via `rusqlite` (`bundled`) | 0.43.0 / SQLite 3.51.2 |
| File dialogs | `tauri-plugin-dialog` (Rust API only) | 2.8.4 |
| Markdown import | `markdown-it` (CommonMark + GFM strikethrough) | 14.3.3 |
| Spell checking | `spellbook` + system Hunspell dictionaries | 0.4.2 |
| Backup container | `zip` + `sha2` | 9.8.2 / 0.10.9 |
| Printing/PDF | WebKitGTK print operation through `gtk`/`webkit2gtk` | WebKitGTK 2.54.2 |
| Single instance | `tauri-plugin-single-instance` | 2.5.5 |
| Icons | Lucide React | 1.80.0 |
| Unit tests | Vitest + Testing Library | 5.1.1 |
| Property tests | `fast-check` (TS) and `proptest` (Rust) | 4.11.0 / 1.12.0 |
| Browser smoke tests | Playwright | 1.65.1 |
| Backend tests | Cargo test | Rust 1.100.0 |

The production editor uses raw ProseMirror rather than Tiptap so the validated custom schema and reconciliation engine remain the single canonical model (D-025). Decisions and consequences are recorded in [DECISIONS.md](DECISIONS.md).

## What works in this build

- Rich-text editing with paragraphs, headings 1–3, flat bullet/ordered lists, bold, italic, underline, strikethrough, links, text colour, highlight, font family, font size, and alignment.
- Plain text is the default for new tabs and TXT files. Switching to rich reconciles edits into the canonical document and preserves formatting/alignment where the mapping is unambiguous; no-edit switches are exact no-ops.
- Selection-aware toolbar, Ctrl+B/I/U/Z/Y/A/K, Ctrl+Shift+7/8 lists, undo/redo, validated link dialog, and zoom (50–200%).
- Accurate block line/column (Unicode code points), word and character counts, mode, UTF-8, and save status.
- SQLite-backed notes: new empty notes, automatic 500 ms debounced saves, canonical rich content, rename, independent tabs, drag reorder (plus Ctrl+Shift+PageUp/Down), close/middle-click/context close, and last-closed-first Undo.
- Workspace restoration after restart: tab order, active tab, rich/plain mode, cursor/selection, and scroll. A 5-second close-retention window keeps closed temporary notes recoverable; expired ones are removed.
- Appearance settings persist in SQLite (light/dark/system mode and accent colour); Phase 1 local-storage values migrate once. Ctrl+= / Ctrl+- / Ctrl+0 change zoom for the active tab. Zoom is per session and resets to 100% after a restart.
- Single-instance launch focuses the existing window.
- Native Open, Import, Save, and Save As for `.txt` and `.md`; file associations, conflict detection, and formatting-loss disclosure.
- Find/replace with highlighting and match counts in both editor modes; offline spell checking with local dictionaries; document-only printing and PDF export; portable local backup and confirmed restore.
- Not yet: cloud sync, packaging, or update checks. External saves are explicit; autosave only writes SQLite.

## Find and replace

`Ctrl+F` opens the compact find bar; `Ctrl+H` opens it with the replacement row. Search is within the active note, case-insensitive by default, with optional **Match case** and **Whole words**. The bar reports the current match and total count, highlights all matches (the active one more strongly), and supports Enter/Shift+Enter, F3/Shift+F3, and explicit previous/next buttons.

- Rich mode searches inside each text block; plain mode can match across line breaks.
- Replacement text inherits the marks at the start of the replaced text. Untouched text keeps its formatting.
- Rich replacement is a single undoable ProseMirror transaction. Plain replacement uses the textarea's native editing command, so native undo/redo remains available; Replace All is one undo step in Chromium/WebKit.
- Rich replacements are limited to one line; use plain mode for multi-line replacement.
- Empty searches and searches containing regular-expression characters are handled literally.

## Spell checking

Spell checking is offline and local. LiNote discovers Hunspell dictionaries installed by the distribution, loads one dictionary at a time in the Rust backend, and sends only unique candidate words over IPC. Document text is never logged or transmitted.

- Fedora: `sudo dnf install hunspell-en`
- Debian/Ubuntu: `sudo apt install hunspell-en-us`

Dictionaries are not bundled. If none are installed, the dialog explains what to install and the rest of the application continues to work. Settings: **Edit → Spell check settings…** for enable/disable and language; **Edit** also toggles it quickly.

Misspellings are underlined in both modes. Right-click an underlined word for suggestions, **Ignore**, or **Add to dictionary**. Ignored words last for the session; personal words are stored in SQLite settings (`spell.personal`). Linked text, URLs, emails, numbers, and all-uppercase acronyms are excluded from checking. Spell decorations never change the document or undo history.

## Printing and PDF export

**File → Print…** (`Ctrl+P`) prints only the active document through the native WebKitGTK print dialog. **File → Export to PDF…** writes an A4, print-oriented PDF using the same document layout.

- A print-only DOM is rendered through a portal; the tab bar, menus, toolbar, status bar, selection, search highlights, and spell underlines are excluded.
- Text is dark on white regardless of the screen theme; page breaks avoid splitting headings and list items.
- PDF export flushes pending edits, uses a native `.pdf` save dialog, writes to a temporary file, and renames it only after a non-empty PDF exists. It never changes the TXT/Markdown association or saved state.
- Native print preview is provided only by the platform print dialog; LiNote has no separate in-app preview. Page numbers are not added by the WebKit print path.

## Backup and restore

**File → Backup…** writes a portable `.linote-backup` ZIP after flushing all tabs. **File → Restore from backup…** validates the archive and asks for confirmation before replacing the internal workspace.

A backup contains:

- `manifest.json` — format identifier, format version, creation timestamp (epoch ms), app version, database schema version, SHA-256, and database size.
- `linote.db` — a consistent SQLite snapshot made with SQLite's online backup API.

Because the snapshot is the whole database, it includes every internal note and canonical document, tab order, active tab, editing modes, cursor/selection/scroll, close-retention records, external file associations, and all settings (appearance and spell preferences). It excludes binaries, build output, caches, logs, and credentials. External TXT/Markdown files themselves are not included; associations are restored as recorded.

Restore rejects malformed archives, unexpected/path-traversing entries, symbolic links, wrong checksums, newer backup formats, and newer database schemas. The archive is extracted only into a private staging directory, the database is migrated if older and integrity-checked, and the current database is copied to `linote.db.pre-restore` before replacement. A failed restore rolls back to that safety copy. The application reloads after a successful restore. Backups are portable between Linux distributions, but absolute external-file paths may not exist on another machine; saving those notes then offers Save As.

Backup format version 1 is the only supported format version. Older database schemas are upgraded through the normal migrations; a backup from a newer schema is rejected rather than downgraded.

## External files

LiNote supports exactly two external document formats. There is no `.linote`, HTML, or custom binary document file.

| Format | Purpose | Formatting |
|---|---|---|
| `.txt` | Plain-text document | None; text, whitespace, and line breaks only |
| `.md` | Formatted document | CommonMark subset plus GFM strikethrough |

The internal canonical ProseMirror document stays in SQLite no matter which external format is chosen. Saving a TXT or Markdown file never removes formatting from the internal note; reopening the same tab keeps all rich content.

### TXT behaviour

- Import is UTF-8 (optional BOM), accepts CRLF/CR/LF, preserves every line and blank line, and rejects invalid UTF-8 or UTF-16 instead of guessing.
- Export is the same plain-text projection shown by plain editing mode: one line per block, LF endings, Unicode preserved, and **no inserted Markdown or HTML markers**.
- Rich structure is intentionally lost in the file. Before a lossy export LiNote lists the affected formatting (bold, lists, headings, colours, and so on). The internal note is unchanged.

### Markdown behaviour

The dialect is CommonMark 0.30 as implemented by `markdown-it` 14, with GFM strikethrough. Raw HTML is never parsed or rendered.

Supported on export and import: paragraphs, headings 1–3, bold, italic, strikethrough, flat bullet and numbered lists, and safe `http`/`https`/`mailto` links. Markdown special characters are escaped, including line-start list syntax.

With no standard representation, the following are omitted from the file and disclosed before export: underline, text colour, highlight, font family, font size, non-left alignment, and empty paragraphs that Markdown would collapse. Importing Markdown flattens nested lists and blockquotes (the canonical schema is flat), keeps headings 4–6 as paragraphs, and imports code blocks, tables, images, and HTML only as readable literal text. Unsafe links (`javascript:`, `data:`, `file:`, and similar) reject the file.

### Open vs Import

- **Open** associates the tab with the file. Saving writes back to that path and uses its format.
- **Import** reads the file into a new independent temporary note. No association is created, and the original file is never overwritten.

Opening a file that is already open activates its existing tab. A failed parse never creates a partial tab.

### Save vs autosave

- **SQLite autosave** protects the internal working copy after 500 ms and never writes a user file.
- **Save** flushes the editor, serialises the canonical document, and writes the associated `.txt`/`.md` file. A temporary note without a path uses Save As.
- **Save As** lets the native dialog choose a path and format by extension; the association is recorded in SQLite only after a successful write.
- **Closing a file-associated tab** whose file is stale asks Save, Discard, or Cancel. Temporary notes keep the Phase 3 close/Undo behaviour without that prompt.
- Failed writes do not mark the note as externally saved. Closing or shutting down still flushes SQLite.

### Conflicts

Before overwriting an associated file, LiNote compares its size, modification time, and content fingerprint with the values recorded at the last open/save. If the file changed outside LiNote, the user chooses **Reload** (replace the internal document after confirmation), **Overwrite** (explicitly write the LiNote version), or **Cancel**. A deleted file offers Save As instead of being silently recreated.

### Limits and safety

- Maximum external file size: **10 MiB**; stored canonical documents are capped at **32 MiB**. Tabs, newlines, and Unicode are preserved; NUL and other control characters are rejected rather than silently escaped.
- Maximum path length: 4096 bytes. Only absolute paths from native dialogs are accepted; `..` traversal and symbolic-link targets are rejected. A file command is refused unless that path was selected in a dialog this session or is already associated with a stored note.
- Markdown imports are bounded to 100,000 blocks and a nesting depth of 50.
- Writes are atomic (temporary file + rename) and preserve existing permissions. Read-only files and full disks fail with an actionable message.
- No network access is used for file operations and no Tauri filesystem/shell permission is granted to the frontend.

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
- [SECURITY_AUDIT.md](SECURITY_AUDIT.md) — Phase 6 audit findings, fixes, accepted risks, and dependency advisories.
- [PERFORMANCE.md](PERFORMANCE.md) — measured engine, persistence, backup and startup baselines with method and environment.
- [LINUX_COMPATIBILITY.md](LINUX_COMPATIBILITY.md) — tested/expected distributions, required libraries, Rust/Node requirements, dictionary packages.
- [NATIVE_VERIFICATION.md](NATIVE_VERIFICATION.md) — what was verified on the real desktop build, what was not, and the manual procedure.

## Developer setup

### Prerequisites

- Node.js **22.19 or newer** (validated with 24.22.3) and npm (validated with 11.19.1).
- Rust **1.90 or newer** (dependency MSRV; validated with 1.100.0) with `rustfmt` and `clippy`. The repository pins `1.100.0` in `rust-toolchain.toml`; remove or update that file if your environment needs a different toolchain.
- Linux development libraries for Tauri 2. Fedora 44:

  ```bash
  sudo dnf install gtk3-devel webkit2gtk4.1-devel libsoup3-devel \
    javascriptcoregtk4.1-devel openssl-devel librsvg2-devel \
    libappindicator-gtk3-devel sqlite-devel
  ```

  Debian/Ubuntu package names used by Tauri 2 (validated on Debian 13 “trixie”, WebKitGTK 2.54.3; see [LINUX_COMPATIBILITY.md](LINUX_COMPATIBILITY.md)):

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

Additional Phase 6 checks:

```bash
npm audit --audit-level=high                 # JavaScript dependency advisories
cargo audit                                  # Rust advisories (cargo install cargo-audit)
LINOTE_PERF=1 npx vitest run src/editor/perf.test.ts
cargo test -p linote-store --release --test perf -- --ignored --nocapture
cargo test -p linote --release --lib backup::tests::backup_performance -- --ignored --nocapture
./scripts/perf/startup.sh                    # cold-start measurement on the release binary
```

Property-based tests run as part of the normal suites (`fast-check` in Vitest,
`proptest` in Cargo) and cover document envelopes, codecs, search/replace, settings,
identifiers, and backup/PDF path validation. Results are in [PERFORMANCE.md](PERFORMANCE.md)
and [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

`npm run verify` runs the web and Rust gates together. A GitHub Actions workflow (`.github/workflows/ci.yml`) runs the same web and Rust gates; it requires the GitHub remote to be configured before it can run. Playwright does not launch the native Tauri window (D-017); see [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the test-boundary rationale.

### Local data

The desktop app creates its database at the Tauri application data directory, normally:

```text
~/.local/share/dev.linote.app/linote.db
```

The directory is created with mode `0700`; the database and WAL/SHM files use `0600` on Unix. Schema v3 stores internal notes, ordered workspace tabs, active tab, cursor/selection/scroll, 5-second close-retention records, settings, and optional external `.txt`/`.md` association metadata (path, format, fingerprint, modification time, size, last save time, and the canonical revision the file reflects). Spell preferences (`spell.enabled`, `spell.language`, `spell.personal`) use the existing settings table. Notes are unencrypted by product decision; protection relies on the OS account and filesystem permissions.

Manual backups are written wherever the user chooses with mode `0600`. Restore staging uses private temporary directories in app data, and the pre-restore safety database is kept at `linote.db.pre-restore`. Spell dictionaries are read from system locations (`/usr/share/hunspell`, `/usr/share/myspell/dicts`, and the local equivalents); no dictionary content is bundled or uploaded.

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
src/editor/model/       ProseMirror schema, links, text styles, projection/reconciliation, internal envelope
src/editor/formats/     TXT and Markdown codecs, format detection, formatting-loss detection
src/editor/search.ts    Literal search, match mapping, spell candidates
src/editor/replace.ts   Undoable rich-text replacement transaction
src/editor/view/        ProseMirror React mount, plain editor, link dialog
src/editor/commands.ts  Formatting, list, alignment, and link commands
src/editor/editorState.ts  History, keymaps, and placeholder plugin
src/editor/statistics.ts   Line/column, word, and character calculations
src/lib/backend.ts      Typed wrapper around the Tauri command surface
src/lib/files/          Native-dialog/file service contract and Tauri client
src/lib/spell/          Typed spell-check service and DTOs
src/lib/printing/       Print and PDF service client
src/lib/backup/         Backup/restore service client and manifest DTOs
src/ui/find/            Find/replace controller hook
src/ui/spell/           Spell preferences, debounced checker, decorations integration
src-tauri/              Tauri lifecycle, single instance, file I/O, backups, spell/print commands, capabilities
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
| Ctrl+O | Open a TXT/Markdown file (native dialog) |
| Ctrl+S | Save; Save As for a note without a file |
| Ctrl+Shift+S | Save As (choose path and TXT/Markdown format) |
| Ctrl+F | Find in the active note |
| Ctrl+H | Find and replace |
| Ctrl+P | Print the active note |
| F3 / Shift+F3 | Find next / previous |
| Ctrl+W | Close the active tab (with 5 s Undo) |
| Ctrl+Shift+PageUp / PageDown | Move the active tab left / right |
| Enter | New paragraph; next list item inside a list |
| Escape | Close menus, appearance settings, link dialog, or rename |

Shift+Enter is not supported because the Phase 2 schema has no hard-break node; use Enter to create a new block. In plain mode, Ctrl+Z is the textarea's native undo. Menus, tabs, toolbar controls, and the appearance dialog are fully keyboard accessible.

## Editing and persistence limitations

Switching modes never replaces the canonical document with a text file. Plain mode is a projection, and edits are reconciled with a deterministic policy: unchanged lines are copied, changed regions are anchored by tokens, and formatting/alignment is inherited from the nearest retained content. Formatting on completely rewritten or newly inserted content can be lost — that is a documented limitation, not a hidden conversion. Undo after an explicit reconciliation reverts the rich document but does not restore the plain editing session; if a debounced autosave already committed the draft, that edit is not in the rich undo stack. Details, test cases, and performance measurements are in [ARCHITECTURE.md](ARCHITECTURE.md) and [DECISIONS.md](DECISIONS.md).

Autosave has a 500 ms debounce. A hard process kill can lose edits made since the last committed save; closing through the window flushes first. Revision conflicts are surfaced as save errors and never overwrite newer data. A malformed stored document is removed from the visible tab list with a warning while its row is retained for future recovery tooling. Tabs closed for longer than 5 seconds are permanently deleted.

External saves are explicit. A temporary note with no file association is never silently converted: Save opens Save As. Closing a file-associated tab keeps the file on disk and removes only the internal note after the retention window. Reloading an external version replaces the internal document only after confirmation; the previous content is not kept as a second durable copy, so the confirmation is deliberate.

Spell checking depends on distribution dictionary packages; without one it is disabled with installation guidance rather than degraded silently. Printing uses the platform's WebKitGTK print dialog and may differ in pagination between WebKitGTK versions. PDF export uses WebKit's print-to-file backend; if that backend is unavailable the export fails with an actionable error and leaves the source note untouched. LiNote does not add page numbers, and links in the PDF are underlined text rather than clickable annotations (WebKit emits no link annotations).

Per-tab zoom is intentionally not persisted: a restart returns every tab to 100%. Backups are unencrypted and do not include the external TXT/Markdown files themselves, only their associations. Restore replaces the workspace rather than merging. Final-component symlinks are rejected; parent-directory symlinks are not canonicalised. Non-UTF-8 Linux file names are not supported through the UTF-8 path/IPC boundary. Markdown import flattens structures the canonical model does not represent (tables, images, nested lists beyond one level) into readable text. The complete triage is in [SECURITY_AUDIT.md](SECURITY_AUDIT.md) and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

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
