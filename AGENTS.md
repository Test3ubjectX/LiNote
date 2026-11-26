# Agent Instructions

These instructions apply to all work in the LiNote repository. Read [README.md](README.md), [DECISIONS.md](DECISIONS.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DESIGN_GUIDELINES.md](DESIGN_GUIDELINES.md), [SECURITY.md](SECURITY.md), [DEPENDENCY_POLICY.md](DEPENDENCY_POLICY.md), and [LOGGING.md](LOGGING.md) before implementing features. Use [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) for phase gates and update [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) when work changes project state.

## Product constraints

- LiNote is a lightweight, local-first Linux desktop notepad inspired primarily by Windows Notepad. Keep writing central and avoid sidebar, accounts, cloud sync, or word-processor complexity.
- Support one application window and a tab strip without a sidebar. Each tab represents exactly one note; a new tab is empty and opens in plain-text mode by default (Settings can start new tabs in rich mode), with rich formatting one switch away.
- Persist open tabs and note contents locally, and restore all tabs from the prior session. Closing a temporary note deletes its internal record after a short Undo period. Closing a saved note's tab never deletes its file.
- Provide rich-text and plain-text editing without destructive conversion. Preserve rich content internally while plain-text mode is active and restore it when switching back. Define and follow the explicit projection semantics in [DECISIONS.md](DECISIONS.md); do not claim that arbitrary edits to a lossy text projection can reconstruct discarded formatting.
- Support exactly two external document formats: TXT and Markdown. Do not introduce or depend on a proprietary document extension, HTML document saving, or a custom binary format. The rich canonical document lives only in SQLite; TXT/Markdown are import/export representations with documented loss.
- Open, Import, Save, and Save As are distinct workflows. External saves are explicit and never triggered by SQLite autosave. Never overwrite a file changed outside LiNote without Reload/Overwrite/Cancel; never mark a failed write as saved.
- Keep the toolbar compact. Provide light, dark, and system themes, accent color, editor font and size settings, and a useful status bar.
- Productivity features stay local and document-first: find/replace (Ctrl+F/H), offline spell checking with system dictionaries, document-only printing/PDF export, and manual local backup/restore. Print/PDF never change a TXT/Markdown association; spelling never edits content automatically.
- First release targets Fedora and Debian using AppImage, RPM, and DEB packages. Release through GitHub Releases. Installation scripts must be verified, transparent, and never execute unverified remote content.
- Update checks notify only. Never silently download or install updates.

## Engineering practices

- The stack (Tauri 2, Rust, React, TypeScript, Vite, ProseMirror/Tiptap, SQLite) was validated through Phase 0; treat further architectural changes as ADRs in [DECISIONS.md](DECISIONS.md). Follow the token-based design system and accessibility rules in [DESIGN_GUIDELINES.md](DESIGN_GUIDELINES.md).
- Keep UI, editor/domain logic, persistence, OS integration, and packaging behind clear interfaces. Prefer small modules and explicit types over broad abstractions.
- Use readable names and comments to explain non-obvious decisions and invariants. Do not add comments that merely restate code.
- Validate all inputs at trust boundaries, use parameterized database access, minimize Tauri capabilities, and keep frontend content out of privileged contexts.
- Never show raw backend/SQLite error text in the interface: map storage errors to user-facing messages (`StoreError::user_message`) and normalise string IPC rejections with `describeError`. A failed load must be visible, never an empty-looking workspace.
- Add focused unit, integration, and end-to-end tests for behavior and regressions. Tests are part of implementation quality gates; do not mark a feature complete until the relevant gates pass.
- Run formatting, linting, type checks, tests, security checks, and package smoke tests required by the current phase. Report exact commands and outcomes; never claim checks that were not run.
- Do not commit secrets, user note contents, signing keys, credentials, or generated personal data.
- Keep documentation synchronized with implementation, especially format compatibility, storage migrations, keyboard behavior, security posture, and release support.

## Change workflow

1. Identify applicable requirements and acceptance criteria before editing.
2. Implement the smallest coherent change with tests.
3. Review error paths, data loss risks, keyboard/accessibility behavior, and platform differences.
4. Update docs and [CHANGELOG.md](CHANGELOG.md) when user-visible behavior or release scope changes.
5. Update [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) with evidence; do not advance a phase without its gate.

