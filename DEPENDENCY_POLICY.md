# Dependency Policy

LiNote keeps its dependency surface small because it is a lightweight, offline-first desktop notepad. This policy applies to frontend and Rust dependencies.

## Package managers and lockfiles

- **Frontend:** npm. `package-lock.json` is committed and is the only supported install source. Local and CI installs use `npm ci`; do not commit a modified lockfile without the matching `package.json` change.
- **Backend:** Cargo. `Cargo.lock` is committed, including for the binary workspace. CI resolves from the lockfile; release builds must not silently upgrade dependencies.
- **Toolchain:** `rust-toolchain.toml` pins Rust `1.100.0` with `rustfmt` and `clippy`. Update it deliberately and re-run all gates.
- No second JavaScript package manager (pnpm, Yarn) is supported; mixing lockfiles is not allowed.

## Adding a dependency

A new direct dependency needs a clear justification covering:

1. the capability it provides and why a small local implementation is not preferable;
2. active maintenance and a credible release history;
3. a license compatible with the project's eventual distribution (currently no license has been chosen; incompatible licenses block adoption);
4. no telemetry, background network access, or unexpected install scripts by default;
5. acceptable bundle/binary size, ideally tree-shakeable;
6. TypeScript types for frontend packages;
7. a security review and, where relevant, an entry in [DECISIONS.md](DECISIONS.md).

Current runtime dependencies and rationale:

- `react`, `react-dom` — application UI.
- `@tauri-apps/api` — typed IPC client; no plugins with broad permissions.
- `prosemirror-model`, `prosemirror-state`, `prosemirror-transform`, `prosemirror-history`, `prosemirror-view`, `prosemirror-commands`, `prosemirror-keymap`, `prosemirror-schema-list` — the official ProseMirror packages for the canonical document, editing surface, commands, and history. They share one schema and replace a larger editor framework; new editor extensions require justification.
- `lucide-react` — one consistent, tree-shaken SVG icon system. Added in Phase 1 instead of mixing hand-drawn SVGs; it has no runtime network or telemetry behaviour.
- `tauri-plugin-single-instance` (Rust) — official Tauri mechanism for one process/workspace and focusing the existing window. No extra capabilities or network behaviour.
- `markdown-it` (frontend) — CommonMark 0.30 parser for Markdown import. A maintained parser avoids a hand-written, escape-sensitive CommonMark implementation; HTML is disabled, linkify/typographer are off, and it is lazy-loaded only when a Markdown file is opened or saved. MIT licensed, no telemetry or network behaviour. See D-039.
- `@types/markdown-it` (development) — type declarations for the parser.
- `tauri-plugin-dialog` (Rust) — official Tauri native file dialogs, invoked only from Rust commands. The frontend capability set remains `core:default`; no dialog or filesystem plugin command is exposed to the webview. It pulls `rfd` and the dialog/fs plugin crates but adds no network behaviour. See D-039/D-040.

Development-only tools (Vite, TypeScript, ESLint, Prettier, Vitest, Testing Library, Playwright, `@types/markdown-it`) are not shipped in the application bundle.

## Updates

- Review updates on a regular cadence and before each release; avoid bulk upgrades without running the full web and Rust gates.
- Keep major upgrades in their own change so regressions are attributable.
- Run `npm audit --audit-level=high` before release. Rust auditing (`cargo audit` or `cargo deny`) is required before the first release and is currently tracked for Phase 6.
- An update that introduces a new install script, native binary, telemetry, or network call requires the same review as a new dependency.

## Removal

Remove dependencies that become unused; do not keep a package “just in case”. Regenerate the lockfile with the package manager and confirm the production build and tests still pass.

## Supply chain

- No secrets or registry tokens belong in the repository.
- CI installs from committed lockfiles with read-only repository permissions.
- Release signing keys and credentials are never committed; release signing is a Phase 7 concern.
