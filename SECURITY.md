# Security Requirements

Security is part of the release gate. The proposed threat model is a desktop app that edits untrusted local files and stores notes locally. LiNote does not provide encryption by default; local protection relies on operating-system user account and filesystem controls (decision D-008 in [DECISIONS.md](DECISIONS.md)).

## Assets and trust boundaries

**Assets:** note contents, session state, local database, saved files, settings, release artifacts, update metadata, and user privacy.

**Trust boundaries:** imported TXT/Markdown files; web-rendered editor content; frontend-to-Rust Tauri calls; SQLite; filesystem paths and symlinks; native file dialogs; local backup archives and staging; system Hunspell dictionaries; print/PDF output; package/install scripts; GitHub release metadata and downloads; build dependencies and CI secrets.

**Threat actors/events:** malicious crafted file, malformed or oversized document, compromised dependency or release account, local unprivileged process, path traversal, accidental data loss, injection through rendered links/content, and misleading update metadata.

## Implemented controls (Phases 0–6)

The project implements a narrow subset of these controls and must not be treated as a release-ready security review:

- Tauri capability allowlist is `core:default` plus window-management permissions added for the app-drawn title bar (minimise, toggle-maximise, is-maximised, close, start-dragging, internal toggle-maximize, start-resize-dragging). There is no shell, unrestricted filesystem, network, or SQL command. Phases 1–4 added no permissions. Native file dialogs are called from Rust through `tauri-plugin-dialog`; its frontend commands are not exposed by the capability set.
- The window CSP restricts scripts/styles to the app and permits IPC plus the Vite dev websocket only.
- Frontend IPC goes through one typed wrapper. Commands accept typed values, never SQL or arbitrary paths, and validate label/value bounds in the store.
- SQLite uses parameterized statements, WAL, foreign keys, a busy timeout, and `PRAGMA user_version` migrations. A newer schema is rejected. The database lives in the Tauri app-data directory with directory mode `0700` and database file mode `0600` on Unix.
- The Phase 0 harness renders note-model HTML with escaping and drops unsafe link protocols (`javascript:` etc.).
- The Phase 2 editor renders content through ProseMirror DOM construction, not raw HTML injection. Links are limited to absolute `http`, `https`, and `mailto`; unsafe links are rejected at paste parsing, the link dialog, Markdown import, and internal document validation. In-editor link clicks are intercepted so the webview never navigates. Raw HTML in imported Markdown is imported as literal text and never rendered.
- Document parsing rejects unknown schema versions, unsafe link schemes, invalid colours, font sizes/families, alignment, and heading levels. Reconciliation self-checks that the edited plain text is reproduced exactly.
- Highlight marks compute a theme-independent readable foreground, preventing low-contrast text over pale or dark highlights.
- The Phase 1/2 interface makes no network calls and stores no note content. Its only persisted frontend state is the appearance preference (`mode`, `accent`, `customAccent`) under `linote.appearance.v1`; it contains no note text, paths, or identifiers. Editor content is memory-only in Phase 2.
- Persisted notes live only in LiNote's SQLite database. Rust validates note IDs (UUID), titles, modes, document envelopes (format/format version/schema version/size), external paths/formats/fingerprints, setting keys/values, and retention operations. All statements are parameterized; related writes (note + tab + active state, close + retention, undo, reorder, association) are transactional.
- External files are read and written only by Rust commands. Paths must be absolute, at most 4096 bytes, free of NUL and `..`, and end in `.txt` or `.md`; final-component symbolic links are rejected. A command succeeds only for a path selected in a native dialog this session or associated with a stored note at startup, so the IPC surface cannot address arbitrary files. Files are limited to 10 MiB (32 MiB stored envelope), must be valid UTF-8 (UTF-8 BOM allowed; UTF-16 rejected), and writes use a same-directory temporary file plus rename with existing permissions preserved. Read-only files and full disks are rejected with stable error codes.
- The external conflict check combines size, modification time, and an FNV-1a content hash. A changed or deleted file can never be overwritten silently: the UI requires Reload/Overwrite/Cancel or Save As. Successful metadata recording happens only after a successful write.
- Markdown import uses `markdown-it` with `html: false`, no linkify, a 50-level nesting bound, and a 100,000-block limit. Dangerous `javascript:`, `data:`, `vbscript:`, and `file:` destinations reject the import; other relative/unsupported links are rejected by the schema link validator.
- File dialogs, file reads, and file writes run off the UI thread. The frontend receives only validated text and metadata, never a file descriptor.
- The production CSP allows only same-origin scripts, `ipc:`/same-origin connections and inline styles; it denies object/embed, frames, form submissions and base-uri changes. Dev-only origins are confined to `devCsp` (D-045).
- Backend errors are mapped to non-technical user-facing text (`StoreError::user_message`), and the frontend preserves string rejections instead of discarding them; a failed workspace load is shown as an alert, never as an empty workspace (D-046).
- Spell checking is offline. The Rust service reads Hunspell `.aff`/`.dic` files only from fixed system directories, validates language identifiers, and accepts bounded batches (10,000 words, 200 bytes each). Only candidate words cross IPC; document text is never sent over the network or logged. Search/spell highlights are decorations and never modify content or history.
- Printing renders a print-only DOM through the existing escaping renderer; no raw imported HTML is injected. PDF targets come from a native dialog, are absolute `.pdf` paths without `..`, reject symlinks/read-only targets, and are written to a temporary file before rename. Export does not alter the document or its TXT/Markdown association.
- Backups are ZIP archives with exactly `manifest.json` and `linote.db`. Backup/PDF paths are only accepted after selection in the corresponding native dialog this session. Restore never extracts to entry-derived paths; it stages into a private temp directory, rejects directories, symlinks, duplicates, unknown entries, oversized entries/archives, invalid manifests, bad checksums, unsupported format versions, and newer database schemas. SQLite integrity is checked before and after replacement. A `0600` pre-restore safety copy and a `restore.pending` marker support rollback and interrupted-restore recovery. Backups are not encrypted (out of scope).
- Print/backup commands run off the UI thread. Backup creation holds the store lock only for the consistent SQLite snapshot and archive generation; expandable archive entries are bounded and streamed.
- Foreign keys prevent orphan workspace/retention records; migration failures roll back atomically and newer schemas are rejected. A malformed note document is removed from the visible workspace with a warning while its database row is retained rather than silently deleted.
- The database and WAL/SHM files are restricted to `0600` inside a `0700` app-data directory. The frontend receives no database path for SQL/file operations and cannot issue SQL.
- Close-retention records contain a note reference rather than a duplicate document. Expired records and unopened notes are cleaned transactionally at startup and during normal operation.
- Single-instance behavior uses the Tauri plugin; a second process exits without opening a second database/workspace. The shutdown path flushes through typed commands and adds no shell/filesystem capability.
- No note content is logged. The editor/persistence layer adds no Tauri permissions; the allowlist stays limited to core APIs and window management.
- Icon-only controls require an accessible label and tooltip; the shared control components enforce this. Menus and tabs use explicit ARIA state and keyboard handling.
- `lucide-react` was reviewed under the dependency policy: one tree-shaken icon library, no runtime network behaviour, no telemetry, ISC licence.
- CI uses read-only repository permissions and no secrets. The workflow has not yet run on GitHub because no remote is configured.
- `npm audit --audit-level=high` reported 0 vulnerabilities on 2026-11-25. Rust dependency auditing (`cargo audit`/`cargo deny`), license review, fuzzing, and native-window authorization tests are not yet run; they remain Phase 6 work.

## Required controls

- Use a strict Tauri capability allowlist. Expose typed commands only; validate every argument and enforce size/path constraints in Rust. Do not enable arbitrary shell, unrestricted filesystem, or remote-content execution.
- Keep remote web content out of privileged webview contexts. Apply a restrictive Content Security Policy, avoid unsafe HTML rendering, sanitize allowed links, and open external URLs only through explicit user action and OS URL handler.
- Treat all imported content as untrusted. Bound file size, nesting/depth, node count, image/attachment support if added, and parsing time. Reject malformed structures safely with a recoverable user-facing error.
- Use parameterized SQL, transactions, least-privilege file permissions, schema validation, and tested migrations. Avoid logging note bodies, sensitive paths, or full imported content.
- Use safe path handling and atomic writes for exports where feasible. Prevent path traversal, symlink surprises, extension confusion, and unintended overwrite. Require user selection for file operations.
- Preserve recoverable data around migration, autosave, and close/Undo. Do not silently replace corrupt databases or discard canonical content after a failed write.
- Pin and review dependencies; run Rust and frontend dependency audits, static analysis, secret scanning, and license review in CI and before release. Triage findings and document exceptions.
- Protect CI/release credentials with least privilege and short-lived credentials where supported. Never store signing keys in the repository. Publish checksums and, where available, signed provenance/artifacts.
- Update checking must use TLS, fixed/validated origin, strict response schema and version parsing, timeouts, and minimal metadata. Notify only; never auto-download or install. A verified installation script must pin expected project/release origin, verify checksum/signature before installation, explain actions, and avoid piping unchecked network content to a shell.

## Data handling

Notes are local and unencrypted by product decision. Store them in the platform-appropriate user data directory with restrictive permissions where available. Minimize telemetry (initial release should have none unless separately decided), network calls, and retained metadata. Provide a clear way to back up/export notes and document that closing temporary tabs deletes their internal notes after Undo expires.

## Phase 6 audit

The full audit — configuration, IPC validation, filesystem, imported content, database, privacy, dependency advisories and accepted residual risks — is in [SECURITY_AUDIT.md](SECURITY_AUDIT.md). `cargo audit` and `npm audit` are clean of known vulnerabilities; the remaining Rust entries are unmaintained/unsound advisories in Tauri's GTK/D-Bus stack with no reachable path in LiNote's usage.

## Verification plan

- Unit and property tests for serializers, parsers, plain projection/reconciliation, path validation, SQL repository, migration, and close/Undo lifecycle.
- Component tests for theme resolution, appearance persistence, menu/tab semantics, and disabled-state honesty; Playwright checks the shell, editor, plain-mode round trips, link rejection, and prototype in Chromium.
- Model tests cover unsafe link rejection, invalid schema attributes, serialization versions, and the 5,000-word reconciliation path.
- Rust tests cover migrations (including failed rollback from Phase 3), revision conflict rejection, FK/cascade behavior, retention expiry, workspace repair, settings validation, external association persistence, and reopen persistence. `file_io` tests cover UTF-8/BOM/CRLF, invalid UTF-8/UTF-16, size and path limits, traversal, symlinks, read-only files, atomic writes, conflict/deletion handling, and temporary-file cleanup.
- Controller tests cover autosave failure visibility, flush-before-close, plain-draft reconciliation, restart restoration, malformed workspace recovery, Open/Import/Save/Save As, already-open files, cancelled dialogs, missing/conflicted files, reload confirmation, failed writes, typing during a save, and repeated saves.
- Spell tests cover unavailable dictionaries, language validation, suggestions, ignore/personal words, link/URL filtering, and decoration-only integration. Backup tests cover traversal/symlink/duplicate entries, corrupt archives, checksums, unsupported versions, integrity failure, failed-restore rollback, safety-copy recovery, and reopen persistence.
- Fuzz malformed internal documents, Markdown, backups, and large text inputs; test resource limits and recovery. Fuzzing remains Phase 6 work.
- Test Tauri command authorization and ensure untrusted content cannot invoke privileged operations.
- Run dependency, static, secret, and license scans; inspect transitive dependencies and generated package permissions.
- Test upgrade/downgrade and interrupted migration against copied fixtures; preserve evidence and recovery procedure.
- Review release workflow, checksums/signatures, installation script, update-origin validation, and package install/remove behavior.
- Track findings with severity, owner, fix, and verification. First release requires no unresolved critical/high findings; medium findings need documented disposition.

Report suspected vulnerabilities privately to the repository security contact once configured; do not publish exploit details before a fix is available. Repository/contact URL remains a placeholder until confirmed.

