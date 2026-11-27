# Changelog

## 0.1.2 — 2026-11-27

### Open from the file manager

- **Launcher paths:** `linote note.txt`, and a file manager's "Open with LiNote", now open the note in a tab. A second launch hands its path to the running window instead of starting another instance, and a path that cannot be read is reported by name without dropping the files that can.
- **File associations:** the RPM and DEB declare `.txt` (`text/plain`) and `.md` (`text/markdown`) as editor associations, with `Exec=linote %f` so the chosen file is passed. No default handler is claimed, so the user still chooses what opens their notes. The AppImage reuses the DEB entry, so it carries the field code as well.
- **Extensionless text:** a text file with no extension (`Idiums`, `Makefile`) opens as plain text and saves back to the same name. File managers offer LiNote through `text/plain`, which includes such files, so the launcher now accepts them instead of opening an empty window.

### Default app and toolbar polish

- **Default app control:** Settings now shows whether plain text and Markdown open in LiNote, and offers **Make LiNote the default** when they do not. The change is made through `xdg-mime` with fixed arguments, and both associations are read back afterwards, so a partial result is reported honestly instead of assumed. Installing LiNote still claims no default; the choice is the user's. Both packages depend on `xdg-utils`, and the group explains when the desktop entry is missing (an AppImage that was never integrated).
- **No repeated-file notice:** opening a file from a launcher or the Open dialog when a tab already holds it now brings that tab forward without a notice; the document being there is the feedback. Save As still refuses to overwrite a file open in another tab.
- **Aligned text-style control:** the font, size and paragraph capsule is now exactly as tall as the icon buttons beside it, with tighter widths and a consistent chevron inset, so it no longer overshoots the formatting toolbar.

### Release integrity

- **Build provenance:** every published DEB, RPM, AppImage and `install.sh` now carries a GitHub build-provenance attestation, binding the file to this repository's release workflow and commit. `gh attestation verify <file> --repo Test3ubjectX/LiNote` checks it; `SHA256SUMS` remains for offline checks. No signing key or secret is stored, and the application makes no network request for this.

### Repository tidy-up

- **Documentation layout:** the reference documents (architecture, decisions, design guidelines, dependency policy, Linux compatibility, logging, performance, release, security audit and native verification) now live in `docs/`, leaving the root for the README, changelog, licence, security policy and third-party notices. Relative links were updated.
- **Dead code removed:** the unused Phase 1 `usePlaceholderTabs` hook is gone, along with an unreferenced native screenshot. The unused direct `prosemirror-transform` dependency was dropped; it remains an indirect dependency of ProseMirror.

## 0.1.1 — 2026-11-26

### A single themed frame at startup

- **No startup flash:** the main window is now created hidden and revealed once the shell has been committed, instead of mapping a transparent window while the page was still unstyled. The persisted appearance is written to the document before React renders, so a dark desktop no longer shows the light page background, the transparent surface and the dark shell as separate frames. A three-second Rust watchdog reveals the window if the frontend fails, so the application cannot stay invisible.
- **Update and uninstall instructions:** the README now shows working commands to upgrade and remove the Fedora, Debian/Ubuntu and AppImage installs, and notes that removing the package leaves the notes database untouched.

## 0.1.0 — 2026-11-26

### Quieter highlighting, switches and a new app icon

- **Storefront README:** replaced the long product/architecture/developer README with the short description, single-line install commands for Fedora, Debian/Ubuntu, AppImage and the checksum-verifying installer, three screenshots and the licence line. A release test fails when the install links drift from `package.json` or a screenshot is missing.
- **Fresh screenshots:** `npm run screenshots` drives the real frontend in the Chromium preview and regenerates `docs/screenshots/*-preview.png` at 2x, including the new settings, row-number and icon work.

- **Third-party notices:** `THIRD_PARTY_NOTICES.md` is generated from `Cargo.lock` and `package-lock.json` (`npm run notices`) and installed with every package. It lists all resolved Rust crates and bundled npm packages with their licences and embeds the licence texts those packages ship; a release test fails if a locked dependency is missing. The DEB `copyright` file now names the public source repository and the notices file.
- **Installer asset:** `install.sh` is published with each release and covered by `SHA256SUMS`, so installing needs no source checkout. README and RELEASE.md show the download-verify-run sequence with the real repository URL.
- **Security contact:** SECURITY.md now points at GitHub private vulnerability reporting for this repository instead of a placeholder.

- **New app icon:** the packaged icon and the tab-strip mark are now original artwork — two stacked sheets with a ribbon marker — instead of the Lucide `notepad-text` glyph. The PNG set was regenerated from `src-tauri/icons/linote.svg`, the ISC attribution no longer applies to the shipped icon, and the drift test compares the new shapes and paper gradient.
- **Wayland taskbar:** the development desktop entry now names a fresh `linote-stack` icon set, because KDE caches icon pixmaps by name; a checkout shows the stacked-sheet artwork instead of the old bevel icon.
- **Neutral search:** find and replace matches are a grey text wash; the active match is stronger and carries a hairline underline. The field's focus border and the selection it makes when the bar opens are neutral, so opening Find no longer flashes the accent colour.
- **Neutral links:** the link dialog's focus and auto-selected URL are neutral, and inserted links use the normal text colour with an underline instead of accent-coloured text.
- **Real setting switches:** Row numbers, spelling and automatic update checks are monochrome on/off switches with native `role="switch"` behaviour. The automatic-check switch moved from the Update dialog into Settings, which now keeps only the update result and a manual check.
- **Status-bar settings:** Cursor position and Word and character count can be hidden independently in a new Status bar group. Both default on, and mode, zoom and save state always remain visible.
- **Toolbar refinements:** font family, size and paragraph style now share one soft capsule; a Clear formatting button removes character marks while keeping blocks, alignment and lists; and shortcut hints moved into the tooltips of the controls that have them (Ctrl+K inserts a link).
- **Neutral checkboxes:** checked boxes and switches no longer fill with the accent colour.

### Settings panel, row numbers and window refinements

- **Settings panel:** the text-labelled Appearance popover is now an icon-only cogwheel at the right of the menu bar. It opens one Settings panel with Theme, Accent colour, Writing and Spelling sections. Spell checking and Appearance no longer appear in the Edit/View menus; document menus stay about the document.
- **Default text mode:** a persisted setting chooses whether new empty tabs start in plain (the existing default) or rich mode. Existing notes and opened TXT/Markdown files keep their own mode.
- **Row numbers:** an opt-in setting shows a slim margin at the edge of the note. Plain mode numbers newline-separated lines at their first visual row, so a wrapped line keeps one number; rich mode numbers each paragraph, heading or list item. Numbers are vertically centred, never crowd the text, and are not printed or exported. Rich paragraphs now use the same leading as plain lines, so switching modes no longer increases row spacing. The rich gutter is measured before paint, so switching between plain and rich no longer blanks the numbers for a frame.
- **Zoom and tab shortcuts:** Ctrl+wheel zooms the active note in 10% steps, Ctrl+Tab / Ctrl+Shift+Tab / Ctrl+PageUp / Ctrl+PageDown switch tabs, and Ctrl+, opens Settings.
- **Rounded window:** the native window is transparent and the shell is clipped to a 14px radius, so the desktop shows through the corner notches instead of the black wedges that made the earlier square silhouette necessary.
- **Plain-mode caret:** the textarea's caret spanned the whole 1.7 line box and looked much taller than the rich editor's. Plain mode now hides the native caret and draws one at the measured position with the rich height, so both modes feel the same.
- **Toggles and checkboxes:** the default-mode toggle was rebuilt as a proper two-segment control with equal 76px halves, so the selected half is a full pill instead of a tight circle around its label. Segmentation labels share one baseline; keyboard focus draws an inset ring around the whole capsule (never one overflowing segment); mouse choices leave no ring and keep Tab inside the panel. Checkboxes use a drawn box with an SVG tick centred in every theme.
- **One spelling place:** the separate spell-checking dialog is gone; enabling and the language now live in the Settings panel.
- **Fixed:** a toolbar select could keep its accent focus ring after its native popup closed; selects now release focus on change and on any outside click.

### GPL-3.0-or-later licensing

- **Licence chosen:** LiNote is now free software under the GNU General Public License, version 3 or later. The verbatim text is in `LICENSE`; the SPDX identifier is declared in `package.json`, `Cargo.toml` and the Tauri bundle config, and a release test pins the licence file's SHA-256 so it cannot drift.
- **Licence ships with the app:** every package now carries the full licence text, the RPM `License` tag reads `GPL-3.0-or-later`, the About dialog names the licence, and `bundle.copyright` records the copyright line derived from the repository identity.
- **Source availability:** the tag a package was built from is its corresponding source. `RELEASE.md` now requires publishing from the public tagged tree and never from a private one, and GitHub's source archives for the tag satisfy the offer.

### Writing-surface and appearance refinements

- **Save confirmation clears itself:** the “Saved …” notice (and other one-off notices such as import caveats) disappears after 5 seconds instead of staying until dismissed. The Dismiss button still closes it immediately, and error banners are unaffected.
- **Save As follows the writing mode:** a note written in plain-text mode now proposes the same title with a `.txt` extension, and a rich note proposes `.md`. An existing file association still wins, so re-saving a `.txt` or `.md` file keeps its format.
- **System theme by default:** new installations follow the desktop's light/dark preference instead of starting on light. An explicit light or dark choice is still stored and respected; existing profiles keep the theme they already have.
- **Plain mode scrolls instead of clipping:** the plain-text area now grows with the document and the editor region scrolls the whole note, so lines no longer disappear below a fixed-height textarea. The editor has a permanent, visible scrollbar (WebKit/GTK styled), and the bottom inset matches the left and right insets, so the last line ends level with the status bar.

### Linux distribution and release engineering

- **Packages:** `npm run tauri:build` now produces an RPM, a DEB and an AppImage. They install `/usr/bin/linote`, `LiNote.desktop` and the hicolor icons; the package name is `li-note` and release files are product-cased (`LiNote-0.1.0-1.x86_64.rpm`, `LiNote_0.1.0_amd64.deb`). No file association is registered, because the application does not yet open a file handed to it by a file manager.
- **Versioning:** `package.json` said `0.0.0` while Tauri and Cargo said `0.1.0`. All three now agree on `0.1.0`, and `npm run version:check` fails the build when they drift. `npm run version:set -- <version>` bumps all three.
- **Integrity:** releases publish a `SHA256SUMS` manifest. Signing is not configured; checksums detect corruption but do not prove the publisher, and the documentation says so.
- **Installer:** `scripts/release/install.sh` detects Fedora/Debian and x86_64, refuses anything else, downloads over HTTPS only, verifies the checksum, and prints the package-manager command. It installs only with `--install` after a confirmation and never pipes a remote script into a shell.
- **Release automation:** `.github/workflows/release.yml` builds only from a `v*.*.*` tag, requires the tag to match the application version, runs the web and Rust gates first, pins actions by commit SHA, keeps `contents: read` except in the publish job, and generates `SHA256SUMS` and `update.json`. The publish job has no checkout and gives `gh` the repository explicitly; a manual run checks out the tag it names so the binaries match that tag's source. Both workflows use the Node.js 24 action runtime (checkout v7, setup-node v7, upload-artifact v7, download-artifact v8), so the Node.js 20 deprecation warning is gone.
- **Update check (new):** Help → Check for updates… fetches a small `update.json` manifest over HTTPS, compares versions with semver (prereleases included), and reports the installed and available versions with a link to the release page. It is notify-only — nothing is downloaded or installed — sends no note text, filenames or identifiers, runs at most once a day, can be switched off, and reports “not configured” in a build without a release address. The manifest URL is supplied at build time by the release workflow; no repository URL is hardcoded.
- **Help menu:** About LiNote and Check for updates… are enabled (D-055). About shows the installed version, the data folder and the database schema. Keyboard shortcuts and Documentation remain visible placeholders.
- **Docs:** new `RELEASE.md` (version policy, metadata, packages, integrity, workflow, manifest schema, installer, verification status). RELEASE.md records install, verify, upgrade and removal steps plus a verification table that distinguishes verified, build-tested and unverified platforms. Debian is marked build-tested, not runtime-verified.
- **Metadata:** identifier stays `dev.linote.app`; category Utility; publisher is the repository's own Git identity; licence `GPL-3.0-or-later` with the full text bundled (D-057).

### Interface refinements before the release

- **Visual refresh (D-051):** the interface is rounder and quieter. Tabs are pill chips tinted with the accent when active, icon targets and the mode switch are circular or capsule-shaped, and the whole radius scale moved up (8/10/14 px). Menus, dialogs, the find bar and the colour palette share the larger panel radius.
- The menu bar, toolbar and status bar lost their fills and divider lines: one hairline under the tab strip now separates chrome from the note, and spacing does the rest. Toolbar groups are separated by 18 px instead of drawn rules, the toolbar is 42 px tall, and the status line ends in a small save pill.
- **Fixed:** the Help menu opened anchored to the right edge of its trigger, pushing the panel off the left side of the window at narrow widths. Every menu now opens under its trigger's left edge and stays inside the viewport, with a regression test for the geometry.
- The Appearance popover lays the accent chips out on one row (including the custom picker), uses a segmented theme capsule, and no longer wraps the last two swatches onto a second line.
- The find bar is a floating rounded card instead of another full-width band; its search field and the colour swatches are pills/circles like the rest of the chrome.

- New tabs and opened or imported TXT files now open in **plain-text mode**; Markdown still opens rich because the file carries structure. Existing notes keep their stored mode.
- The toolbar's font family, size and paragraph-style selects now share one normalised height and padding with a drawn chevron, so they align instead of shifting with native widget metrics.
- Text colour and highlight now open a palette of presets with a crossed-out **no colour** swatch and a custom colour field. Clearing is a choice in the same list, replacing the separate × beside the swatch whose meaning was unclear.
- Chrome dividers (tab strip, menu bar, toolbar, find bar, status bar, mode-switch edge) use a new hairline token, so the regions read as separated without drawn boxes.
- The note now fills the editor region: the 840 px centred column and its large side padding are gone, leaving a 12/16 px inset against the window edge.
- The OS title bar is removed. The tab strip now carries minimise, maximise/restore and close, drags the window from its empty area, and toggles maximise on double click; thin edge strips keep the window resizable. The tab strip and menu bar carry the drag region.
- **Muted orange is the default accent** (`#b85c2b` light, `#efa97e` dark). Existing saved choices are untouched; the Appearance panel gains an Orange swatch alongside Blue, Violet, Teal, Amber and Rose.
- The app icon is now the bare Lucide **notepad-text** glyph in the muted orange on transparency — no coloured tile. It replaces the filled page tile in `src-tauri/icons` (source vector and licence recorded in `src-tauri/icons/README.md`). The taskbar mapping still comes from a user-level `dev.linote.app.desktop` entry for the development checkout (see NATIVE_VERIFICATION).
- The icon is now **bevelled into a solid 3D object**: a dark lower-right extrusion, a light top-left rim and a shaded face sit in three stacked SVG layers, with one soft drop shadow. Depth comes from the shapes rather than the filter, so the glyph still reads where SVG filters are unavailable. The treatment is tuned for 16 px and 32 px, where it must stay crisp.
- The same glyph now marks the window before the first tab, where the removed title bar used to show the icon. `AppMark` draws it inline with the same bevel layers (the CSP keeps `img-src 'none'`), and a test keeps its shapes, offsets and gradient aligned with `src-tauri/icons/notepad-text.svg`.
- The **Tools** and **Format** menus are gone from the menu bar; it now holds File, Edit, View and Help. Format was entirely disabled placeholders, and Tools held spell checking only. Spell checking moved to **Edit → Enable/Disable spell checking** and **Edit → Spell check settings…**, so no action was lost.
- The about/what's-new docs and the native verification checklist now point spell-checking steps at Edit instead of Tools.
- The new-tab `+` now follows the last tab inside the strip instead of sitting at the right edge of the window.
- The appearance panel is theme and accent only. Font family and size stay in the formatting toolbar, where they apply to the selection, so each visual property has one control.

### Stabilisation, security audit and Linux compatibility

#### Security

- Replaced the production Content Security Policy with a least-privilege one: same-origin scripts, `ipc:` connections, inline styles only where ProseMirror requires them, and no objects, frames, form submissions or base-uri changes. Vite dev origins moved to `devCsp`; images are denied (`img-src 'none'`).
- Upgraded `zip` from 2.6.1 to 9.8.2, clearing six RustSec advisories (one critical) in the backup archive dependency. LiNote never called the affected `extract()` helpers.
- Added a 32 MiB cap on Hunspell dictionary files before loading.
- Read-only backup and PDF targets are now rejected before writing.

#### Fixed

- A workspace that failed to load showed "No notes open" with no explanation. Load failures now render an alert above the empty state.
- Backend errors were discarded: Tauri rejects with strings, but the interface only read `Error.message`, so file, backup, spell and storage failures appeared as generic text. All error paths now use `describeError`, and storage errors are mapped to user-facing messages so raw SQLite detail (column names, SQL types) never reaches the interface.
- Escape did not always close the find bar after Replace All moved focus out of it; it now closes from anywhere while open.
- The declared Rust MSRV (`1.77.2`) was far below what the lockfile requires; it is now `1.90`. The Node engine floor is now `22.19`, matching Vitest's requirement.

#### Added

- Editor font family (sans/system/serif/monospace) and size (12–28 px) settings, persisted with the appearance preferences and included in backups.
- Property-based tests: `proptest` for document envelopes, titles, settings, identifiers and backup/PDF path validation; `fast-check` for document round-trips, projection reconciliation, search/replace invariants, text normalisation and Markdown import stability.
- Opt-in performance harnesses (engine, persistence, backup/restore, cold start) and measured baselines in PERFORMANCE.md.
- Opt-in startup tracing (`LINOTE_STARTUP_TRACE`) that prints elapsed milliseconds only.
- Documentation: SECURITY_AUDIT.md, PERFORMANCE.md, LINUX_COMPATIBILITY.md, NATIVE_VERIFICATION.md.

#### Changed

- `scripts/perf/startup.sh` measures cold start of the release binary.
- Fedora 44 and Debian 13 (trixie) build/test results are recorded; Debian requires Rust ≥1.90 via rustup and Node ≥22.19 for the test runner.

#### Known limitations

- PDF links are underlined text, not clickable annotations; no page numbers are added by the WebKit print path.
- Per-tab zoom still resets to 100% after restart.
- Backups remain unencrypted and exclude external files; restore replaces rather than merges.
- Native menu/dialog workflows (Open/Save/Print/PDF/Backup) could not be automated in this environment; the manual procedure is in NATIVE_VERIFICATION.md.

### Productivity features

#### Added

- Find/replace bar with literal Unicode search, case-sensitive and whole-word modes, all-match highlighting, match navigation, Replace, and Replace All in rich and plain modes.
- Offline spell checking through installed Hunspell dictionaries, with suggestions, Ignore, personal dictionary, enable/disable, language selection, and decoration-only underlines.
- Document-only printing through the native WebView print dialog and PDF export through WebKitGTK, with a light A4 print layout.
- Manual `.linote-backup` ZIP backup and confirmed staged restore, including manifest/version/checksum validation, SQLite integrity checks, rollback safety copy, and interrupted-restore recovery.
- Spell preferences persisted in `settings`; File/Edit/Tools menu actions and Ctrl+F, Ctrl+H, Ctrl+P, F3/Shift+F3 shortcuts.
- Tests for search/replacement, spell checking, print HTML, backup/restore validation and rollback, and UI flows.

#### Changed

- The main frontend bundle grew with the new productivity UI; Markdown remains lazy-loaded.
- Backups are intentionally unencrypted and exclude external TXT/Markdown files (associations are included).

#### Fixed

- Spell/search highlights and print rendering never modify the canonical document or undo history.

### Standard file formats and interoperability

#### Added

- TXT and Markdown codecs with BOM, CRLF/LF, Unicode, blank-line, escaping, safe-link, and formatting-loss handling.
- Native Open, Import, Save, and Save As for `.txt` and `.md`, with a File menu and Ctrl+O, Ctrl+S, Ctrl+Shift+S.
- External file associations stored in SQLite schema v3 (path, format, fingerprint, mtime, size, save time, reflected revision).
- Fingerprint-based conflict detection with Reload/Overwrite/Cancel, deleted-file Save As, overwrite confirmation, formatting-loss disclosure, and Save/Discard/Cancel when closing a stale file tab.
- Rust-only file commands with absolute-path/extension/UTF-8/size/symlink/traversal validation and atomic writes.
- File-associated tab titles and external dirty indicators; rename disabled for associated tabs.
- Migration and file-operation test coverage, including data preservation across the schema upgrade and failed-migration rollback.

#### Changed

- External document formats are now exactly TXT and Markdown. `.linote` is removed as a user-facing format and documentation claim; the internal versioned envelope remains SQLite-only.
- The canonical document size limit is 32 MiB to accommodate the 10 MiB external file limit; Markdown parsing is bounded to 100,000 blocks.
- SQLite autosave remains independent of external saves; file writes are explicit and serialised per note.

#### Fixed

- A save to TXT or Markdown cannot strip formatting from the internal canonical document.
- Failed, cancelled, or conflicted file operations never claim success or change the existing association.

All notable user-facing changes will be recorded here. Format follows Keep a Changelog conventions, with versions following Semantic Versioning once release policy is established.

### Earlier development

#### Persistence and tab lifecycle — added

- SQLite schema v2 with notes, ordered workspace tabs, active workspace state, temporary-close retention, and settings; transactional migrations preserve databases from earlier builds.
- Persistent temporary notes with UUID identities, internal canonical documents, revision-checked saves, titles/timestamps, and independent per-tab documents.
- Workspace restoration after restart: tab order, active tab, rich/plain mode, cursor/selection, and scroll, with repair warnings for unreadable notes.
- Real tab lifecycle: new empty notes, rename via double-click/context menu, drag and keyboard reorder, close/middle-click/Ctrl+W/context close, close others/right, and a 5-second last-closed-first Undo toast.
- Debounced autosave (500 ms) with one shared flush path for tab switch, close, mode switch, rename, plain-draft reconciliation, and shutdown; visible Saving/Saved/Unsaved/Save failed status.
- One-time migration of earlier appearance preferences into SQLite; the database takes precedence on later launches.
- Single-instance focus behavior and a best-effort shutdown flush before exit.
- Recovery/cleanup of expired close records, invalid active references, and unparseable workspace documents without deleting retained note rows.

#### Persistence and tab lifecycle — validated

- 158 Vitest tests, 19 Playwright browser flows, 21 Rust store tests, TypeScript/ESLint/Prettier, Rust fmt/Clippy, frontend and Tauri release builds all pass.
- Earlier database migrated to schema v2 with existing data preserved; native file/directory modes verified as 0600/0700.
- Native launch restored an existing persisted workspace; a second launch exited 0 while one process remained (single instance).
- Appearance migration produced a SQLite settings row from the earlier local value.

#### Editor — added

- Production rich-text editor built directly on ProseMirror with paragraphs, headings, flat lists, bold/italic/underline/strikethrough, links, text colour, highlight, font family/size, and text alignment.
- Real plain-text editing mode using the validated line → token → character reconciliation engine; mode switches do not destructively replace the canonical document, and caret position maps both ways.
- Selection-aware formatting toolbar with active/inactive/mixed states and a visible Rich/Plain mode switch.
- Keyboard shortcuts (Ctrl+B/I/U/Z/Y/A/K and Ctrl+Shift+7/8), list editing, undo/redo, validated link dialog with safe-scheme enforcement, and no in-editor link navigation.
- Real status values: block line/column in Unicode code points, Unicode-aware word count, code-point character count, mode, UTF-8, zoom, and editor-dirty state.
- Per-tab in-memory editing sessions with independent documents, selection, mode, zoom, and history; zoom 50–200% affects editor content only.
- Schema v2 with backward-compatible reading of v1 documents and rejection of unknown versions, unsafe links, and invalid attributes.
- 5,000-word performance benchmark and expanded Chromium editing flows.

#### Editor — validated

- TypeScript, ESLint, Prettier, 142 Vitest tests, 14 Playwright tests, Rust formatting, Clippy, Cargo tests, frontend production build, and Tauri release build pass.
- Native Tauri window launched with the production editor; formatted light/dark and narrow layouts visually inspected.
- A dark-theme highlight contrast defect was found during visual review and fixed with computed foreground colour.
- No new Tauri permissions; editor links accept only http/https/mailto and unsafe internal-document links are rejected.

#### Application shell — added

- Complete application shell: top tab bar, File/Edit/View/Format/Help menu bar, compact formatting toolbar, central editor workspace, and bottom status bar with no sidebar.
- Centralised design-token system with light, dark, and follow-system themes, five preset accent colours, a custom accent colour, and persisted appearance preferences.
- Reusable shell components: tabs, menu dropdowns, toolbar controls, colour pickers, icon buttons, separators, appearance selector, editor placeholder, and status bar.
- Accessible keyboard behaviour for tab traversal, menu opening/arrow navigation/Escape, and appearance settings, with visible focus and labelled icon controls.
- Lazy developer route at `#/prototype` preserving the document/SQLite validation harness outside the production shell.
- GitHub Actions CI for frontend and Rust quality gates, plus written dependency and logging policies.
- Verified interface screenshots in `docs/screenshots/`.

#### Application shell — validated

- TypeScript, ESLint, Prettier, 90 Vitest tests, 7 Playwright tests, Rust formatting, Clippy, Cargo tests, frontend and Tauri release builds all pass.
- Clean-checkout `npm ci`, full web verification, and `cargo test --workspace --locked` pass in a temporary copy.
- The native Tauri window was launched and inspected in the light theme; dark and narrow layouts were inspected in the Chromium preview.
- The Tauri capability baseline remains `core:default`; the shell adds no filesystem, shell, network, or process permissions.

#### Foundation — added

- Initial Tauri 2 desktop foundation: React 19 + strict TypeScript + Vite frontend, Rust backend, single application window, and a technical validation harness.
- Typed Tauri command bridge for application information and SQLite validation records; the capability allowlist contains only `core:default`.
- Local SQLite persistence through `rusqlite` with bundled SQLite, versioned migrations, input validation, CRUD operations, and a store test suite covering persistence across reopen.
- Canonical ProseMirror document prototype with paragraphs, headings, flat lists, and bold/italic/underline/link/colour/font-size marks.
- Plain-text projection and deterministic reconciliation that avoids destructive mode conversion, plus versioned internal document serialization and undo/redo helpers.
- Strict quality gates: ESLint, Prettier, Vitest + Testing Library, Playwright browser smoke tests, `cargo fmt`, Clippy, and `cargo test`.
- Developer documentation for Fedora 44 setup, scripts, test boundaries, and known editor-model limitations.
