# Decisions and ADRs

This file records agreed product decisions and implementation choices. Update it when evidence changes a decision. Related requirements are in [README.md](README.md), [ARCHITECTURE.md](ARCHITECTURE.md), and [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).

## D-001 — Local-first Linux notepad

**Status:** Accepted. **Decision:** LiNote is a lightweight Linux desktop notepad inspired primarily by Windows Notepad. Keep writing central, familiar, and uncluttered; no sidebar or account/cloud dependency. **Reason:** Agreed product direction. **Consequence:** Reject feature growth that makes the app feel like a general knowledge base or word processor without a deliberate ADR.

## D-002 — One window, tabs are notes

**Status:** Accepted. One application window; each tab is one note; `+` creates a blank note. The app restores all tabs from the previous session. A second launch focuses the existing window. Temporary notes persist locally while open. Closing a temporary tab deletes it after a short Undo window; closing a saved tab does not delete its file.

## D-003 — Rich text default with reversible mode switch

**Status:** Accepted; reconciliation policy implemented and tested provisionally (see D-013). New notes start in rich-text mode. Users can switch between rich and plain editing without a destructive document/file conversion. The canonical internal rich document is retained on mode switch; switching back without edits restores it exactly. Plain mode is a deterministic text projection. After edits in plain mode, arbitrary formatting recovery is impossible in ambiguous cases; the implementation preserves all mappable formatting, documents the default behavior for unmappable content, and never claims universal preservation.

## D-004 — External format semantics

**Status:** Accepted. `.linote` is the native lossless format for supported rich structures and carries a format version. TXT stores plain text and cannot encode formatting. Markdown stores its defined syntax subset and may not represent every rich structure. Import creates a canonical document from the chosen format; export produces the format's defined representation. Disclose lossy export and avoid silently overwriting the only rich source. “Use notes as rich or normal text without conversion” applies to editing modes on the internal note; it does not make plain-text file formats capable of carrying rich data.

## D-005 — Local storage and recovery

**Status:** Accepted. Temporary notes and session state are stored internally and autosaved; users can save/open external files. SQLite is the persistence layer, validated in Phase 0 (D-014). Session restoration includes all open tabs and ordering. Autosave failures must be visible and recoverable.

## D-006 — File formats

**Status:** Accepted. First release supports `.txt`, `.md`, and dedicated `.linote`. Codec behavior, unsupported Markdown features, native schema versioning, and migration rules must be documented and tested before release.

## D-007 — Compact customizable UI

**Status:** Accepted. Top tabs; no sidebar; compact toolbar; bottom status bar. Light mode default, dark mode, and follow-system option; custom accent and adjustable editor font/size. Support practical formatting without clutter. See [DESIGN_GUIDELINES.md](DESIGN_GUIDELINES.md).

## D-008 — No application-level note encryption

**Status:** Accepted. Store notes without app-managed encryption in normal local application storage. Use OS account/filesystem permissions and communicate local data location and backup implications. Revisit only via explicit product decision and threat review.

## D-009 — Distribution and update behavior

**Status:** Accepted. First release targets Fedora and Debian with AppImage, RPM, and DEB packages. GitHub Releases is the proposed distribution channel; repository owner and URL are placeholders. Provide a simple verified installation script. Notify users when a new version is available; do not automatically download or install it.

## D-010 — Technology stack

**Status:** Accepted for Phase 0 foundation (was provisional). Tauri 2, Rust, React, TypeScript, Vite, ProseMirror/Tiptap, and SQLite were used to build, test, and launch the application on Fedora 44 x86_64. Tauri 2.12, React 19.3, TypeScript 6.0, Vite 8.3, ProseMirror 1.25, and rusqlite 0.43 are pinned by `package-lock.json` and `Cargo.lock`. **Consequences:** Linux builds depend on WebKitGTK 4.1 and GTK 3 development packages; the Rust toolchain is pinned for reproducibility; Tiptap as the editor UI layer remains to be introduced in Phase 2.

## D-011 — Quality and security

**Status:** Accepted. Code should be modular where it improves clarity, readable, and commented for non-obvious logic. Require strict quality gates, security testing, and documented release checks. See [AGENTS.md](AGENTS.md) and [SECURITY.md](SECURITY.md).

## D-012 — Tauri 2 desktop framework

**Status:** Accepted. **Context:** Phase 0 needed a small Linux desktop shell with a Rust backend, React frontend, local SQLite access, and future native file dialogs. **Alternatives:** Electron (large runtime and memory footprint), a native GTK application (strong integration but slower UI iteration and a smaller contributor pool), and a web-only PWA (no reliable local window/filesystem story). **Reason:** Tauri 2 produced a working window and IPC bridge on Fedora 44 with the installed GTK 3/WebKitGTK 4.1 stack while keeping the frontend in React. **Consequences:** Packaging depends on WebKitGTK 4.1 support in the target distribution; Tauri capabilities must stay minimal; build tooling and WebKit versions become part of the support matrix.

## D-013 — Canonical ProseMirror document with projection reconciliation

**Status:** Accepted provisionally. **Decision:** Keep one canonical ProseMirror document. Plain mode projects leaf blocks to lines and reconciles edits back with line anchors, token anchors inside changed regions, and character alignment between anchors. Unchanged characters keep marks; inserted characters inherit nearest preceding marks in the line, else nearest following, else none; a line takes the block style of its first surviving character; a fully new line is a paragraph; deleting a separator merges with the first style; splitting duplicates the style. **Alternatives:** Replace the document with a plain string while in plain mode (rejected: destructive and loses hidden formatting); keep a second shadow plain document (rejected: two sources of truth and divergence); attempt full rich/plain equivalence (rejected: possible but beyond Phase 0 scope). **Reason:** This satisfies “switching without destructive conversion” while keeping behavior deterministic and testable. **Consequences:** A completely rewritten line loses old marks and becomes a paragraph; inserted list lines are paragraphs; nested lists are unsupported until the schema and tests expand. These limitations are documented in [ARCHITECTURE.md](ARCHITECTURE.md) and must not be presented as perfect preservation.

## D-014 — SQLite through a backend-only store crate

**Status:** Accepted. **Decision:** Use `rusqlite` with the `bundled` SQLite feature inside `crates/linote-store`. The Tauri layer owns a `Mutex<Store>` and exposes typed commands only. Migrations use `PRAGMA user_version`; a newer database is rejected rather than downgraded; input lengths are validated in the store. **Alternatives:** `tauri-plugin-sql` (rejected: it exposes SQL execution to the webview, violating the frontend boundary); `sqlx` (rejected for Phase 0: async runtime overhead and a larger dependency surface); system SQLite linkage (rejected: version drift across Fedora/Debian). **Reason:** Bundled SQLite makes builds and tests independent of the host's SQLite development package while keeping all database access behind typed Rust functions. **Consequences:** Longer first compile and a slightly larger binary; migrations must remain additive and tested; the database file lives in the Tauri app-data directory with `0600` permissions (directory `0700`).

## D-015 — Document model in TypeScript, persisted as a validated JSON envelope

**Status:** Accepted provisionally. **Decision:** ProseMirror owns the canonical in-memory model in the frontend. The `.linote` envelope carries `format`, `formatVersion`, `schemaVersion`, and the ProseMirror JSON. Rust will store this bounded payload in Phase 3 and must validate size/version; it does not interpret marks for editing. **Alternatives:** Duplicate the document model in Rust and TypeScript (rejected: drift and double maintenance); compile a shared model to WebAssembly (deferred: complexity not justified for Phase 0); let Rust own the document model and project plain text (rejected for now: the editor and its schema live in the frontend, and ProseMirror must drive rich editing). **Consequences:** Format validation at the Rust boundary is structural and size-based initially; schema-aware migration remains a frontend codec concern until a proven need moves it. This split must be revisited before external file import is trusted.

## D-016 — ProseMirror core in Phase 0; Tiptap UI deferred

**Status:** Superseded for the production editor by D-025; still accurate for the Phase 0 prototype. **Decision:** Build the Phase 0 document prototype with `prosemirror-model`, `prosemirror-state`, `prosemirror-history`, and `prosemirror-transform` directly, without a Tiptap editor instance. **Reason:** It validates the schema, transactions, marks, serialization, and reconciliation without a browser editor UI or DOM-heavy test setup; Tiptap wraps the same ProseMirror document model. **Consequences:** Phase 2 must introduce Tiptap (or justify staying on raw ProseMirror) for the actual editor surface and keyboard behavior. The existing schema and reconciliation tests remain the regression baseline.

## D-017 — Test boundaries for Phase 0

**Status:** Accepted. **Decision:** Vitest/jsdom covers the document model, typed backend wrapper, and React shell; Cargo tests cover the SQLite store and persistence; Playwright runs the Vite production preview in Chromium for browser-level smoke tests; the native window is manually smoke-tested. **Alternatives:** Playwright with `tauri-driver`/WebKitWebDriver (deferred: not installed and adds system-level WebDriver dependencies), or no browser E2E at all (rejected: mode switching deserves an integration check). **Reason:** This gives deterministic, offline tests at each boundary without pretending browser tests exercise the Tauri window. **Consequences:** Native window interaction, IPC under WebKit, and OS dialogs remain manual/Phase 5+ automation work. CI must install the Playwright Chromium build or use the cached revision.

## D-018 — Initial support matrix

**Status:** Provisional. **Decision:** The validated development target for Phase 0 is Fedora Linux 44 (KDE Plasma), x86_64, with GTK 3.24.52, WebKitGTK 4.1 (2.54.2), Node 24.22.3, npm 11.19.1, and Rust 1.100.0. Debian is a first-release target but was not exercised in Phase 0; Debian 13 or a release that provides `libwebkit2gtk-4.1-dev` is the expected baseline. AppImage, RPM, and DEB artifacts are not built in Phase 0. **Alternatives:** Claiming Fedora and Debian parity without evidence (rejected). **Reason:** The available machine only represents Fedora. **Consequences:** Phase 6/7 must validate Debian, package formats, clean installs, upgrades, and uninstalls before the release checklist can pass. The original Phase 0 discovery gate for both distro families is explicitly deferred, not silently completed.

## D-019 — Phase plan re-scoped around the application shell

**Status:** Accepted. **Context:** Phase 0 delivered the repository, toolchain, capability baseline, database layer, and document prototype. The Phase 1 brief defines this phase as the design system and main application interface, while the existing plan's Phase 1 described repository-foundation leftovers. **Decision:** Phase 1 is now **Design system and main application shell**. The remaining repository-foundation items (CI, dependency policy, logging policy, fresh-checkout proof, capability review) are completed as part of Phase 1 rather than kept as a separate phase. Later phase numbers and content (editor, persistence, files/settings, polish, hardening, release) are unchanged. **Alternatives:** Keep a separate repository-foundation phase and delay the interface (rejected: duplicates Phase 0 work and the brief explicitly assigns the shell to Phase 1); silently discard the leftover items (rejected). **Consequences:** Phase 2 starts from a finished shell and design system; CI and policy documents are now part of the Phase 1 gate.

## D-020 — CSS custom-property design system with plain CSS

**Status:** Accepted. **Decision:** Centralise colour, spacing, corner, typography, control-size, motion, focus, and layering values in `src/ui/styles/tokens.css`; build components with semantic class names and plain CSS. No UI framework or CSS-in-JS runtime is introduced. **Alternatives:** Tailwind (fast to write but adds tooling and utility noise for a small interface), CSS-in-JS (runtime cost and another dependency), a component library such as MUI (visual identity and bundle size are wrong for a lightweight notepad). **Reason:** A small hand-built system keeps the bundle lean, keeps themes inspectable in WebKit, and avoids locking the interface into a third-party look. **Consequences:** Token discipline and component-level styles are a review responsibility; future settings such as editor font/size can be exposed as additional custom properties.

## D-021 — Appearance preferences behind a replaceable settings service

**Status:** Accepted provisionally. **Decision:** Store `{mode, accent, customAccent}` under `linote.appearance.v1` through a `SettingsStorage` adapter implemented with `localStorage` and an in-memory fallback. `ThemeProvider` is the only consumer of persistence; components use a narrow context. **Alternatives:** Store settings in SQLite immediately (rejected: Phase 3/4 owns the settings schema and database lifecycle), no persistence (rejected: themes must survive restarts), OS theme API only (rejected: LiNote has its own light/dark override). **Reason:** It delivers the required light/dark/system modes and accent persistence without premature database migration work. **Consequences:** Preferences live in WebKit storage rather than the application database and are lost if site data is cleared; Phase 4 must migrate them into the settings table and preserve defaults. Invalid or blocked storage must never block the UI, which the current service enforces.

## D-022 — Lucide as the single icon system

**Status:** Accepted. **Decision:** Use `lucide-react` for interface icons. **Alternatives:** Hand-rolled SVGs (more maintenance and easier to drift), mixing native GTK icons with web icons (inconsistent rendering), another icon package (no advantage). **Reason:** One consistent 24px-grid stroke style, tree-shaken imports, accessible-by-default SVG output with `aria-hidden` where icons are decorative, and an ISC licence. It has no runtime network behaviour or telemetry. **Consequences:** Icons remain a direct dependency and must follow the dependency policy; icon-only controls still require explicit `aria-label` and tooltip text, which the shared `IconButton` enforces.

## D-023 — CI and written dependency/logging policy

**Status:** Accepted. **Decision:** Add a GitHub Actions workflow with two jobs: frontend (npm ci, typecheck, lint, format check, unit tests, production build) and Rust (Tauri Linux dependencies, pinned Rust 1.100.0, frontend bundle required by `generate_context!`, fmt, Clippy with `-D warnings`, Cargo tests). Playwright stays a local/pre-release check because it needs a browser and does not exercise the native window. Document dependency and logging rules in [DEPENDENCY_POLICY.md](DEPENDENCY_POLICY.md) and [LOGGING.md](LOGGING.md). **Alternatives:** No CI until later (rejected: every gate already exists), a single oversized job (rejected: slower feedback and duplicated failure reporting), running Playwright in CI now (deferred: it adds browser provisioning without covering the Tauri window). **Consequences:** The Rust job builds the frontend twice across jobs; this is the cost of compiling `tauri::generate_context!` from a clean checkout. Native and Playwright coverage remain manual/pre-release until Phase 5/6.

## D-024 — Phase 0 prototype preserved behind a lazy developer route

**Status:** Accepted. **Decision:** Keep the Phase 0 harness at `#/prototype`, loaded with `React.lazy`, and keep it out of the production shell and initial bundle. **Alternatives:** Delete the harness (rejected: loses regression tooling and the SQLite/model demos), add it as a developer panel inside the shell (rejected: violates the "editor is the centrepiece" constraint), ship a separate package (unnecessary). **Reason:** It preserves the validated ProseMirror and database work without compromising the Phase 1 interface or performance. **Consequences:** The harness has its own scoped CSS and is reachable by URL, not by a production menu. Playwright keeps regression tests for both its rendering and its mode reconciliation.


## D-025 — Raw ProseMirror for the production editor

**Status:** Accepted. **Context:** Phase 2 needed a real editor surface on top of the already-validated custom schema, reconciliation engine, and `.linote` model. **Decision:** Use ProseMirror directly (`prosemirror-view`, `prosemirror-commands`, `prosemirror-keymap`, `prosemirror-schema-list`) with a small React mount, rather than Tiptap. **Alternatives:** Tiptap (convenient extension/commands ecosystem, but its default schema uses different node names and would require custom extensions or a schema rewrite; extra dependency/version surface; the reconciliation engine is coupled to the exact schema); a contenteditable implementation without ProseMirror (rejected: would duplicate the validated transaction model and risk destructive behavior). **Reason:** Direct PM keeps one canonical schema, gives precise control over marks/block attrs/selection, and preserves every Phase 0 regression test without translation. The total adapter is small and testable. **Consequences:** LiNote owns keymaps, commands, toolbar state derivation, and link validation explicitly. Tiptap remains an option only if the editor UI grows enough to justify migrating the schema. No new editor framework dependency is present.

## D-026 — Production schema version 2

**Status:** Accepted. **Decision:** Extend the canonical schema to include strikethrough, highlight, font family, font size, and paragraph/heading/list-item alignment, while keeping flat lists and excluding nested lists, blockquotes, tables, images, and hard breaks. New documents use `schemaVersion: 2`; `schemaVersion: 1` is still parsed with schema defaults; unknown versions are rejected. **Alternatives:** Add every node the editor can support (rejected: untested scope and plain-projection complexity); keep schema v1 and overload attributes (rejected: no honest version boundary); introduce an editor-specific format (rejected: violates the single canonical model). **Reason:** These are the product's agreed formatting capabilities and can be reconciled, serialized, and tested deterministically. **Consequences:** Phase 3 persistence must store schema version and reject/upgrade unknown versions; future nodes must extend projection/reconciliation tests before being accepted.

## D-027 — Editor state ownership and plain-mode integration

**Status:** Accepted. **Decision:** The canonical document lives in a per-tab ProseMirror `EditorState` owned by `useWorkspace`. The rich view mirrors that state; plain mode holds a draft projection and reconciles only when switching back to rich. A mode switch with no edits creates no transaction and no history entry. Editor mode, dirty state, zoom, selection, and history are session/view state, never document metadata. **Alternatives:** Reconcile on every plain keystroke (rejected: unnecessary full-document reconstruction and expensive); keep a second plain editor state as a parallel truth (rejected: divergence); persist mode in the document (rejected: view state). **Reason:** It satisfies the non-destructive mode-switch requirement and keeps plain editing responsive. **Consequences:** Phase 3 replaced the volatile draft with explicit flush/autosave; autosave reconciliation is excluded from rich undo history, so a draft committed by autosave cannot be undone as a mode-switch edit.

## D-028 — Undo/redo strategy

**Status:** Accepted. **Decision:** Use ProseMirror history per tab for rich editing and reconciliation. Plain mode uses the textarea's native undo for the draft; rich menu/keyboard history is disabled while plain. Reconciliation is one whole-document transaction, so one undo reverts it. Mode switches with no edits add no history. **Alternatives:** A custom unified history across rich and plain (rejected: complex and error-prone without persistence); undo reconciliation keystroke-by-keystroke (rejected: destroys the cheap mode-switch model). **Reason:** Predictable, safe history with no malformed documents. **Consequences:** Undo after reconciliation keeps rich mode; the plain draft is not recreated. Switching modes is not itself undoable. This limitation is documented in the architecture and README.

## D-029 — Link and content safety policy

**Status:** Accepted. **Decision:** Accept only absolute `http`, `https`, and `mailto` links. Validate in the schema parser (pasted links), the link dialog, and `assertDocumentSafe` during `.linote` parsing. Intercept link clicks in the editor so the webview never navigates. Continue escaping the Phase 0 HTML preview. **Alternatives:** Allow any URL and rely on the webview (rejected: `javascript:`/`data:` risk); strip all links (rejected: product feature); raw HTML rendering (rejected: injection surface). **Reason:** Links are the only executable content in the model. **Consequences:** Relative/local links are unsupported in Phase 2; future file-relative links need an explicit policy. Imported documents with unsafe links are rejected rather than silently repaired.

## D-030 — Statistics and zoom conventions

**Status:** Accepted. **Decision:** Lines are text blocks, not soft-wrapped rows; line/column and character counts are 1-based/Unicode code points; selection uses the head; words are Unicode letter/number runs with internal apostrophes; characters include spaces and newlines. Zoom is per-tab, 50–200% in 10% steps, CSS-scaled on the editor surface only, and separate from font-size marks. **Alternatives:** UTF-16 counts (rejected as user-facing; documented only as an implementation detail); visual-row line counts (rejected: expensive and unstable); scaling the entire shell (rejected: breaks desktop layout). **Reason:** Predictable values that match user expectations and remain cheap to compute. **Consequences:** Soft-wrapped lines are not counted as separate lines; the word rule treats hyphenated terms as multiple words. `zoom` support must be verified in WebKitGTK; Chromium was verified in Phase 2.

## D-031 — In-memory tab sessions for Phase 2

**Status:** Superseded by D-032/D-033 in Phase 3. **Decision:** Keep one in-memory `EditorSession` per Phase 1 placeholder tab so switching tabs does not lose edits or history. This is not persistence: no database write, restore, autosave, or tab lifecycle. **Alternatives:** One shared document across tabs (rejected: misleading content loss); persist notes early (rejected: Phase 3 scope); disable tabs entirely (rejected: regresses the shell). **Reason:** It integrates the production editor with the existing shell safely while leaving the persistent model to Phase 3. **Consequences:** Closing/reloading loses content; Phase 3 must replace `useWorkspace` storage with the session repository and define autosave/flush behavior, including pending plain drafts.


## D-032 — SQLite notes, workspace, settings, and retention schema

**Status:** Accepted. **Decision:** Extend `linote-store` to schema version 2 with `notes`, `workspace_tabs`, single-row `workspace_state`, `pending_closes`, and `settings`. Notes and tabs are separate tables so tab order/view state can change without rewriting documents; foreign keys cascade tab/view/retention rows. `pending_closes` references the retained note rather than copying its document. Migrations run one version per transaction and update `user_version` inside that transaction. **Alternatives:** One JSON workspace blob (rejected: coarse writes and corruption risk); storing only a flattened document (rejected); separate database per note (rejected: lifecycle complexity); replacing the Phase 0 migration (rejected: existing databases). **Reason:** Normalised tables match the access patterns, keep document writes independent from ordering, and preserve the SQLite authority boundary. **Consequences:** Phase 4 file-associated notes can use `is_temporary=0`/path metadata via a later migration; schema changes require numbered migrations and tests.

## D-033 — Autosave at 500 ms with serialized writes and revision checks

**Status:** Accepted. **Decision:** Debounce document edits for 500 ms (`AUTOSAVE_DEBOUNCE_MS`), serialise saves per note through a promise chain, and use a monotonically increasing `notes.revision` with `UPDATE ... WHERE revision = expected`. View-only changes use a 1 s debounce. Tab switches, close, mode switches, rename, and shutdown flush explicitly. **Alternatives:** Write every transaction (rejected: excessive I/O); fire-and-forget debounce without ordering (rejected: stale overwrite risk); last-write-wins without revisions (rejected: silent data loss); a global autosave timer (rejected: one slow save would block unrelated notes). **Reason:** It bounds writes while protecting newer content from a slower older save. **Consequences:** A conflict is surfaced as save error rather than overwritten; callers must retry/reload in a future recovery UI. Timers and in-flight chains are not persisted, so a killed process falls back to the last committed revision.

## D-034 — Five-second close retention with LIFO Undo

**Status:** Accepted. **Decision:** Closing temporary notes removes tabs but keeps notes and a `pending_closes` record for 5,000 ms (`CLOSE_RETENTION_MS`). The record stores original position, cursor/selection, and scroll. Closing flushes first; Undo restores the note at its position and makes it active. Multiple closes form a last-closed-first stack. Expiry is enforced by SQLite timestamps and cleanup at startup/operations/timer, not only by a frontend timer. **Alternatives:** Delete immediately (rejected: no Undo); require confirmation (rejected by product brief); in-memory only (rejected: crash during the window would lose recoverability); arbitrarily long retention (rejected: unbounded private data). **Reason:** Familiar, low-friction close behavior with bounded storage. **Consequences:** Expired notes are deleted; closing the final tab leaves the empty shell; the toast is non-blocking and keyboard accessible.

## D-035 — Recovery via transactions plus conservative workspace repair

**Status:** Accepted. **Decision:** Rely on SQLite transactions for committed close/undo/reorder/save operations; on startup expire stale retention, repair the active reference, and drop workspace references to documents the frontend cannot parse while retaining the note rows. Show a recovery warning. **Alternatives:** A duplicate checkpoint copy of every note (rejected: unnecessary write amplification); delete malformed notes automatically (rejected: silent data loss); restore a whole older workspace snapshot (rejected: loses newer valid notes). **Reason:** It preserves every recoverable byte while keeping the visible workspace valid. **Consequences:** Orphan/malformed notes may remain in the database; a future recovery/export UI should expose them. There is no second source of truth.

## D-036 — App-wide appearance migration from local storage

**Status:** Accepted. **Decision:** Before the first React render, load `settings.appearance` from SQLite. If absent, validate the Phase 1 `linote.appearance.v1` local value, write it to SQLite, and return it. Existing SQLite values always take precedence; local storage remains a mirror/fallback. **Alternatives:** Keep local storage as authority (rejected: not database-backed); import every startup (rejected: stale overrides); discard Phase 1 values (rejected: user preference loss); block the UI until settings load (rejected: avoid flash instead by awaiting before render). **Reason:** One-time migration with no preference loss and no repeated stale import. **Consequences:** Clearing the database can re-import the local mirror; that is an explicit fallback. Invalid values fall back per field.

## D-037 — Single instance and shutdown exit through typed commands

**Status:** Accepted. **Decision:** Use `tauri-plugin-single-instance` to focus the existing `main` window on a second launch. Intercept `onCloseRequested`, flush autosaves/view/active state with a 2 s timeout, then invoke a typed `exit_app` command. **Alternatives:** Allow multiple independent workspaces (rejected: second DB writers and confusing state); use shell/kill permissions (rejected); rely on autosave alone at close (rejected: last 500 ms could be lost). **Reason:** One authoritative process/session with a best-effort clean shutdown while crash recovery still covers abnormal termination. **Consequences:** Native close behavior cannot be fully automated in this environment; the flush service and plugin process count are tested, and the close callback is documented as best-effort. No extra capabilities are granted.

## D-038 — localStorage preview repository for browser/E2E work

**Status:** Accepted provisionally. **Decision:** When Tauri IPC is unavailable, `WorkspaceRepository` uses a localStorage implementation mirroring the SQLite semantics (notes, tabs, active, settings, retention). It is used by Vite preview, component tests, and Playwright; the native app always uses SQLite. **Alternatives:** Make the browser preview read-only (rejected: loses full flow testing); mock every call in E2E (rejected: brittle); run a native webdriver in CI (deferred). **Reason:** It lets the real UI/tab/autosave/restore code be tested without pretending Playwright exercises the native window. **Consequences:** Two implementations of the repository contract must stay aligned; Rust remains authoritative and the preview is clearly documented as a development fallback.
