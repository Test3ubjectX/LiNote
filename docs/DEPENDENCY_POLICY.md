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
3. a license compatible with GPL-3.0-or-later (the project's license, D-057); a dependency whose terms cannot be combined with it blocks adoption;
4. no telemetry, background network access, or unexpected install scripts by default;
5. acceptable bundle/binary size, ideally tree-shakeable;
6. TypeScript types for frontend packages;
7. a security review and, where relevant, an entry in [DECISIONS.md](DECISIONS.md).

Current runtime dependencies and rationale:

- `react`, `react-dom` — application UI.
- `@tauri-apps/api` — typed IPC client; no plugins with broad permissions.
- `prosemirror-model`, `prosemirror-state`, `prosemirror-transform`, `prosemirror-history`, `prosemirror-view`, `prosemirror-commands`, `prosemirror-keymap`, `prosemirror-schema-list` — the official ProseMirror packages for the canonical document, editing surface, commands, and history. They share one schema and replace a larger editor framework; new editor extensions require justification.
- `lucide-react` — one consistent, tree-shaken SVG icon system. Added instead of mixing hand-drawn SVGs; it has no runtime network or telemetry behaviour.
- `tauri-plugin-single-instance` (Rust) — official Tauri mechanism for one process/workspace and focusing the existing window. No extra capabilities or network behaviour.
- `markdown-it` (frontend) — CommonMark 0.30 parser for Markdown import. A maintained parser avoids a hand-written, escape-sensitive CommonMark implementation; HTML is disabled, linkify/typographer are off, and it is lazy-loaded only when a Markdown file is opened or saved. MIT licensed, no telemetry or network behaviour. See D-039.
- `@types/markdown-it` (development) — type declarations for the parser.
- `tauri-plugin-dialog` (Rust) — official Tauri native file dialogs, invoked only from Rust commands. The frontend capability set remains `core:default`; no dialog or filesystem plugin command is exposed to the webview. It pulls `rfd` and the dialog/fs plugin crates but adds no network behaviour. See D-039/D-040.
- `spellbook` (Rust) — pure-Rust Hunspell dictionary parser used for offline spell checking. System dictionaries are not bundled. MPL-2.0; unmodified use. No network or telemetry. See D-042.
- `zip` (Rust) — reads/writes the explicit `.linote-backup` ZIP container. Only `manifest.json` and `linote.db` are accepted; extraction is staged and path-validated. Pinned to **9.x**: 2.6.x carried six RustSec advisories (including a critical symlink-extraction issue) that do not apply to LiNote's `extract()`-free usage, but the upgrade removes them. See D-044 and SECURITY_AUDIT.md.
- `sha2` (Rust) — SHA-256 integrity for backup manifests. Already present transitively; direct use is limited to backup checksums.
- `tempfile` (Rust) — private staging directories for backup validation and restore. Temp directories are created under app data with restrictive permissions.
- `semver` (Rust) — parses and orders release versions for the notify-only update check, including prerelease rules. Hand-writing semver comparison would be a correctness risk for a security-relevant decision; the crate has no runtime I/O. See D-054.
- `reqwest` (Rust) — the HTTPS client used only to fetch the update manifest. A single GET with a fixed user agent, a connect timeout, an overall timeout, a 64 KiB body cap and no cookies, redirects to non-HTTPS or query parameters. Nothing is downloaded for installation. It was chosen over Tauri's updater plugin, which exists to download and install signed artifacts, and over fetching from the webview, which would require widening the CSP. Default features bring `rustls` with `aws-lc-rs` and add a native build step (`aws-lc-sys`); the resulting binary is larger, which is recorded rather than hidden. No telemetry, no background work. See D-054.
- `gtk`, `webkit2gtk`, `glib` (Rust, Linux) — direct access to the WebView print operation for document-only PDF export. These libraries are already required transitively by Tauri/WebKitGTK; the direct dependency only exposes the print API. PDF export depends on GTK's print-to-file backend. See D-043.

Development-only tools (Vite, TypeScript, ESLint, Prettier, Vitest, Testing Library, Playwright, `@types/markdown-it`, `fast-check`) are not shipped in the application bundle. `proptest` is a Rust dev-dependency for the property tests and is likewise absent from release builds.

## Audit results (current)

`npm audit --audit-level=high`: 0 vulnerabilities. `cargo audit`: the same 6 documented warnings as the earlier audit (unmaintained/unsound advisories in Tauri's GTK/D-Bus stack, no reachable path); the new `reqwest`, `semver` and rustls dependencies add no advisory.

Third-party attribution ships with every package: `THIRD_PARTY_NOTICES.md` is generated from
`Cargo.lock` and `package-lock.json` by `npm run notices`, lists every crate and bundled npm
package with its licence, and embeds the distinct licence texts those packages ship. The release
test fails when a locked dependency is missing from the file.

## Earlier audit results

- `npm audit --audit-level=high`: 0 vulnerabilities.
- `cargo audit` 0.23.0: 0 vulnerabilities after the `zip` 9 upgrade. Remaining entries are warnings only: `glib` 0.18.5 (RUSTSEC-2024-0429, unsound `VariantStrIter`, fixed upstream in 0.20; no patched 0.18 release exists and Tauri 2 still uses gtk 0.18, so it clears with Tauri 3 / gtk 0.19), and unmaintained `chrono`, `proc-macro-error`, `zbus_names`, `zvariant`, `zvariant_derive` (transitive through Tauri and its single-instance plugin). Dispositions are recorded in SECURITY_AUDIT.md.
- Licences of direct dependencies: MIT/Apache-2.0 for the Rust and JavaScript stacks; `spellbook` is MPL-2.0 and used unmodified. All three are compatible with the project's GPL-3.0-or-later terms (D-057); MPL-2.0 files stay under MPL-2.0 and the rest of the combined work is GPL.
- `cargo deny` is deliberately not adopted: it would add a policy file and update cadence to duplicate advisory and licence checks already covered by `cargo audit`, this policy, and SECURITY_AUDIT.md.

System packages used at runtime: shell Hunspell dictionaries for spell checking (`hunspell-en` on Fedora, `hunspell-en-us` on Debian/Ubuntu) are never bundled. The RPM and DEB use the system's GTK 3 and WebKitGTK 4.1; the AppImage bundles both but still needs ordinary desktop libraries (fontconfig, HarfBuzz, FriBidi, EGL/GLES). The platform print-to-file backend provides PDF export. Missing dictionaries disable spell checking with guidance; missing print-to-file support makes PDF export fail without changing the document.

## Updates

- Review updates on a regular cadence and before each release; avoid bulk upgrades without running the full web and Rust gates.
- Keep major upgrades in their own change so regressions are attributable.
- Run `npm audit --audit-level=high` before release. Rust auditing (`cargo audit` or `cargo deny`) is required before the first release and is planned before the first release.
- An update that introduces a new install script, native binary, telemetry, or network call requires the same review as a new dependency.

## Removal

Remove dependencies that become unused; do not keep a package “just in case”. Regenerate the lockfile with the package manager and confirm the production build and tests still pass.

## Supply chain

- No secrets or registry tokens belong in the repository.
- CI installs from committed lockfiles with read-only repository permissions.
- Release signing keys and credentials are never committed; release signing is a separate release concern.
