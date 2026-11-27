# Agent Instructions

These instructions apply to all work in the LiNote repository. Read [README.md](README.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DECISIONS.md](docs/DECISIONS.md), [docs/DESIGN_GUIDELINES.md](docs/DESIGN_GUIDELINES.md), [SECURITY.md](SECURITY.md), [docs/DEPENDENCY_POLICY.md](docs/DEPENDENCY_POLICY.md), [docs/LOGGING.md](docs/LOGGING.md) and [docs/RELEASE.md](docs/RELEASE.md) before implementing features. Architecture and product decisions are recorded as numbered ADRs in [docs/DECISIONS.md](docs/DECISIONS.md); read the relevant ones and add a new ADR instead of silently changing a contract. [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) are archived history from 2026-11-26, not current gates: never treat their claims as status.

## Product constraints

- LiNote is a lightweight, local-first Linux desktop notepad inspired primarily by Windows Notepad. Keep writing central and avoid sidebar, accounts, cloud sync, or word-processor complexity.
- One application window and a tab strip without a sidebar. Each tab is exactly one note; a new tab is empty and opens in plain-text mode by default (Settings can start new tabs in rich mode), with rich formatting one switch away.
- Persist open tabs and note contents locally and restore every tab from the prior session. Closing a temporary note deletes its internal record after a short Undo period. Closing a saved note's tab never deletes its file.
- Rich and plain editing without destructive conversion. Preserve rich content internally while plain-text mode is active and restore it when switching back, following the projection semantics in [docs/DECISIONS.md](docs/DECISIONS.md). Never claim that arbitrary edits to a lossy text projection can reconstruct discarded formatting.
- Support exactly two external document formats: TXT and Markdown. Do not introduce a proprietary document extension, HTML document saving, or a custom binary format. The rich canonical document lives only in SQLite; TXT/Markdown are import/export representations with documented loss. Launchers may open existing `.txt`/`.md` paths and extensionless text files as plain text, and packages declare the two MIME types as editor associations without claiming the default handler (D-061, D-062).
- Open, Import, Save and Save As are distinct workflows. External saves are explicit and never triggered by SQLite autosave. Never overwrite a file changed outside LiNote without Reload/Overwrite/Cancel; never mark a failed write as saved.
- Keep the toolbar compact. Provide light, dark and system themes, accent colour, editor font and size settings, and a useful status bar.
- Productivity features stay local and document-first: find/replace (Ctrl+F/H), offline spell checking with system dictionaries, document-only printing/PDF export, and manual local backup/restore. Print/PDF never changes a TXT/Markdown association; spelling never edits content automatically.
- Release targets Fedora and Debian with AppImage, RPM and DEB packages through GitHub Releases. Installation scripts must be verified, transparent, and never execute unverified remote content. Update checks notify only: never download or install an update automatically.
- Nothing leaves the machine except the documented notify-only update check; never send note contents, telemetry or identifiers.

## Engineering practices

- Follow the token-based design system and accessibility rules in [docs/DESIGN_GUIDELINES.md](docs/DESIGN_GUIDELINES.md). Keep UI, editor/domain logic, persistence, OS integration and packaging behind clear interfaces; prefer small modules and explicit types over broad abstractions.
- Use readable names and comments that explain non-obvious decisions and invariants. Do not add comments that merely restate code.
- Validate all input at trust boundaries, use parameterised database access, minimise Tauri capabilities, and keep frontend content out of privileged contexts. Filesystem work stays in Rust (`src-tauri/src/file_io.rs`) behind the session allowlist.
- Never show raw backend/SQLite error text in the interface: map storage errors to user-facing messages (`StoreError::user_message`) and normalise string IPC rejections with `describeError`. A failed load must be visible, never an empty-looking workspace.
- Add focused unit, integration and end-to-end tests for every behaviour change and regression. Do not call a change complete until the relevant gates pass, and report the exact commands and outcomes — never claim checks that were not run.
- Keep [CHANGELOG.md](CHANGELOG.md) and affected docs in sync with user-visible behaviour, storage migrations, format compatibility, keyboard behaviour, security posture and release support. Verification evidence for packaging goes in [docs/NATIVE_VERIFICATION.md](docs/NATIVE_VERIFICATION.md).
- Do not commit secrets, user note contents, signing keys, credentials or generated personal data. Do not invent a copyright holder, publisher, security contact or repository URL.

## Gates

- `npm run verify:web` — version consistency, release-script tests, typecheck, lint, Prettier, Vitest and the production build.
- `npm run verify:rust` — `cargo fmt`, clippy with `-D warnings`, and the workspace tests.
- `npm run verify` — both of the above; run it before any release or commit that changes source.
- `npm run test:release` — release-script and packaging-contract tests, including the launcher/desktop-entry guard.
- `npm run tauri:build -- --bundles deb,rpm` and `desktop-file-validate` on the extracted entry when packaging changes.
- `npm run version:set <version>` updates `package.json`, `src-tauri/tauri.conf.json` and the Cargo workspace together; never edit one of them by hand.

## Change workflow

1. Identify the applicable ADRs, requirements and acceptance criteria before editing.
2. Implement the smallest coherent change with tests.
3. Review error paths, data-loss risks, keyboard/accessibility behaviour and platform differences.
4. Update docs and [CHANGELOG.md](CHANGELOG.md) when user-visible behaviour or release scope changes.
5. Run the gates above and review the diff for regressions.

## Release rules

- Local commits are fine; never push, tag, publish a release or change repository settings without explicit approval.
- Licence is GPL-3.0-or-later. Do not change it or relicense any dependency; run `npm run notices` when the dependency graph changes.
- Do not weaken the CSP or capabilities, delete user data, or add a dependency without checking [docs/DEPENDENCY_POLICY.md](docs/DEPENDENCY_POLICY.md).
