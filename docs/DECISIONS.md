# Decisions and ADRs

This file records agreed product decisions and implementation choices. Update it when evidence changes a decision. Related requirements are in [README.md](../README.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

## D-001 — Local-first Linux notepad

**Status:** Accepted. **Decision:** LiNote is a lightweight Linux desktop notepad inspired primarily by Windows Notepad. Keep writing central, familiar, and uncluttered; no sidebar or account/cloud dependency. **Reason:** Agreed product direction. **Consequence:** Reject feature growth that makes the app feel like a general knowledge base or word processor without a deliberate ADR.

## D-002 — One window, tabs are notes

**Status:** Accepted. One application window; each tab is one note; `+` creates a blank note. The app restores all tabs from the previous session. A second launch focuses the existing window. Temporary notes persist locally while open. Closing a temporary tab deletes it after a short Undo window; closing a saved tab does not delete its file.

## D-003 — Rich text default with reversible mode switch

**Status:** Accepted; reconciliation policy implemented and tested provisionally (see D-013). New notes originally started in rich-text mode; the default is now plain text (D-047). Users can switch between rich and plain editing without a destructive document/file conversion. The canonical internal rich document is retained on mode switch; switching back without edits restores it exactly. Plain mode is a deterministic text projection. After edits in plain mode, arbitrary formatting recovery is impossible in ambiguous cases; the implementation preserves all mappable formatting, documents the default behavior for unmappable content, and never claims universal preservation.

## D-004 — External format semantics

**Status:** Superseded by D-039. TXT stores plain text and cannot encode formatting. Markdown stores its defined syntax subset and may not represent every rich structure. Import creates a canonical document from the chosen format; export produces the format's defined representation. Disclose lossy export and never modify the canonical note because of an export. The original `.linote` portion of this decision is withdrawn: no proprietary user-facing format exists.

## D-005 — Local storage and recovery

**Status:** Accepted. Temporary notes and session state are stored internally and autosaved; users can save/open external files. SQLite is the persistence layer, validated in the prototype (D-014). Session restoration includes all open tabs and ordering. Autosave failures must be visible and recoverable.

## D-006 — File formats

**Status:** Superseded by D-039. The first release supports `.txt` and `.md` only. Codec behaviour, unsupported Markdown features, and migration rules are documented and tested. No proprietary document extension is introduced.

## D-007 — Compact customizable UI

**Status:** Accepted. Top tabs; no sidebar; compact toolbar; bottom status bar. Light mode default, dark mode, and follow-system option; custom accent and adjustable editor font/size. Support practical formatting without clutter. See [DESIGN_GUIDELINES.md](DESIGN_GUIDELINES.md).

## D-008 — No application-level note encryption

**Status:** Accepted. Store notes without app-managed encryption in normal local application storage. Use OS account/filesystem permissions and communicate local data location and backup implications. Revisit only via explicit product decision and threat review.

## D-009 — Distribution and update behavior

**Status:** Accepted. First release targets Fedora and Debian with AppImage, RPM, and DEB packages. GitHub Releases is the proposed distribution channel; repository owner and URL are placeholders. Provide a simple verified installation script. Notify users when a new version is available; do not automatically download or install it.

## D-010 — Technology stack

**Status:** Accepted for the initial foundation (was provisional). Tauri 2, Rust, React, TypeScript, Vite, ProseMirror/Tiptap, and SQLite were used to build, test, and launch the application on Fedora 44 x86_64. Tauri 2.12, React 19.3, TypeScript 6.0, Vite 8.3, ProseMirror 1.25, and rusqlite 0.43 are pinned by `package-lock.json` and `Cargo.lock`. **Consequences:** Linux builds depend on WebKitGTK 4.1 and GTK 3 development packages; the Rust toolchain is pinned for reproducibility; Tiptap as the editor UI layer was not adopted; the editor uses ProseMirror directly (D-025).

## D-011 — Quality and security

**Status:** Accepted. Code should be modular where it improves clarity, readable, and commented for non-obvious logic. Require strict quality gates, security testing, and documented release checks. See [SECURITY.md](../SECURITY.md).

## D-012 — Tauri 2 desktop framework

**Status:** Accepted. **Context:** The initial prototype needed a small Linux desktop shell with a Rust backend, React frontend, local SQLite access, and future native file dialogs. **Alternatives:** Electron (large runtime and memory footprint), a native GTK application (strong integration but slower UI iteration and a smaller contributor pool), and a web-only PWA (no reliable local window/filesystem story). **Reason:** Tauri 2 produced a working window and IPC bridge on Fedora 44 with the installed GTK 3/WebKitGTK 4.1 stack while keeping the frontend in React. **Consequences:** Packaging depends on WebKitGTK 4.1 support in the target distribution; Tauri capabilities must stay minimal; build tooling and WebKit versions become part of the support matrix.

## D-013 — Canonical ProseMirror document with projection reconciliation

**Status:** Accepted provisionally. **Decision:** Keep one canonical ProseMirror document. Plain mode projects leaf blocks to lines and reconciles edits back with line anchors, token anchors inside changed regions, and character alignment between anchors. Unchanged characters keep marks; inserted characters inherit nearest preceding marks in the line, else nearest following, else none; a line takes the block style of its first surviving character; a fully new line is a paragraph; deleting a separator merges with the first style; splitting duplicates the style. **Alternatives:** Replace the document with a plain string while in plain mode (rejected: destructive and loses hidden formatting); keep a second shadow plain document (rejected: two sources of truth and divergence); attempt full rich/plain equivalence (rejected: possible but beyond the prototype scope). **Reason:** This satisfies “switching without destructive conversion” while keeping behavior deterministic and testable. **Consequences:** A completely rewritten line loses old marks and becomes a paragraph; inserted list lines are paragraphs; nested lists are unsupported until the schema and tests expand. These limitations are documented in [ARCHITECTURE.md](ARCHITECTURE.md) and must not be presented as perfect preservation.

## D-014 — SQLite through a backend-only store crate

**Status:** Accepted. **Decision:** Use `rusqlite` with the `bundled` SQLite feature inside `crates/linote-store`. The Tauri layer owns a `Mutex<Store>` and exposes typed commands only. Migrations use `PRAGMA user_version`; a newer database is rejected rather than downgraded; input lengths are validated in the store. **Alternatives:** `tauri-plugin-sql` (rejected: it exposes SQL execution to the webview, violating the frontend boundary); `sqlx` (rejected for the prototype: async runtime overhead and a larger dependency surface); system SQLite linkage (rejected: version drift across Fedora/Debian). **Reason:** Bundled SQLite makes builds and tests independent of the host's SQLite development package while keeping all database access behind typed Rust functions. **Consequences:** Longer first compile and a slightly larger binary; migrations must remain additive and tested; the database file lives in the Tauri app-data directory with `0600` permissions (directory `0700`).

## D-015 — Document model in TypeScript, persisted as a validated JSON envelope

**Status:** Accepted provisionally. **Decision:** ProseMirror owns the canonical in-memory model in the frontend. The internal envelope stored in SQLite carries `format`, `formatVersion`, `schemaVersion`, and the ProseMirror JSON. Rust stores this bounded payload and validates size/version; it does not interpret marks for editing. The envelope is not a user-facing file format (D-039). **Alternatives:** Duplicate the document model in Rust and TypeScript (rejected: drift and double maintenance); compile a shared model to WebAssembly (deferred: complexity not justified for the prototype); let Rust own the document model and project plain text (rejected for now: the editor and its schema live in the frontend, and ProseMirror must drive rich editing). **Consequences:** Format validation at the Rust boundary is structural and size-based initially; schema-aware migration remains a frontend codec concern until a proven need moves it. This split must be revisited before external file import is trusted.

## D-016 — ProseMirror core in the prototype; Tiptap UI deferred

**Status:** Superseded for the production editor by D-025; still accurate for the technical prototype. **Decision:** Build the document prototype with `prosemirror-model`, `prosemirror-state`, `prosemirror-history`, and `prosemirror-transform` directly, without a Tiptap editor instance. **Reason:** It validates the schema, transactions, marks, serialization, and reconciliation without a browser editor UI or DOM-heavy test setup; Tiptap wraps the same ProseMirror document model. **Consequences:** The editor must introduce Tiptap (or justify staying on raw ProseMirror) for the actual editor surface and keyboard behavior. The existing schema and reconciliation tests remain the regression baseline.

## D-017 — Test boundaries for the prototype

**Status:** Accepted. **Decision:** Vitest/jsdom covers the document model, typed backend wrapper, and React shell; Cargo tests cover the SQLite store and persistence; Playwright runs the Vite production preview in Chromium for browser-level smoke tests; the native window is manually smoke-tested. **Alternatives:** Playwright with `tauri-driver`/WebKitWebDriver (deferred: not installed and adds system-level WebDriver dependencies), or no browser E2E at all (rejected: mode switching deserves an integration check). **Reason:** This gives deterministic, offline tests at each boundary without pretending browser tests exercise the Tauri window. **Consequences:** Native window interaction, IPC under WebKit, and OS dialogs remain manual or later automation work. CI must install the Playwright Chromium build or use the cached revision.

## D-018 — Initial support matrix

**Status:** Provisional. **Decision:** The validated development target is Fedora Linux 44 (KDE Plasma), x86_64, with GTK 3.24.52, WebKitGTK 4.1 (2.54.2), Node 24.22.3, npm 11.19.1, and Rust 1.100.0. Debian is a first-release target but was not exercised during initial validation; Debian 13 or a release that provides `libwebkit2gtk-4.1-dev` is the expected baseline. AppImage, RPM, and DEB artifacts were not built during initial validation. **Alternatives:** Claiming Fedora and Debian parity without evidence (rejected). **Reason:** The available machine only represents Fedora. **Consequences:** Debian, package formats, clean installs, upgrades, and uninstalls before the release checklist can pass. The original discovery gate for both distro families is explicitly deferred, not silently completed.

## D-019 — Scope re-focused on the application shell

**Status:** Accepted. **Context:** The first milestone delivered the repository, toolchain, capability baseline, database layer, and document prototype. The next milestone was redefined as the design system and main application interface, with the remaining repository-foundation items (CI, dependency policy, logging policy, fresh-checkout proof, capability review) completed alongside it rather than kept separate. **Decision:** That milestone was **Design system and main application shell**. **Alternatives:** Keep a separate repository-foundation milestone and delay the interface (rejected: duplicates prototype work); silently discard the leftover items (rejected). **Consequences:** The editor started from a finished shell and design system; CI and policy documents were part of the same milestone.

## D-020 — CSS custom-property design system with plain CSS

**Status:** Accepted. **Decision:** Centralise colour, spacing, corner, typography, control-size, motion, focus, and layering values in `src/ui/styles/tokens.css`; build components with semantic class names and plain CSS. No UI framework or CSS-in-JS runtime is introduced. **Alternatives:** Tailwind (fast to write but adds tooling and utility noise for a small interface), CSS-in-JS (runtime cost and another dependency), a component library such as MUI (visual identity and bundle size are wrong for a lightweight notepad). **Reason:** A small hand-built system keeps the bundle lean, keeps themes inspectable in WebKit, and avoids locking the interface into a third-party look. **Consequences:** Token discipline and component-level styles are a review responsibility; future settings such as editor font/size can be exposed as additional custom properties.

## D-021 — Appearance preferences behind a replaceable settings service

**Status:** Accepted provisionally. **Decision:** Store `{mode, accent, customAccent}` under `linote.appearance.v1` through a `SettingsStorage` adapter implemented with `localStorage` and an in-memory fallback. `ThemeProvider` is the only consumer of persistence; components use a narrow context. **Alternatives:** Store settings in SQLite immediately (rejected: the settings schema and database lifecycle came later and database lifecycle), no persistence (rejected: themes must survive restarts), OS theme API only (rejected: LiNote has its own light/dark override). **Reason:** It delivers the required light/dark/system modes and accent persistence without premature database migration work. **Consequences:** Preferences live in WebKit storage rather than the application database and are lost if site data is cleared; A later migration must import them into the settings table and preserve defaults. Invalid or blocked storage must never block the UI, which the current service enforces.

## D-022 — Lucide as the single icon system

**Status:** Accepted. **Decision:** Use `lucide-react` for interface icons. **Alternatives:** Hand-rolled SVGs (more maintenance and easier to drift), mixing native GTK icons with web icons (inconsistent rendering), another icon package (no advantage). **Reason:** One consistent 24px-grid stroke style, tree-shaken imports, accessible-by-default SVG output with `aria-hidden` where icons are decorative, and an ISC licence. It has no runtime network behaviour or telemetry. **Consequences:** Icons remain a direct dependency and must follow the dependency policy; icon-only controls still require explicit `aria-label` and tooltip text, which the shared `IconButton` enforces.

## D-023 — CI and written dependency/logging policy

**Status:** Accepted. **Decision:** Add a GitHub Actions workflow with two jobs: frontend (npm ci, typecheck, lint, format check, unit tests, production build) and Rust (Tauri Linux dependencies, pinned Rust 1.100.0, frontend bundle required by `generate_context!`, fmt, Clippy with `-D warnings`, Cargo tests). Playwright stays a local/pre-release check because it needs a browser and does not exercise the native window. Document dependency and logging rules in [DEPENDENCY_POLICY.md](DEPENDENCY_POLICY.md) and [LOGGING.md](LOGGING.md). **Alternatives:** No CI until later (rejected: every gate already exists), a single oversized job (rejected: slower feedback and duplicated failure reporting), running Playwright in CI now (deferred: it adds browser provisioning without covering the Tauri window). **Consequences:** The Rust job builds the frontend twice across jobs; this is the cost of compiling `tauri::generate_context!` from a clean checkout. Native and Playwright coverage remain manual/pre-release until later.

## D-024 — technical prototype preserved behind a lazy developer route

**Status:** Accepted. **Decision:** Keep the technical harness at `#/prototype`, loaded with `React.lazy`, and keep it out of the production shell and initial bundle. **Alternatives:** Delete the harness (rejected: loses regression tooling and the SQLite/model demos), add it as a developer panel inside the shell (rejected: violates the "editor is the centrepiece" constraint), ship a separate package (unnecessary). **Reason:** It preserves the validated ProseMirror and database work without compromising the application interface or performance. **Consequences:** The harness has its own scoped CSS and is reachable by URL, not by a production menu. Playwright keeps regression tests for both its rendering and its mode reconciliation.


## D-025 — Raw ProseMirror for the production editor

**Status:** Accepted. **Context:** The editor needed a real surface on top of the already-validated custom schema, reconciliation engine, and internal document model. **Decision:** Use ProseMirror directly (`prosemirror-view`, `prosemirror-commands`, `prosemirror-keymap`, `prosemirror-schema-list`) with a small React mount, rather than Tiptap. **Alternatives:** Tiptap (convenient extension/commands ecosystem, but its default schema uses different node names and would require custom extensions or a schema rewrite; extra dependency/version surface; the reconciliation engine is coupled to the exact schema); a contenteditable implementation without ProseMirror (rejected: would duplicate the validated transaction model and risk destructive behavior). **Reason:** Direct PM keeps one canonical schema, gives precise control over marks/block attrs/selection, and preserves every prototype regression test without translation. The total adapter is small and testable. **Consequences:** LiNote owns keymaps, commands, toolbar state derivation, and link validation explicitly. Tiptap remains an option only if the editor UI grows enough to justify migrating the schema. No new editor framework dependency is present.

## D-026 — Production schema version 2

**Status:** Accepted. **Decision:** Extend the canonical schema to include strikethrough, highlight, font family, font size, and paragraph/heading/list-item alignment, while keeping flat lists and excluding nested lists, blockquotes, tables, images, and hard breaks. New documents use `schemaVersion: 2`; `schemaVersion: 1` is still parsed with schema defaults; unknown versions are rejected. **Alternatives:** Add every node the editor can support (rejected: untested scope and plain-projection complexity); keep schema v1 and overload attributes (rejected: no honest version boundary); introduce an editor-specific format (rejected: violates the single canonical model). **Reason:** These are the product's agreed formatting capabilities and can be reconciled, serialized, and tested deterministically. **Consequences:** Persistence must store schema version and reject/upgrade unknown versions; future nodes must extend projection/reconciliation tests before being accepted.

## D-027 — Editor state ownership and plain-mode integration

**Status:** Accepted. **Decision:** The canonical document lives in a per-tab ProseMirror `EditorState` owned by `useWorkspace`. The rich view mirrors that state; plain mode holds a draft projection and reconciles only when switching back to rich. A mode switch with no edits creates no transaction and no history entry. Editor mode, dirty state, zoom, selection, and history are session/view state, never document metadata. **Alternatives:** Reconcile on every plain keystroke (rejected: unnecessary full-document reconstruction and expensive); keep a second plain editor state as a parallel truth (rejected: divergence); persist mode in the document (rejected: view state). **Reason:** It satisfies the non-destructive mode-switch requirement and keeps plain editing responsive. **Consequences:** Persistence replaced the volatile draft with explicit flush/autosave; autosave reconciliation is excluded from rich undo history, so a draft committed by autosave cannot be undone as a mode-switch edit.

## D-028 — Undo/redo strategy

**Status:** Accepted. **Decision:** Use ProseMirror history per tab for rich editing and reconciliation. Plain mode uses the textarea's native undo for the draft; rich menu/keyboard history is disabled while plain. Reconciliation is one whole-document transaction, so one undo reverts it. Mode switches with no edits add no history. **Alternatives:** A custom unified history across rich and plain (rejected: complex and error-prone without persistence); undo reconciliation keystroke-by-keystroke (rejected: destroys the cheap mode-switch model). **Reason:** Predictable, safe history with no malformed documents. **Consequences:** Undo after reconciliation keeps rich mode; the plain draft is not recreated. Switching modes is not itself undoable. This limitation is documented in the architecture and README.

## D-029 — Link and content safety policy

**Status:** Accepted. **Decision:** Accept only absolute `http`, `https`, and `mailto` links. Validate in the schema parser (pasted links), the link dialog, Markdown import, and `assertDocumentSafe` during internal document parsing. Intercept link clicks in the editor so the webview never navigates. Continue escaping the HTML preview. **Alternatives:** Allow any URL and rely on the webview (rejected: `javascript:`/`data:` risk); strip all links (rejected: product feature); raw HTML rendering (rejected: injection surface). **Reason:** Links are the only executable content in the model. **Consequences:** Relative/local links are unsupported; future file-relative links need an explicit policy. Imported documents with unsafe links are rejected rather than silently repaired.

## D-030 — Statistics and zoom conventions

**Status:** Accepted. **Decision:** Lines are text blocks, not soft-wrapped rows; line/column and character counts are 1-based/Unicode code points; selection uses the head; words are Unicode letter/number runs with internal apostrophes; characters include spaces and newlines. Zoom is per-tab, 50–200% in 10% steps, CSS-scaled on the editor surface only, and separate from font-size marks. **Alternatives:** UTF-16 counts (rejected as user-facing; documented only as an implementation detail); visual-row line counts (rejected: expensive and unstable); scaling the entire shell (rejected: breaks desktop layout). **Reason:** Predictable values that match user expectations and remain cheap to compute. **Consequences:** Soft-wrapped lines are not counted as separate lines; the word rule treats hyphenated terms as multiple words. `zoom` support must be verified in WebKitGTK; Chromium is the verified browser.

## D-031 — In-memory tab sessions

**Status:** Superseded by D-032/D-033. **Decision:** Keep one in-memory `EditorSession` per placeholder tab so switching tabs does not lose edits or history. This is not persistence: no database write, restore, autosave, or tab lifecycle. **Alternatives:** One shared document across tabs (rejected: misleading content loss); persist notes early (rejected: persistence came later); disable tabs entirely (rejected: regresses the shell). **Reason:** It integrates the production editor with the existing shell safely while leaving the persistent model to be added later. **Consequences:** Closing/reloading loses content; Persistence must replace `useWorkspace` storage with the session repository and define autosave/flush behavior, including pending plain drafts.


## D-032 — SQLite notes, workspace, settings, and retention schema

**Status:** Accepted. **Decision:** Extend `linote-store` to schema version 2 with `notes`, `workspace_tabs`, single-row `workspace_state`, `pending_closes`, and `settings`. Notes and tabs are separate tables so tab order/view state can change without rewriting documents; foreign keys cascade tab/view/retention rows. `pending_closes` references the retained note rather than copying its document. Migrations run one version per transaction and update `user_version` inside that transaction. **Alternatives:** One JSON workspace blob (rejected: coarse writes and corruption risk); storing only a flattened document (rejected); separate database per note (rejected: lifecycle complexity); replacing the original migration (rejected: existing databases). **Reason:** Normalised tables match the access patterns, keep document writes independent from ordering, and preserve the SQLite authority boundary. **Consequences:** File association uses migration 3 to add the `is_temporary=0` path/format/fingerprint columns; schema changes require numbered migrations and tests.

## D-033 — Autosave at 500 ms with serialized writes and revision checks

**Status:** Accepted. **Decision:** Debounce document edits for 500 ms (`AUTOSAVE_DEBOUNCE_MS`), serialise saves per note through a promise chain, and use a monotonically increasing `notes.revision` with `UPDATE ... WHERE revision = expected`. View-only changes use a 1 s debounce. Tab switches, close, mode switches, rename, and shutdown flush explicitly. **Alternatives:** Write every transaction (rejected: excessive I/O); fire-and-forget debounce without ordering (rejected: stale overwrite risk); last-write-wins without revisions (rejected: silent data loss); a global autosave timer (rejected: one slow save would block unrelated notes). **Reason:** It bounds writes while protecting newer content from a slower older save. **Consequences:** A conflict is surfaced as save error rather than overwritten; callers must retry/reload in a future recovery UI. Timers and in-flight chains are not persisted, so a killed process falls back to the last committed revision.

## D-034 — Five-second close retention with LIFO Undo

**Status:** Accepted. **Decision:** Closing temporary notes removes tabs but keeps notes and a `pending_closes` record for 5,000 ms (`CLOSE_RETENTION_MS`). The record stores original position, cursor/selection, and scroll. Closing flushes first; Undo restores the note at its position and makes it active. Multiple closes form a last-closed-first stack. Expiry is enforced by SQLite timestamps and cleanup at startup/operations/timer, not only by a frontend timer. **Alternatives:** Delete immediately (rejected: no Undo); require confirmation (rejected by the product requirements); in-memory only (rejected: crash during the window would lose recoverability); arbitrarily long retention (rejected: unbounded private data). **Reason:** Familiar, low-friction close behavior with bounded storage. **Consequences:** Expired notes are deleted; closing the final tab leaves the empty shell; the toast is non-blocking and keyboard accessible.

## D-035 — Recovery via transactions plus conservative workspace repair

**Status:** Accepted. **Decision:** Rely on SQLite transactions for committed close/undo/reorder/save operations; on startup expire stale retention, repair the active reference, and drop workspace references to documents the frontend cannot parse while retaining the note rows. Show a recovery warning. **Alternatives:** A duplicate checkpoint copy of every note (rejected: unnecessary write amplification); delete malformed notes automatically (rejected: silent data loss); restore a whole older workspace snapshot (rejected: loses newer valid notes). **Reason:** It preserves every recoverable byte while keeping the visible workspace valid. **Consequences:** Orphan/malformed notes may remain in the database; a future recovery/export UI should expose them. There is no second source of truth.

## D-036 — App-wide appearance migration from local storage

**Status:** Accepted. **Decision:** Before the first React render, load `settings.appearance` from SQLite. If absent, validate the `linote.appearance.v1` local value, write it to SQLite, and return it. Existing SQLite values always take precedence; local storage remains a mirror/fallback. **Alternatives:** Keep local storage as authority (rejected: not database-backed); import every startup (rejected: stale overrides); discard earlier values (rejected: user preference loss); block the UI until settings load (rejected: avoid flash instead by awaiting before render). **Reason:** One-time migration with no preference loss and no repeated stale import. **Consequences:** Clearing the database can re-import the local mirror; that is an explicit fallback. Invalid values fall back per field.

## D-037 — Single instance and shutdown exit through typed commands

**Status:** Accepted. **Decision:** Use `tauri-plugin-single-instance` to focus the existing `main` window on a second launch. Intercept `onCloseRequested`, flush autosaves/view/active state with a 2 s timeout, then invoke a typed `exit_app` command. **Alternatives:** Allow multiple independent workspaces (rejected: second DB writers and confusing state); use shell/kill permissions (rejected); rely on autosave alone at close (rejected: last 500 ms could be lost). **Reason:** One authoritative process/session with a best-effort clean shutdown while crash recovery still covers abnormal termination. **Consequences:** Native close behavior cannot be fully automated in this environment; the flush service and plugin process count are tested, and the close callback is documented as best-effort. No extra capabilities are granted.

## D-038 — localStorage preview repository for browser/E2E work

**Status:** Accepted provisionally. **Decision:** When Tauri IPC is unavailable, `WorkspaceRepository` uses a localStorage implementation mirroring the SQLite semantics (notes, tabs, active, settings, retention). It is used by Vite preview, component tests, and Playwright; the native app always uses SQLite. **Alternatives:** Make the browser preview read-only (rejected: loses full flow testing); mock every call in E2E (rejected: brittle); run a native webdriver in CI (deferred). **Reason:** It lets the real UI/tab/autosave/restore code be tested without pretending Playwright exercises the native window. **Consequences:** Two implementations of the repository contract must stay aligned; Rust remains authoritative and the preview is clearly documented as a development fallback. Browser preview cannot open native dialogs; it reports that file operations need the desktop application.

## D-039 — Standard TXT/Markdown external formats with an SQLite-only canonical document

**Status:** Accepted. **Context:** File support requires opening and saving documents in widely compatible formats. Earlier decisions named a proprietary `.linote` file; that format was never released as a user-facing document and conflicts with the product requirement that LiNote must not depend on a custom format. **Decision:** LiNote has exactly two external document formats: plain `.txt` and `.md`. The rich canonical ProseMirror document is stored only in SQLite and is never serialised to a proprietary file. Codecs live in `src/editor/formats` and are independent of React, editor state, persistence, and Tauri. TXT export is the same plain projection used in plain mode, with LF endings and no inserted markers; it never alters the internal document. Markdown uses CommonMark 0.30 via `markdown-it` 14 with GFM strikethrough, raw HTML disabled, and only safe absolute links; headings 1–3 and flat lists are the canonical subset. Unsupported formatting (underline, colour, highlight, font family/size, alignment) is omitted only after an explicit loss disclosure that lists the affected features. Open and Import are distinct: Open associates the tab with the file, Import creates an independent temporary note. Save As records the association only after a successful atomic Rust write. Conflict detection uses size, mtime, and an FNV-1a content hash; changed files require Reload/Overwrite/Cancel, and deleted files offer Save As. SQLite autosave never writes user files. **Alternatives:** Keep `.linote` as an extra lossless format (rejected: violates the no-proprietary-format requirement and adds an unreleased compatibility surface); add HTML as a document format (rejected: unsafe rendering surface and out of scope); implement a custom Markdown parser (rejected: escaping/nesting correctness is better served by a maintained CommonMark implementation); render Markdown through HTML (rejected: injection risk); let the frontend read/write files directly (rejected: would require broad Tauri permissions and move trust-boundary checks into the webview); use a cryptographic hash (deferred: accidental-edit detection does not need one). **Consequences:** `markdown-it` is a runtime dependency and increases the frontend bundle. Imported Markdown can be structurally flattened. A formatting-loss warning can appear on repeated lossy saves. File operations require the native application. The 10 MiB file and 32 MiB stored-document limits and the 100,000-block import bound are documented and tested. The Tauri capability allowlist stays `core:default`; dialogs are invoked from Rust.

## D-040 — External file writes are atomic and frontend path-free

**Status:** Accepted. **Decision:** The Tauri commands `file_pick_open`, `file_pick_save`, `file_read`, `file_stat`, and `file_write` are the only document-file surface. They accept absolute paths returned by native dialogs, allow only paths selected this session or associated in SQLite, reject `..`, symbolic links, wrong extensions, invalid UTF-8/UTF-16, and oversized files, and perform writes to a same-directory temporary file followed by rename. Expected fingerprints prevent overwriting a file changed after the check. Existing permissions are preserved; read-only files and full disks return stable error codes. The webview never receives a path-based capability. **Alternatives:** Grant `fs`/`dialog` plugin permissions to the frontend (rejected: broader authority and duplicated validation); write directly to the target (rejected: possible partial/truncated files); hash-only conflict checks without metadata (rejected: weak against restored timestamps); follow symlinks (rejected: unclear write target and link attacks). **Reason:** It keeps filesystem trust in Rust and prevents silent partial writes or overwrites. **Consequences:** Final-component symlinks are unsupported and documented. A race between a dialog selection and another process changing the directory can still surface as an error, never as a silent overwrite.

## D-041 — Literal search with decoration-only highlights and transaction-based replacement

**Status:** Accepted. **Decision:** Find/replace searches the active note's existing text (no second document representation). Matching is literal and Unicode-aware, case-insensitive by default with optional whole-word boundaries. Rich mode searches each text block and maps offsets to ProseMirror positions; plain mode searches the draft and can cross line breaks. Highlights are editor decorations or a transparent plain-mode mirror, never document content. Rich Replace All is one transaction and inserted text inherits the marks at the start of the replaced text. Plain replacement uses the textarea's native editing command so native undo/redo remains intact. **Alternatives:** Regex search exposed to users (rejected: unexpected special-character behavior and complexity); rebuilding the document from a search string (rejected: destroys structure); replacing plain text through React state only (rejected: breaks native undo); a second shadow search document (rejected: divergence and memory cost). **Reason:** Results stay predictable, formatting outside matches is untouched, and both editor modes keep their existing history models. **Consequences:** Rich search does not cross block boundaries; rich replacement is single-line; plain Replace All is one native undo step in tested WebKit/Chromium. Documented in README/ARCHITECTURE.

## D-042 — Local Hunspell dictionaries through a Rust spell service

**Status:** Accepted. **Context:** Spell checking must stay offline, work on Fedora/Debian, and not make the application unusable when dictionaries are absent. **Decision:** Use the pure-Rust `spellbook` parser with dictionaries installed by the distribution (`/usr/share/hunspell` and compatible directories). Do not bundle dictionaries. The Rust service loads one dictionary at a time, lists installed languages, checks bounded batches of unique words, and returns suggestions on demand. The frontend debounces 450 ms, caches results per language, excludes linked text/URLs/emails/digits/acronyms, and renders decorations only. Ignored words are session-only; personal words are stored in `settings.spell.personal`. **Alternatives:** Native `contenteditable`/textarea `spellcheck` (rejected: no consistent suggestions, language selection, or Linux parity); a remote service (rejected: privacy/network); bundling dictionaries (rejected: package size/licensing/maintenance); Aspell/Hunspell C libraries (rejected: extra system build dependency). **Reason:** It is fully local, uses available system dictionaries, and degrades to documented guidance when none exist. **Consequences:** `spellbook` is MPL-2.0. Users may need `hunspell-en`/`hunspell-en-us`. Dictionary changes require reopening LiNote. Spell decorations do not alter the document or undo history.

## D-043 — Print-only DOM with WebKit printing and PDF export

**Status:** Accepted. **Decision:** Render a print-only document from the canonical model (or plain draft), portal it to `body`, and use `@media print` to hide the application shell and force a light A4 layout. Print uses the WebView print dialog. PDF export drives WebKitGTK `PrintOperation` with an output URI to a temporary `.pdf`, A4 page setup, and an atomic rename only after a non-empty file exists. The note's TXT/Markdown association and saved revision are not touched. **Alternatives:** A PDF layout engine in Rust (rejected: duplicate layout/font work and less faithful to the editor); html2canvas/jsPDF (rejected: raster quality and large frontend dependency); printing the full application DOM (rejected: violates document-only output); `wkhtmltopdf`/LibreOffice (rejected: external runtime dependencies). **Reason:** It reuses the validated escaping renderer and platform print stack, preserving Unicode, formatting, links, and pagination without a new document format. **Consequences:** Print preview is whatever the platform dialog offers; page numbers are not added by this path; PDF export depends on WebKitGTK's print-to-file backend. `gtk`/`webkit2gtk`/`glib` are direct Rust dependencies already present transitively through Tauri.

## D-044 — ZIP backup with SQLite online backup, staged restore, and safety rollback

**Status:** Accepted. **Decision:** A backup is a `.linote-backup` ZIP containing `manifest.json` and `linote.db`. The database snapshot uses SQLite's online backup API under the store mutex. The manifest records `linote-backup`/version 1, epoch-ms creation time, app version, schema version, SHA-256, and byte size. Restore accepts only the expected entries (no paths/symlinks/duplicates/unknowns), bounded sizes, a valid checksum, a supported format version, and a schema no newer than this build. The archive is extracted to a private staging directory, migrated if older, and integrity-checked. Before replacing live contents, a `linote.db.pre-restore` safety copy and `restore.pending` marker are written; failure rolls back from the safety copy, and startup recovers an interrupted restore when the live database is missing or corrupt. **Alternatives:** Copying a live DB file directly (rejected: WAL inconsistency); a JSON export of notes (rejected: duplicates the document schema and omits workspace state); an opaque custom container (rejected: ZIP is inspectable and portable); merging restore (rejected: not designed/tested); encryption (explicitly out of scope). **Reason:** It captures every table (notes, canonical formatting, tabs, views, associations, settings) consistently and makes replacement recoverable. **Consequences:** Backups are not encrypted and external files are not included; absolute association paths may be invalid on another machine. Only format version 1 is supported; older DB schemas migrate during validation, newer ones are rejected.

## D-045 — Production CSP without dev origins; parent symlinks stay unresolved

**Status:** Accepted. **Decision:** The production Content Security Policy drops the Vite dev origin and `asset:`/inline-image allowances and denies objects, frames, base-uri and form submissions; Vite's needs live in `devCsp`. `style-src` keeps `'unsafe-inline'` because ProseMirror writes inline style attributes. Filesystem validation rejects a symlink at the final path component but does not canonicalise parent directories. **Alternatives:** Keeping one CSP for dev and production (rejected: ships an unnecessary loopback websocket allowance); nonces for inline styles (rejected: ProseMirror emits style attributes, not stylesheets); `realpath()` for parents (rejected: cannot be race-free with the subsequent `rename`, and breaks legitimate `/home`-on-another-volume or FUSE layouts, while the path already comes from an OS dialog). **Reason:** Least privilege for the actual production surface without breaking editor rendering or legitimate mounts. **Consequences:** Dev-only capabilities cannot leak into packaged builds. A parent-directory symlink relocates the user's own chosen file; the final component is still checked, writes stay in the resolved directory, and this is documented rather than silently ignored.

## D-046 — Every backend error is mapped to user-facing text at the IPC boundary

**Status:** Accepted. **Context:** Tauri rejects IPC calls with plain strings, and `rusqlite` errors include internal detail such as column names. The security audit found that the interface discarded those strings (showing generic fallbacks) while a storage fault could surface raw SQL terminology or, worse, look like an empty workspace. **Decision:** `StoreError::user_message()` maps each variant to stable, non-technical text inside the store crate; the Tauri `store_error` helper uses it. The frontend routes every caught value through `describeError(cause, fallback)`, which understands `Error`, string and `{ message }` shapes. Load failures are rendered as an alert above the empty state so a damaged database can never look like a fresh workspace. **Alternatives:** Returning structured error objects (deferred: a larger JSON contract change for every command); logging the raw error instead (rejected by LOGGING.md: no unnecessary diagnostics and no content in logs). **Reason:** Users get actionable messages, and internals stay in the backend where they can be inspected during development. **Consequences:** Debugging a storage fault requires reproducing it locally rather than reading the UI text; tests assert the mapping and the empty-state banner.

## D-047 — Plain text is the default; text styling lives in the toolbar

**Status:** Accepted. Supersedes the rich-text default stated in D-013 and the appearance-font control that an earlier draft of this record added.

**Context:** LiNote is a notepad first. Opening a blank note with rich-text chrome in front of the user implies formatting is the task, and the appearance popover duplicated font family and size, which the formatting toolbar already applies to the selected text.

**Decision:** New tabs and opened/imported TXT files open in plain-text mode through `DEFAULT_EDITING_MODE` in the workspace controller; Markdown opens rich because the file itself carries structure. The appearance popover contains theme and accent colour only. Font family and size are per-selection `font_family`/`font_size` marks applied from the toolbar, and clearing a text colour or highlight is a “no colour” swatch in the same palette as the presets, since a colour input can only choose a colour and a bare × beside it was not self-explanatory.

**Alternatives:** A "default editing mode" setting (rejected for now: adds a preference to change a default the user just chose, and mode is one click away); keeping the appearance font controls (rejected: two places to change the same visual property, one of them global and the other per selection); remembering the last used mode (rejected: new notes must be predictable).

**Reason:** The default matches the product's writing-first purpose, and each visual property has exactly one control. TXT opening as plain is consistent with what the file contains; Markdown keeps its structure.

**Consequences:** Existing notes keep their stored mode; only new tabs default to plain. Zoom (session) and the toolbar's per-selection styling remain the ways to change text size on screen. Documented in README, ARCHITECTURE and the manual verification notes.

## D-048 — The main window is undecorated and draws its own chrome

**Status:** Accepted.

**Context:** On Wayland the compositor supplies the title bar; KDE's bar added a full-width strip above the tab row and, because LiNote ships no desktop entry during development, KWin showed its generic Wayland icon (an orange "W") in that bar and in the taskbar. The product has one window with a tab strip at the top, so the bar competed with the note for vertical space and duplicated the tab row's role.

**Decision:** `decorations` is false for the `main` window. The tab bar becomes the window's grab handle (`data-tauri-drag-region="deep"`; interactive elements opt out automatically), double-clicking it toggles maximise, and `WindowControls` renders minimise/maximise-restore/close at the right end of the strip. Because Wayland gives an undecorated client no resize border, the component also renders eight thin fixed resize strips that call `startResizeDragging`, and hides them while maximised. The window is still closed through the existing `onCloseRequested` flush path, so the close button cannot skip a save.

**Alternatives:** Keeping the compositor title bar (rejected: the user asked to remove it, and it duplicates the tab strip); a fully decorative header with only a drag area (rejected: without controls the window cannot be minimised, maximised or closed from the keyboard-free pointer workflow); relying on GTK to resize an undecorated window (rejected: there is no resize frame under Wayland, so edges must start the drag explicitly).

**Reason:** The note gets the window's full height, the controls match the app's own tokens, and window management stays available.

**Consequences:** Window chrome is now app-drawn; compositor-specific title-bar menus (for example KDE's Alt+Space window menu) still work, but users of other desktop environments see the same controls. Because Wayland assigns the taskbar icon from the app id, the icon still needs a `dev.linote.app.desktop` entry (installed for the development checkout; it currently names `Icon=linote-stack`, and the name changes with each artwork pass per D-059) — the PNGs in `src-tauri/icons` are used by the window itself and by packages.

## D-049 — Muted orange is the default accent; the app mark returns before the first tab

**Status:** Accepted.

**Context:** LiNote shipped with a blue accent, and removing the title bar also removed the window icon from the frame (D-048). The user asked for a muted orange accent by default, an icon in the same colour, and the icon placed just before the first tab.

**Decision:** Add an `orange` preset — `#b85c2b` on light, `#efa97e` on dark — and make it `DEFAULT_APPEARANCE.accent`; the `--accent` fallback in `tokens.css` matches. The packaged icon keeps the Lucide `notepad-text` glyph, now in `#d0854f` (the mid tone of that accent) on transparency. `AppMark` draws the same paths inline at the start of the tab strip, immediately before the first tab, and a unit test compares its paths and colour with `src-tauri/icons/notepad-text.svg`.

**Alternatives:** A single orange for both themes (rejected: `#d0854f` fails contrast as accent text on white, and `#b85c2b` is too dark on the dark chrome); making the mark follow `--accent` (rejected: the taskbar icon cannot follow it, so the window mark would disagree with the app icon); an `<img>` for the mark (rejected: the production CSP is `img-src 'none'`, and inline SVG needs no image request).

**Reason:** A warm, low-saturation orange suits a notepad, each theme gets a legible accent, and the mark restores the window identity the title bar used to carry.

**Consequences:** New installs and reset defaults start orange; stored preferences are not migrated, so an existing custom colour stays until the user changes it. The glyph and colour exist twice (`notepad-text.svg`, `AppMark.tsx`) and are kept in sync by a test. The taskbar icon needs a desktop entry naming the icon (`Icon=linote-orange` in the development entry) because Wayland takes the icon from the compositor's app-id lookup. The icon artwork and its file names here were superseded by D-059; the orange accent decision still stands.

## D-050 — The menu bar keeps only real menus, and the app icon is bevelled

**Status:** Accepted.

**Context:** The menu bar carried six menus. **Format** was entirely disabled placeholders left over from the editor plan, and **Tools** held spell checking and nothing else. The user asked for both to be removed, and for the app icon to look 3D.

**Decision:** Remove the `tools` and `format` menus. Move `Enable/Disable spell checking` and `Spell check settings…` into **Edit**, after the find actions and a separator, with ids `edit-spell-*`. The bar is File, Edit, View, Help. For the icon, keep the Lucide `notepad-text` glyph and build depth from three stacked copies inside the SVG — a dark extrusion (`#7d4117`, offset 0.55/0.7), a light bevel rim (`#ffdcbc`, offset −0.34/−0.34) and a gradient face (`#f3b98f` → `#d0854f` → `#a95a22`) — plus one `feDropShadow`. `AppMark` uses the same layers.

**Alternatives:** Keep Tools as the spell-check home (rejected: one feature does not justify a top-level menu, and the user asked for it to go); drop spell-check settings entirely (rejected: removes working functionality); make the icon 3D with a bitmap bevel or an isometric redraw (rejected: stops matching the Lucide outline, and bitmaps blur at 32 px and 16 px); rely on the drop shadow alone for depth (rejected: SVG filters can be unavailable, and the glyph would fall back to flat).

**Reason:** A notepad's menu bar should list only what works, and spell checking is an editing concern that belongs beside the other Edit actions. Depth from shapes survives every renderer and keeps the glyph crisp down to 16 px, where the tab-strip mark is drawn.

**Consequences:** No menu entry is lost. Any future spell-check entry must be added to Edit, not to a new Tools menu. The glyph exists twice (`notepad-text.svg`, `AppMark.tsx`) in three layers each; `AppMark.test.tsx` compares the distinct paths, the bevel transforms and the gradient stops against the packaged vector. Heavier bevel offsets must be checked at 16 px and 32 px first. The menu decision stands; the icon recipe and files were superseded by D-059.

## D-051 — A rounder, quieter interface: one surface, pill chips, space instead of rules

**Status:** Accepted.

**Context:** The interface worked but read as four equal-weight bands of chrome separated by hairlines, with mostly 4 px corners. The user asked for a modern, sleek, round look and chose the "Quiet editorial" direction from three mockups, asking for more horizontal separation.

**Decision:** Keep the layout and the four regions, but change the visual language. All chrome (tab strip, menu bar, toolbar, status bar) shares the application surface with no fills, and the only structural line is one hairline under the tab strip. Tabs become 28 px pill chips inside a 40 px strip; the active chip is accent-tinted with accent text, and the top accent line is removed. Icon targets in the toolbar become 26 px circles with no divider rules — 2 px inside a group, 18 px between groups. The mode switch is a capsule, the find bar is a floating card with the panel radius, and the status line ends in a save pill. The radius scale moves to 8/10/14 px plus pills; panels, menus and dialogs use 14 px. Menus open under their trigger's left edge; the old `:last-child` right-alignment is removed.

**Alternatives:** "Round & airy" (kept the filled bands and only raised radii — rejected by the user as not enough change); "Floating paper" (chrome and editor as raised cards on a tinted canvas — rejected as a structural change that would complicate the undecorated window's drag regions and cost writing height); keeping the toolbar divider rules (rejected: rules, fills and spacing together over-separate a 42 px row); rounding the window silhouette (rejected: an undecorated Wayland window with CSS-rounded corners shows black wedges).

**Reason:** A notepad should let the note lead. Removing fills and rules gives the writing surface the contrast, while pills and space carry the structure. The change is almost entirely tokens and CSS, so behaviour, keyboard flow and the existing tests stay intact.

**Consequences:** Component radii and row heights now come from the token scale; a one-off radius or height in a component is a review finding. The Help-menu regression is covered by a geometry test. Chrome no longer draws its own boundaries, so new regions must be separated by spacing or tone rather than adding a border back. Density is unchanged: the toolbar grew 2 px and the tab strip 2 px, while the tabs themselves are shorter. Window corners stay square on purpose.

## D-052 — Three Linux packages, one identity, honest support labels

**Status:** Accepted; the licence is superseded by D-057.

**Context:** The release work asked for a verifiable install and upgrade experience without inventing a repository owner, a licence or a publisher. The only runtime evidence available is Fedora 44 KDE Wayland on x86_64; Debian 13 exists only as a headless container.

**Decision:** Build RPM, DEB and AppImage from the same source with `bundle.targets = ["deb", "rpm", "appimage"]`. Keep the identifier `dev.linote.app` and the binary `linote`; accept the package name `li-note` that Tauri derives from the product name, while release files stay product-cased. Publish architecture `x86_64` only. Declare no file associations, because command-line arguments are ignored. Declare `License: Proprietary` (no licence chosen; the field is required) and use the repository's own Git identity as publisher/maintainer. *(The licence is now `GPL-3.0-or-later`; see D-057.)* Label every platform as verified, build-tested or unverified in [RELEASE.md](RELEASE.md) and [NATIVE_VERIFICATION.md](NATIVE_VERIFICATION.md), and never infer runtime support from a successful build. (The storefront README now carries only the description, install commands and screenshots.)

**Alternatives:** Keep only RPM and DEB (rejected by the product owner); a self-contained AppImage claim (rejected: the bundle still needs host desktop libraries, so it is not self-contained — the bundler does include GTK and WebKitGTK; see NATIVE_VERIFICATION); lowercasing the product name to get a `linote` package (rejected: the product is LiNote); inventing a publisher or picking a licence (forbidden); declaring `.txt`/`.md` associations (rejected: the app would open empty).

**Reason:** Three formats cover package-manager users and portable use. Refusing to guess the owner and the licence keeps the release truthful; the workflow derives the repository address from the repository it runs in, so no placeholder URL enters the source.

**Consequences:** Package metadata needs revisiting when a licence and a project identity are chosen. ARM64 stays unadvertised until built and launched. The AppImage carries a documented host dependency. The package name (`li-note`) and file names (`LiNote-…`) differ, and the installer encodes both.

## D-053 — Checksums now, signing later

**Status:** Accepted.

**Context:** There is no signing key, no repository remote and no release history. Generating or storing a private key was out of scope.

**Decision:** Every release ships `SHA256SUMS` generated from the package files, and the installer verifies it before offering to install. No signatures, no key material, nothing committed that could sign. When a signing identity exists, signing is added as signed manifests or GitHub build-provenance attestations produced by the release workflow.

**Alternatives:** Require signatures before the first release (rejected: needs key generation, publication, rotation and revocation first, and the user approved checksums now); ship no integrity data (rejected: no detection of truncation or substitution); sign with a key held in the repository (forbidden).

**Reason:** Checksums catch corruption and accidental substitution today and are honest about their limits, while leaving a clear path to authenticity.

**Consequences:** The README and [RELEASE.md](RELEASE.md) state that checksums do not prove the publisher. A published checksum is only as trustworthy as the release page it came from.

## D-054 — Update checking is a static manifest, never an updater

**Status:** Accepted (notify-only checking approved by the product owner).

**Context:** No update checker existed. Tauri's updater plugin is built around downloading and installing signed artifacts, and GitHub's Releases API is rate-limited without authentication.

**Decision:** Publish a static `update.json` next to the release assets and fetch it from Rust over HTTPS. The manifest URL comes from `LINOTE_UPDATE_MANIFEST_URL` at build time (the release workflow sets it from the repository) with a runtime override for verification; without an HTTPS value the feature reports "not configured". Validate `schema == 1`, semver, and a release URL on the manifest's own host; cap the body at 64 KiB and the timeout at 8 s. Compare with the `semver` crate, including prerelease ordering. Check at most once a day with `updates.enabled`, announce a version once with `updates.lastNotifiedVersion`, and expose the result in Help → Check for updates…. The release link opens through a Rust command that accepts only that validated host and spawns `xdg-open` with no shell. Nothing is downloaded, installed or executed, no CSP rule is widened, and no note data or identifier leaves the app.

**Alternatives:** GitHub Releases API (rejected: unauthenticated rate limit and payload churn); the Tauri updater plugin in check-only mode (rejected: adds a download/install path and signature configuration that a notify-only feature does not need); fetching from the webview (rejected: requires widening `connect-src`); telemetry-style ping (forbidden).

**Reason:** One small, strictly validated file is the smallest mechanism that satisfies the requirement, keeps the network behaviour auditable in one Rust module, and leaves the application fully usable offline or when the service is down.

**Consequences:** A release must upload `update.json`; the workflow does. The feature is inert until an address is configured. `updates.enabled`, `updates.lastCheckedAt` and `updates.lastNotifiedVersion` join the settings table, so the key/limit rules in `validate_setting` apply. Changing the manifest host also changes which release links may be opened.

## D-055 — One command surface for About and updates, no new capabilities

**Status:** Accepted.

**Context:** Help held only disabled placeholders. Diagnostics needed the installed version and data location, and the update check needed somewhere to live.

**Decision:** Enable **Help → About LiNote** (version, data folder, schema from the existing `app_info` command) and add **Help → Check for updates…**, keeping the shortcut and documentation placeholders disabled. Both dialogs follow the existing `file-dialog` pattern. Link opening and the update fetch are ordinary Tauri commands, so `capabilities/default.json` is unchanged and the frontend still owns no filesystem, shell or network access.

**Alternatives:** Add `tauri-plugin-opener` and a URL capability (rejected: one narrow Rust command with a host allowlist is smaller and needs no capability grant); put diagnostics on the status bar (rejected: too much detail for a status line); add a general settings surface (rejected: two preferences do not justify one).

**Reason:** Support questions start with "which version and where is my data", and the update dialog needs a home; both fit the existing dialog and command patterns without widening the security surface.

**Consequences:** The Help menu is no longer a list of placeholders. `MenuBar.test` covers the two new actions, and the all-disabled-menu focus behaviour is tested with a synthetic menu instead of Help. Adding another diagnostics field means extending `AppInfo` and `AboutDialog`.

## D-056 — The writing surface follows the writing mode and the desktop

**Status:** Accepted (requested after the release review).

**Context:** Four small behaviours worked against the writing flow: the “Saved …” notice stayed until dismissed, Save As proposed Markdown for every temporary note (including plain-mode ones), the default theme was light rather than the desktop's choice, and the plain-mode textarea had a fixed minimum height with `overflow: hidden`, so lines below the fold were clipped and the window showed no scrollbar.

**Decision:** Clear informational notices automatically after 5 seconds while keeping Dismiss and leaving error banners alone. Propose the format from the editing mode when a note has no association: plain mode proposes `.txt`, rich mode `.md`, and an existing association still wins. Default the appearance mode to `system`, leaving an explicit stored light or dark choice untouched. Let the plain-textarea grow to its content and scroll the document in `.editor-scroll`, which now has a permanent WebKit-styled scrollbar; use the same 24 px inset on all sides so the last line ends level with the status bar.

**Alternatives:** Keep notices until dismissed (rejected: they cover the note); always propose Markdown (rejected: contradicts plain mode and produces needless formatting-loss prompts when the user picks TXT anyway); migrate stored `light` values to `system` (rejected: cannot distinguish the old default from a deliberate choice); make the textarea itself scroll (`overflow: auto`) (rejected: the note would gain a second scroll position and the rich mode would behave differently); rely on GTK overlay scrollbars (rejected: they are invisible until the pointer moves, so a long note looks truncated).

**Reason:** These rules remove friction without changing stored content or overriding a stored preference. Scrolling one document in one place matches rich mode and keeps the caret, selection and status bar in a single coordinate space.

**Consequences:** The notice timer is presentation-only, so `workspace.notice` still records the message; tests assert the 5-second clear. A stored light/dark setting survives the default change. The plain editor measures with `scrollHeight`, so a font or viewport change re-measures; very large notes are bounded by the existing 32 MiB document cap.

## D-057 — GPL-3.0-or-later, with the licence text in every package

**Status:** Accepted (product decision, 2026-11-26). Supersedes the licence part of D-052.

**Context:** D-052 declared `License: Proprietary` only because no licence had been chosen and RPM requires the field. The product owner has now selected the GNU General Public License, version 3 or later. A GPL application imposes obligations that the packaging and release documentation did not cover: every distributed binary needs the licence text and an offer of corresponding source.

**Decision:** License LiNote under `GPL-3.0-or-later`. Put the verbatim GPL v3 text in [LICENSE](../LICENSE) and assert its SHA-256 in the release tests so it cannot drift. Declare the SPDX identifier in `package.json`, `[workspace.package]` in `Cargo.toml` (inherited by both crates) and `bundle.license` in `src-tauri/tauri.conf.json`, with `bundle.licenseFile` pointing at `LICENSE` so the bundler ships the text. Keep the existing repository Git identity as publisher and derive the copyright line from it. State in the About dialog and the README that the application is GPL-3.0-or-later. Document that the tagged tree is the corresponding source, that GitHub's source archives for the tag satisfy the offer when the repository is public, and that a release must never be published from a private tree.

**Alternatives:** MIT or Apache-2.0 (offered, not chosen); `GPL-3.0-only` (rejected: needlessly blocks future licence upgrades and is not what the owner asked for); leaving `Proprietary` (rejected by the owner); a per-file copyright header sweep (rejected: a repository-level LICENSE plus SPDX fields states the same terms without a thousand-line diff); inventing a legal name for the copyright line (forbidden: the existing Git identity is used, and a real name or entity can replace it later).

**Reason:** The chosen licence keeps the application free software while permitting commercial redistribution and AppImage/RPM/DEB packaging. Recording the identifier in every manifest keeps the package metadata, the About dialog and the repository from disagreeing.

**Consequences:** Binary distribution now requires corresponding source; the README and [RELEASE.md](RELEASE.md) state this and the release workflow must only publish from the public tagged tree. Dependencies must stay GPL-compatible (current set: MIT, Apache-2.0, ISC, MPL-2.0). The copyright line uses the repository Git identity and should be replaced if a legal name or organisation is adopted. A licence change later needs a new decision and a metadata update across all three manifests.

## D-058 — One settings panel, opt-in row numbers, and a rounded window

**Status:** Accepted (requested by the product owner, 2026-11-26).

**Context:** Application preferences were spread across a text-labelled Appearance popover and the Edit menu (spell checking), which hid writing preferences and mixed document actions with application settings. New tabs were always plain, there was no way to see row numbers, zoom required the keyboard or the View menu, the window silhouette was square because an earlier decision rejected CSS-rounded corners without a transparent window, and a toolbar select could keep its focus ring after its native popup closed. The owner asked for a cogwheel settings menu, a default-mode setting, row numbers, spelling moved into settings, Ctrl+wheel zoom, rounded edges, and a fix for the stuck highlight.

**Decision:** Replace the Appearance trigger with an icon-only cogwheel at the right of the menu bar that opens one Settings popover (role `dialog`): Theme, Accent colour, Writing (default text mode and row numbers) and Spelling (enable plus the existing spelling dialog). Remove spell checking and Appearance from the menu bar. Persist the default mode and row numbers in the settings table; the default mode stays `plain` so the product rule is unchanged unless the owner opts in, and it applies only to new empty tabs — files keep their format. Row numbers are off by default: plain mode numbers newline-separated lines at each line's first visual row via a per-line mirror, and rich mode numbers each textblock using ProseMirror caret geometry measured in the layout phase before paint (a deferred frame measurement blanked the gutter when a mode switch remounted the editor); numbers are vertically centred on the row and sit in a 40px margin at the edge of the writing surface, leaving a clear gap before the text. Neither enters the document model nor print/PDF. Rich paragraphs lose their inter-paragraph margin so plain and rich rows share the same 1.7 leading; headings keep their own scale. Add a non-passive Ctrl+wheel listener on the editor region (40 px accumulated per 10% step), Ctrl+Tab / Ctrl+Shift+Tab / Ctrl+PageUp / Ctrl+PageDown tab switching, and Ctrl+, for Settings. Make the native window transparent, paint the rounded `.app-shell` with `--radius-window` and `overflow: hidden`, and keep an opaque page background in the browser preview. Blur toolbar selects after a change and release them on any outside pointerdown. Draw the plain-mode caret at the measured selection offset at the rich caret's height instead of the textarea's full line box, and draw checkboxes from the accent tokens with an SVG tick; spelling enable and language live only in the panel, with no second dialog.

**Alternatives:** A separate dialog per settings group (rejected: more clicks for a compact notepad); keeping the Appearance popover and adding sections to it (rejected: the trigger names one section and hides the rest); making rich the default (rejected: contradicts the documented plain-first rule and would change every existing workflow); numbering visual rows in plain mode (rejected: requires measuring every wrapped row; one number per logical line matches how people cite lines); numbering only plain mode (rejected: the setting would look broken in rich mode); document-level CSS counters for rich numbers (rejected: cannot align wrapped blocks without measurement); browser/WebView page zoom for Ctrl+wheel (rejected: not per tab and not persisted with the note); square corners (rejected now that transparency is configured and verified).

**Reason:** One predictable place for application preferences keeps document menus about documents. Persisted writing preferences make the defaults configurable without changing stored notes. Measurement-based gutters stay aligned through wrapping, zoom and theme changes without a second document model. Transparency is what makes rounded window corners safe on Wayland.

**Consequences:** Settings gain two keys (`writing.defaultMode`, `writing.lineNumbers`); no migration is needed because missing values fall back to plain/off. Row-number measurement costs one caret lookup per textblock and is opt-in. The window now depends on a compositing Wayland session for transparent corners; without one the corners can render black. Print/PDF and exports never include row numbers. Ctrl+wheel is handled by the editor, so the WebView page itself does not zoom.

## D-059 — Original app mark, neutral highlights, and real setting switches

**Status:** Accepted (requested by the product owner, 2026-11-26).

**Context:** The owner found the orange highlighting around find matches, the auto-selected find and link fields, inserted links and checkboxes too loud, asked for the settings to read as on/off switches, and picked a stacked-sheet-with-ribbon direction for the icon. The settings panel also had no switch for automatic update checks, and the status bar always showed line/column and word/character counts.

**Decision:** Replace the Lucide `notepad-text` glyph with original artwork — two stacked sheets and a ribbon marker (`src-tauri/icons/linote.svg`, mirrored by `AppMark`) — and drop the earlier bevel recipe; the new mark uses filled shapes, a paper gradient and one drop shadow. Keep accent colour for selection, active tabs and focus, but make find matches a neutral text wash with a stronger active wash and a hairline underline, keep link text in the normal text colour with an underline, and give the find and link fields a neutral focus border and neutral selection wash. Draw every setting as a native checkbox with `role="switch"` beside a monochrome track (no accent fill), including Row numbers, spelling, automatic update checks, and two new status-bar switches: Cursor position and Word and character count, both on by default. Move the automatic update switch out of the Update dialog, which keeps only the result and Check now. Add Clear formatting to the toolbar (it removes character marks but keeps blocks, alignment and lists), put keyboard shortcuts in the formatting tooltips, and group the three typography selects in one capsule. Update `AppMark.test.tsx` to compare the new shapes, layer order and paper gradient instead of the old bevel transforms.

**Alternatives:** Keep the bevelled glyph but recolour it (rejected: the owner chose a different silhouette, not a colour change); keep accent-tinted matches and only mute them (rejected: accent stays for state, and a neutral wash reads as search rather than emphasis); style switches with the accent (rejected: the same loudness the owner asked to remove); a custom listbox for text fields (rejected: the orange was selection and focus, not native popup chrome, and a custom control would lose platform editing behaviour); hide the formatting groups in plain mode (not done: it changes the toolbar's discoverability without being asked); a new settings key for the ribbon colour or icon variant (rejected: the icon is release artwork, not a preference).

**Reason:** Neutral search and link treatment keeps the writing legible while remaining discoverable, and switches make binary preferences read as such. The original mark removes the ISC attribution obligation from the shipped icon and gives the tab strip a silhouette that does not depend on a 24 px Lucide grid.

**Consequences:** Settings gain two keys (`writing.cursorPosition`, `writing.wordCount`), defaulting on when absent. `notepad-text.svg` is deleted; the icon and its test now reference `linote.svg`, and the PNGs are regenerated from it. Clear formatting is a character-mark operation only. The tab-strip mark uses heavier outlines than the packaged vector so it survives 16 px; the drift test compares geometry, not stroke widths. The desktop-entry/taskbar mapping is unchanged, but the taskbar appearance needs a fresh native check with the new artwork.

## D-060 — The window is hidden until the first themed frame

**Status:** Accepted (bug fix requested by the product owner, 2026-11-26).

**Context:** Since the window became transparent for rounded corners, startup on Wayland mapped it before the webview had painted the shell. The page's default light background, the switch to a transparent page, and the appearance loaded from SQLite each produced a whole-window frame, so launch flashed several times before the dark theme settled.

**Decision:** Create the main window hidden (`visible: false`). Load the persisted appearance and write the resolved `data-theme` and accent tokens before the first React render, then reveal the window with `show()` and `setFocus()` from a React effect once the shell is committed. Rust reveals the window after three seconds even if that call never runs, so a frontend failure cannot leave the app invisible. The capability set gains only `core:window:allow-show` and `core:window:allow-set-focus`.

**Alternatives:** Keep the window visible and apply the theme earlier only (rejected: the transparent surface and page background still flashed); make the page background opaque until ready (rejected: the transition itself is the flash, and the corners need transparency); drop transparency and rounded corners (rejected: undoes D-058); wait for `requestAnimationFrame` before showing (rejected: a hidden WebKit view may not tick frames, so the reveal could be delayed indefinitely); a splash screen (rejected: heavier than the problem for a sub-second startup).

**Reason:** One painted, themed surface appears instead of several intermediate frames, and the watchdog keeps the launch failure-safe.

**Consequences:** The window appears after the first commit (typically well under a second) instead of at process start. The frontend needs the two window permissions. The reveal is guarded so it runs once; the Rust timeout is the fallback rather than the normal path.

## D-061 — Notes open from the file manager and the command line

**Status:** Accepted (product owner asked for the remaining notepad gap, 2026-11-27).

**Context:** LiNote could open files only through its own Open dialog, and the binary ignored its arguments. D-052 therefore declared no file association: a desktop entry pointing at LiNote would have launched an empty window. A notepad that cannot be handed a note by a file manager or `linote note.txt` is incomplete.

**Decision:** Accept existing `.txt` and `.md` paths named on the command line. A first launch resolves them against the working directory, canonicalises them (so symlinks and `..` never reach the file commands) and keeps only regular files with a supported extension. They join the session file allowlist and a Rust queue. The frontend drains the queue with `take_pending_opens` once the workspace is ready and again on each `open-paths` event, so a path that arrives while the webview is still loading is not lost. A second launch forwards its arguments through the single-instance plugin, which enqueues them, emits the event and focuses the existing window; it never starts a second window or database. Each path opens exactly like a file chosen in the Open dialog, and an unreadable path is reported by name without discarding the rest of the batch. The package declares `text/plain` for `.txt` and `text/markdown` for `.md` with the `Editor` role and no default rank, so the desktop entry carries `MimeType=` and the user still chooses which application opens their notes.

**Alternatives:** Declare the associations without reading arguments (rejected: the file manager would launch an empty window); pass the path through an environment variable or a temporary file (rejected: argv is the launcher contract, and a queue is simpler than a side channel); let the frontend scan the database for the newest associated file (rejected: ambiguous and racy); one process per opened file (rejected: one database and one window by design); claim the default handler (rejected: the user decides, and a package must not take over `.txt` on install).

**Reason:** The launcher contract is the command line. Queuing in Rust rather than emitting a payload immediately keeps the first launch, a cold second launch and a second launch during startup equally reliable.

**Consequences:** The session allowlist grows by the paths a launcher names, still canonical and extension-checked; sizes and encodings are still rejected by `file_io` with the file named in the message. Packages advertise the two MIME types but no defaults, so `xdg-mime`/KDE associations change only when the user asks for them. A path outside the supported formats is ignored silently by the launcher, which is the same behaviour as dropping such a file on the window.

## D-062 — Extensionless text files open as plain text

**Status:** Accepted (bug reported by the product owner, 2026-11-27).

**Context:** The packages associate LiNote with `text/plain` and `text/markdown`, so KDE offers LiNote for any file it considers text, including a note with no extension (the report came from a desktop file called `Idiums`). The launcher and `file_io` accepted only names ending in `.txt`/`.md`, dropped the argument silently and opened an empty window, so "Open with LiNote" looked broken.

**Decision:** A regular file whose name has no extension is plain text: `format_for_path` returns Txt, `open_paths::collect` queues it, a save goes back to the same name, and the store accepts an external association with format txt. A real but unsupported extension (`.html`, `.png`) is still refused, and Markdown remains the only rich format. A file that has an extension must still match it.

**Alternatives:** Accept every extension as plain text (rejected: `.html` and other formats would round-trip as text and blur the two-format rule); narrow the package association and let the file manager filter by name (rejected: MIME type, not the name, decides what the file manager offers); rename the file to `.txt` (rejected: LiNote must not rename the user's files).

**Reason:** The file manager's contract is the MIME type; the app's check should agree with it. Extensionless is the narrowest change that makes them agree.

**Consequences:** Dotfiles and extensionless notes (`Makefile`, `.bashrc`, `Idiums`) open as plain text and save under the same name. The Open dialog still filters by extension, so extensionless files arrive through the launcher; Save As of such a note suggests `Name.txt`.

## D-063 — The project publishes under the pseudonym Test3ubjectX

**Status:** Accepted (product owner decision, 2026-11-27).

**Context:** Package metadata needs a publisher or maintainer and a copyright line, and the value until now was the repository's own Git identity, documented as a placeholder to replace. The product owner wants to keep the alias and a degree of anonymity rather than publish a legal name and personal address.

**Decision:** Keep `Test3ubjectX <348221983+Test3ubjectX@users.noreply.github.com>` as publisher and maintainer and `Copyright (C) 2026 Test3ubjectX` as the copyright line in `tauri.conf.json`, the DEB `Maintainer` field and the Debian copyright file; the RPM bundler emits no packager or vendor tag, so an RPM carries no publisher. Contact runs through the public repository: issues for ordinary questions and GitHub private vulnerability reporting for security. The noreply address stays because the DEB maintainer field expects an address, but it is not a monitored mailbox, and the documentation says so.

**Alternatives:** Publish a legal name and a personal address (rejected: the owner wants anonymity); remove the address (rejected: it would produce an invalid or empty packaging field); create a project-only mailbox and alias (rejected: a second account to maintain that would still expose a contact channel the owner does not want).

**Reason:** The alias is a consistent public identity, and packaging fields can be satisfied without publishing personal details. The human author remains the copyright holder under GPL-3.0-or-later; the pseudonym is how the project names itself.

**Consequences:** Packages, the release page and the Debian copyright name the alias. A distributor may ask for a contactable maintainer address; the answer points at the repository, and a change later is a metadata edit plus a new release, with earlier releases keeping the old value. No legal name, postal address or personal email is published anywhere in the project.

## D-064 — Release artifacts carry GitHub build provenance

**Status:** Accepted (product owner asked to finish the release, 2026-11-27).

**Context:** `SHA256SUMS` proves a download matches the published text, but not who built the file: whoever can replace a package can replace the checksum. Releases are built by GitHub Actions from a tag in a public repository, so GitHub's Sigstore-backed attestations need no key of ours and no extra service.

**Decision:** The build job requests `id-token: write` and `attestations: write` (the workflow default stays `contents: read`) and runs `actions/attest`, pinned by commit SHA, over the DEB, RPM, AppImage and `install.sh`. Each statement binds the file digest to this repository, workflow and commit. Users check with `gh attestation verify <file> --repo Test3ubjectX/LiNote`; `SHA256SUMS` remains the offline check and the in-app update check is unchanged.

**Alternatives:** GPG-signed checksums (rejected: a long-lived key to store, protect and rotate, and no trust path for a newcomer); a minisign key committed to the repository (rejected: the same key-management problem); no provenance (rejected: it leaves the publisher-authenticity gap the release documentation had to admit); attesting locally built files (not possible: attestations are issued to a workflow run).

**Reason:** It closes the authenticity gap with a short-lived credential the workflow already has, adds nothing to the application, and fails closed: a modified or locally rebuilt file does not verify.

**Consequences:** Provenance exists only for artifacts built by the release workflow in this public repository; a manual offline build has checksums only. Verifying needs `gh` 2.49 or newer and network access to GitHub. Repository settings must permit the job to request those permissions, and the release documentation and README state the command and its limits. No signing key, secret or extra runtime dependency is introduced.

## D-065 — The default text handler is chosen in Settings and verified

**Status:** Accepted (product owner asked for the control, 2026-11-27).

**Context:** D-061 gives the packages editor associations but no default rank, so the desktop offers LiNote without taking a file type from the current editor. The owner wanted to be able to set it without hunting through system settings. Changing the default from an application is unusual: it writes desktop state outside LiNote's own storage, and `xdg-mime` can report success, print warnings, or exit non-zero while still recording the change depending on the desktop.

**Decision:** Settings has a **Default app** group that shows `text/plain` and `text/markdown` separately, with the handler the desktop reports and one **Make LiNote the default** button when either is not LiNote. The Rust `default_app` module runs `xdg-mime default LiNote.desktop text/plain text/markdown` with fixed arguments and no shell, then re-queries both types and returns the observed state; the command's exit status is not trusted as proof. The button is absent when both types already open in LiNote and unavailable, with the reason, when the desktop entry is missing (an AppImage that was never integrated) or `xdg-mime` cannot run. Both packages declare `xdg-utils` as a dependency. The package still ships no default rank and no post-install script.

**Alternatives:** A post-install script that claims the default (rejected: it would take over `.txt` without the user asking, contradicting D-061); only documenting the KDE and GNOME steps (rejected: the owner asked for the control and system settings differ per desktop); writing `mimeapps.list` directly (rejected: the XDG fallback order and desktop-specific caches are `xdg-mime`'s job); a desktop-specific D-Bus or KConfig call (rejected: one implementation would need several backends to cover Fedora, Debian and the desktops they ship).

**Reason:** The XDG utility is the shared contract, and re-reading the association is the only evidence that the desktop recorded the choice. A fixed argument list keeps the command from becoming a general launcher.

**Consequences:** Choosing the default is a user action, never an installation effect, and the UI tells the truth when only one type changed. The control needs `xdg-utils` at runtime; without it the group explains that the default must be set in the desktop's file associations. `text/plain` is broader than Windows Notepad's `.txt`: it includes extensionless notes, logs, configuration files and source files, and the group says so. The association lives in the user's desktop configuration, so uninstalling LiNote leaves it pointing at a missing entry until the desktop or the user changes it.
