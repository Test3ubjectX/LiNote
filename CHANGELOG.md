# Changelog

All notable user-facing changes will be recorded here. Format follows Keep a Changelog conventions, with versions following Semantic Versioning once release policy is established.

## [Unreleased]

### Added — Phase 1 interface

- Complete application shell: top tab bar, File/Edit/View/Format/Help menu bar, compact formatting toolbar, central editor workspace, and bottom status bar with no sidebar.
- Centralised design-token system with light, dark, and follow-system themes, five preset accent colours, a custom accent colour, and persisted appearance preferences.
- Reusable shell components: tabs, menu dropdowns, toolbar controls, colour pickers, icon buttons, separators, appearance selector, editor placeholder, and status bar.
- Accessible keyboard behaviour for tab traversal, menu opening/arrow navigation/Escape, and appearance settings, with visible focus and labelled icon controls.
- Lazy developer route at `#/prototype` preserving the Phase 0 document/SQLite validation harness outside the production shell.
- GitHub Actions CI for frontend and Rust quality gates, plus written dependency and logging policies.
- Verified interface screenshots in `docs/screenshots/`.

### Validated — Phase 1

- TypeScript, ESLint, Prettier, 90 Vitest tests, 7 Playwright tests, Rust formatting, Clippy, Cargo tests, frontend and Tauri release builds all pass.
- Clean-checkout `npm ci`, full web verification, and `cargo test --workspace --locked` pass in a temporary copy.
- The native Tauri window was launched and inspected in the light theme; dark and narrow layouts were inspected in the Chromium preview.
- The Tauri capability baseline remains `core:default`; Phase 1 adds no filesystem, shell, network, or process permissions.

### Added — Phase 0 foundation

- Initial Tauri 2 desktop foundation: React 19 + strict TypeScript + Vite frontend, Rust backend, single application window, and a Phase 0 validation harness.
- Typed Tauri command bridge for application information and SQLite validation records; the capability allowlist contains only `core:default`.
- Local SQLite persistence through `rusqlite` with bundled SQLite, versioned migrations, input validation, CRUD operations, and a store test suite covering persistence across reopen.
- Canonical ProseMirror document prototype with paragraphs, headings, flat lists, and bold/italic/underline/link/colour/font-size marks.
- Plain-text projection and deterministic reconciliation that avoids destructive mode conversion, plus versioned `.linote` JSON serialization and undo/redo helpers.
- Strict quality gates: ESLint, Prettier, Vitest + Testing Library, Playwright browser smoke tests, `cargo fmt`, Clippy, and `cargo test`.
- Developer documentation for Fedora 44 setup, scripts, test boundaries, and known editor-model limitations.

### Deferred

- Debian clean-install validation, AppImage/RPM/DEB packaging, numeric performance budgets, native-window E2E automation, `.linote` migrations, and migration of appearance preferences into SQLite. See D-018 and the Phase 2–7 plan.

## [0.1.0] — Unreleased

Initial release placeholder. Publish only after the release gates in [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) pass. Replace this entry with verified release date and actual changes; do not imply the release exists.
