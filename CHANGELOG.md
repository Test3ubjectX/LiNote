# Changelog

All notable user-facing changes will be recorded here. Format follows Keep a Changelog conventions, with versions following Semantic Versioning once release policy is established.

## [Unreleased]

### Added

- Initial Tauri 2 desktop foundation: React 19 + strict TypeScript + Vite frontend, Rust backend, single application window, and a Phase 0 validation harness.
- Typed Tauri command bridge for application information and SQLite validation records; the capability allowlist contains only `core:default`.
- Local SQLite persistence through `rusqlite` with bundled SQLite, versioned migrations, input validation, CRUD operations, and a store test suite covering persistence across reopen.
- Canonical ProseMirror document prototype with paragraphs, headings, flat lists, and bold/italic/underline/link/colour/font-size marks.
- Plain-text projection and deterministic reconciliation that avoids destructive mode conversion, plus versioned `.linote` JSON serialization and undo/redo helpers.
- Strict quality gates: ESLint, Prettier, Vitest + Testing Library, Playwright browser smoke tests, `cargo fmt`, Clippy, and `cargo test`.
- Developer documentation for Fedora 44 setup, scripts, test boundaries, and known editor-model limitations.

### Validated

- Release binary builds and launches on Fedora Linux 44 (x86_64) with WebKitGTK 4.1.
- The application creates its local database with schema version 1 and `0700`/`0600` permissions.
- Frontend/backend communication and the rich → plain → rich prototype work in the running desktop window.
- All Phase 0 quality gates pass; see [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for exact commands and results.

### Deferred

- Debian clean-install validation, AppImage/RPM/DEB packaging, numeric performance budgets, native-window E2E automation, and `.linote` migrations. See D-018 and the Phase 1–7 plan.

## [0.1.0] — Unreleased

Initial release placeholder. Publish only after the release gates in [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) pass. Replace this entry with verified release date and actual changes; do not imply the release exists.
