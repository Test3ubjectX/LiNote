# Security Audit

Scope: the whole application — Tauri configuration and
capabilities, the IPC command surface, filesystem and backup handling, imported
document content, SQLite, spell checking, printing/PDF, and the dependency graph.

Status legend: **Fixed** — changed with a regression test or a verified
configuration; **Accepted** — evaluated, not changed, with the reasoning recorded;
**Verified** — reviewed and confirmed sound, no change needed.

## 1. Tauri configuration and capabilities

| Item | Status | Detail |
|---|---|---|
| Capability allowlist | Verified | `src-tauri/capabilities/default.json` remains exactly `["core:default"]`. No dialog, fs, shell or http plugin command is exposed to the webview. |
| Native dialogs | Verified | Open/Save/PDF/backup dialogs are invoked from Rust commands only. The frontend never receives a handle, only a validated path. |
| IPC surface | Verified | 40 commands; each takes typed arguments and re-validates them in Rust. No command accepts SQL. |
| Content Security Policy | **Fixed** | The production CSP allowed `ws://localhost:1420` and `asset:`/`http://asset.localhost`, and had no `object-src`/`base-uri`/`frame-src`/`form-action`. It now restricts production to `script-src 'self'`, `img-src 'none'` (the app renders no images), `font-src 'self'`, `connect-src 'self' ipc: http://ipc.localhost`, and denies objects, frames, base-uri and form submissions. The dev-only origin and `unsafe-eval` moved to `devCsp`. Verified by launching the release binary: IPC works and the UI renders. |
| `style-src 'unsafe-inline'` | Accepted | Required by ProseMirror inline style attributes (alignment, colours) and the accent CSS variables. Scripts remain nonce/self-restricted, so this does not permit script injection. |
| External URL navigation | Verified | Anchor clicks are intercepted in the editor and never navigate the webview; links are only edited through the link dialog, whose hrefs are scheme-checked. |
| Single instance | Verified | Plugin focuses/unminimises the existing window; a second process exits without opening a second database. Verified at process level (see NATIVE_VERIFICATION.md); visual focus raise is unverified because no input tooling exists in this environment. |

## 2. IPC input validation

| Item | Status | Detail |
|---|---|---|
| Document payloads | Verified | Rejected above 32 MiB; envelope format/version/schema validated. |
| Titles | Verified | Trimmed, non-empty, ≤ 200 bytes. |
| Note identifiers | Verified | Must parse as a UUID before any SQL. Property-tested with arbitrary strings. |
| Settings | Verified | Key ≤ 80 bytes of `[A-Za-z0-9._-]`, value ≤ 16 KiB. Property-tested. |
| External paths | Verified | Absolute, ≤ 4096 bytes, no NUL, no `..`; extension must match the chosen format. |
| Spell batches | Verified | ≤ 10,000 words per call, ≤ 200 bytes per word; frontend chunks at 2,000. |
| Reorder/close arrays | Verified | Identifiers are validated; arrays are bounded by the number of open tabs in practice. A hostile renderer could still send a huge array, but it can only be reached if script execution is already achieved, which the CSP prevents. |
| Error text | **Fixed** | Raw `rusqlite` errors (including column names) were returned to the UI. `StoreError::user_message()` now maps every variant to user-facing text; internal SQL detail never reaches the interface or a log. |

## 3. Filesystem

| Item | Status | Detail |
|---|---|---|
| Dialog-selected allowlist | Verified | `file_read`, `file_stat`, `file_write`, `pdf_export`, `backup_create/validate/restore` require a path chosen through the corresponding Rust dialog this session (or an association loaded from SQLite). |
| Path traversal | Verified | `..`, relative paths and NUL rejected before use. |
| Final-component symlinks | Verified | Rejected for external files, PDF targets and backups. |
| Parent-directory symlinks | Accepted | Not separately resolved. The path comes from an OS dialog, the temp file is created in the same resolved directory as the target, and the final component is checked with `symlink_metadata`, so a parent symlink only relocates the user's own chosen file. Resolving parents would also reject legitimate setups (`/home` on a separate volume, FUSE mounts) and cannot be made race-free with `rename`. Documented in SECURITY.md and D-045. |
| Atomic writes | Verified | Temporary file in the destination directory, `sync_all`, then `rename`. Failures remove the temporary file. |
| Permissions | Verified | App data dir `0700`; database, WAL/SHM, backups and PDFs `0600`. |
| Backup extraction | Verified | Entry names are never used as paths. Exactly two entries (`manifest.json`, `linote.db`) are accepted; directories, symlinks, duplicates, unknown names and oversized entries/archives are rejected. Extraction writes only to a private `tempfile` directory created under app data. |
| Backup archive library | **Fixed** | `zip` 2.6.1 carried six advisories including a critical symlink-extraction issue, all patched in 9.x. Upgraded to 9.8.2. LiNote never called the affected `extract()` helpers, but the upgrade removes the advisories entirely; the only API change was a `Result` from `entry.name()`. |
| Restore rollback | Verified | `linote.db.pre-restore` safety copy plus `restore.pending` marker; interrupted restores recover from the safety copy when the live database is missing or corrupt (four new tests). |
| Backup/PDF target readability | **Fixed** | Read-only backup/PDF targets and directory targets are rejected before writing. |

## 4. Imported document content

| Item | Status | Detail |
|---|---|---|
| Markdown parsing | Verified | `markdown-it` with raw HTML disabled; the canonical model has no raw-HTML node. Images are converted to alt text and never fetched. |
| Dangerous link schemes | Verified | `javascript:`, `data:`, `vbscript:` and `file:` are rejected at import; property test added. |
| Renderer escaping | Verified | The preview and print renderers escape all text; only known marks become tags. |
| Large/deep input | Verified | 10 MiB file limit, 100,000-block limit, markdown-it nesting limit. |
| Invalid canonical documents | Verified | Store rejects malformed envelopes; the workspace drops an unparseable note with a visible per-tab warning instead of failing the whole workspace (verified natively). |

## 5. Database and integrity

| Item | Status | Detail |
|---|---|---|
| Connection settings | Verified | Foreign keys on, WAL, busy timeout, parameterised statements only. |
| Migrations | Verified | Each migration runs in a transaction that also bumps `user_version`; a failure leaves the previous schema intact. Newer schemas are rejected, never downgraded. |
| Integrity checks | Verified | `integrity_check` on restore, after restore, and after crash recovery. |
| Permissions | Verified | `0700` directory, `0600` files. |
| Logging | Verified | No note text, titles, paths, words or archive contents are logged. Startup tracing is opt-in (`LINOTE_STARTUP_TRACE`) and prints only elapsed milliseconds. |

## 6. Privacy

- No network access is used by any feature. There is no analytics, telemetry, update
  check or remote service. The only network traffic during development is the package
  managers used to build.
- Spell checking sends candidate words to the local Rust dictionary only.
- Backups are local files chosen by the user and are unencrypted by explicit product
  decision; the UI states that they replace the workspace and that they are not
  encrypted.

## 7. Dependency advisories

`cargo audit` (0.23.0, advisory DB current at audit time):

| Advisory | Crate | Severity | Disposition |
|---|---|---|---|
| RUSTSEC-2026-0367/0368/0369/0429/0545/0548 | `zip` 2.6.1 | 9.1 critical → 6.5 medium | **Fixed** by upgrading to 9.8.2; advisory-free afterwards. |
| RUSTSEC-2024-0429 | `glib` 0.18.5 | unsound (`VariantStrIter` iterators) | Accepted. Pulled in by Tauri's GTK 0.18 bindings; the fix (writing the out-argument through `&mut p`) landed in glib 0.20, and the gtk-rs 0.18 line has no patched release. Tauri 2.12.7, the current stable, still resolves gtk 0.18, so this waits for Tauri 3 / gtk 0.19 (Tauri 3 is alpha at this release); patching the crate locally would not clear the advisory because its affected range is everything below 0.20. LiNote does not use `VariantStrIter`; it uses only `filename_to_uri` and print/page-setup types. The two GitHub Dependabot alerts for it are deliberately left open rather than dismissed, so the advisory stays visible until the Tauri 3 upgrade removes it. |
| RUSTSEC-2026-0543 | `chrono` 0.4.45 | unmaintained | Accepted, transitive via Tauri. |
| RUSTSEC-2024-0370 | `proc-macro-error` 1.0.4 | unmaintained | Accepted, transitive (build-time only). |
| RUSTSEC-2026-0370/0371/0372 | `zvariant`, `zbus_names`, `zvariant_derive` | unmaintained | Accepted, transitive via the Tauri single-instance plugin's D-Bus stack. |

`npm audit --audit-level=high`: **0 vulnerabilities**.

## 8. Residual risks accepted for this phase

1. Backups are unencrypted and contain the full workspace database.
2. Backups exclude external TXT/Markdown files (associations only).
3. Restore replaces rather than merges.
4. Parent-directory symlinks are not canonicalised.
5. The technical prototype route ships in the release bundle and exposes its five
   validation-record commands. They write only to an isolated table, touch no
   filesystem or network, and validate input; gating them would remove a documented
   developer surface and its tests. Accepted.
6. Transitive unmaintained crates in Tauri's GTK/D-Bus stack; no known exploit path
   in LiNote's usage.

## 9. How to re-run

```bash
npm audit --audit-level=high
cargo audit                     # requires: cargo install cargo-audit
cargo clippy --workspace --all-targets --locked -- -D warnings
npm run verify                  # typecheck, lint, format, vitest, build, rust fmt/clippy/tests
```

`cargo deny` is intentionally not adopted: its policy configuration would be a new
maintenance surface, and the advisory/licence checks it duplicates are covered here
and in DEPENDENCY_POLICY.md.
