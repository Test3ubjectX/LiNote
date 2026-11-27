# Linux Compatibility

LiNote targets x86_64 Linux desktops with GTK 3 and WebKitGTK 4.1. This document
distinguishes **tested** environments from **expected** and **unverified** ones. A
build succeeding on one distribution does not prove another, and a successful build
does not prove a working WebView, print pipeline or dictionary.

## Support matrix

| Distribution | Version | Arch | Desktop | Build | Runtime | Status |
|---|---|---|---|---|---|---|
| Fedora | 44 | x86_64 | KDE Plasma 6 (Wayland) | PASS | PASS | **Tested** |
| Debian | 13 “trixie” | amd64 | headless container (Xvfb) | PASS (53 tests) | PASS for startup (headless; no desktop dialogs) | **Tested for build, package and startup** |
| Debian | 12 “bookworm” | amd64 | — | Not run | Not run | Expected (WebKitGTK 4.1 available; older Rust needed) |
| Ubuntu | 24.04 LTS | amd64 | — | Not run | Not run | Expected |
| Fedora / Debian | any | aarch64 | — | Not run | Not run | **Unverified** (no ARM64 hardware) |

“Expected” means the distribution ships the required libraries at compatible
versions but LiNote was not built or run there during verification.

## Packages

| Format | Built on | Metadata / dependency resolution | Installed and launched |
|---|---|---|---|
| RPM `LiNote-0.1.1-1.x86_64.rpm` | Fedora 44 host, `rpmbuild` | Real install in a clean `fedora:44` container resolves `webkit2gtk4.1` and `gtk3`; the entry validates with `desktop-file-validate` | Install, in-place 0.1.0 → 0.1.1 upgrade and removal (`dnf remove`, `rpm -e`) verified in that container; launched from the application menu on Fedora 44 |
| DEB `LiNote_0.1.1_amd64.deb` | Fedora 44 host (Tauri builds the archive itself) | Real install in a clean `debian:trixie` container resolves `libwebkit2gtk-4.1-0` and `libgtk-3-0` | Install, in-place 0.1.0 → 0.1.1 upgrade and removal (`apt remove`, `dpkg -r`) verified; launched headless from the installed binary |
| AppImage `LiNote_0.1.1_amd64.AppImage` | Fedora 44 host with `linuxdeploy` 07333c6 | Bundles GTK 3, WebKitGTK 4.1 and JavaScriptCore; still needs host fontconfig, HarfBuzz, FriBidi and EGL/GLES | Started from the published file in a clean `debian:trixie` container with **no** WebKitGTK installed and created its database; a bare image needs the desktop libraries first. Also started on Fedora 44 Wayland from the build directory |

Both packages are now runtime-verified on Debian for install, upgrade, removal and startup;
dialogs and printing there still need a desktop session. The AppImage is not self-contained
because of the host desktop libraries listed above, but it does not need the host's WebKitGTK.

## Required runtime libraries (x86_64)

Confirmed from `ldd target/release/linote` on Fedora 44; every dependency resolved.

| Library | Fedora package | Debian package |
|---|---|---|
| `libwebkit2gtk-4.1.so.0` | `webkit2gtk4.1` (2.54.2) | `libwebkit2gtk-4.1-0` (2.54.3) |
| `libjavascriptcoregtk-4.1.so.0` | `javascriptcoregtk4.1` | `libjavascriptcoregtk-4.1-0` |
| `libgtk-3.so.0`, `libgdk-3.so.0` | `gtk3` (3.24.52) | `libgtk-3-0t64` (3.24.49) |
| `libsoup-3.0.so.0` | `libsoup3` (3.6.6) | `libsoup-3.0-0` (3.6.5) |
| `libglib-2.0`, `libgio-2.0` | `glib2` (2.88.4) | `libglib2.0-0t64` |
| `libsqlite3.so.0` | `sqlite-libs` (3.51.2) | `libsqlite3-0` (3.46.1) |
| Cairo/Pango | `cairo`, `pango` | `libcairo2`, `libpango-1.0-0` |

The SQLite library is linked from the system despite the bundled `rusqlite` feature:
the bundled amalgamation is compiled in, and the runtime library is also present.
`libayatana-appindicator3` is **not** required: the tray feature is not enabled.

Fonts: the default UI/editor stack prefers “Noto Sans” and “Noto Sans Mono”, which are
installed on both test systems. Missing them falls back through `system-ui` and
`monospace`; the serif editor option falls back to Georgia/Times. No font is bundled.

## Build requirements

| Tool | Requirement | Verified on |
|---|---|---|
| Rust | **1.90 or newer** (dependency MSRV); `rust-toolchain.toml` pins 1.100.0 | Fedora 1.100.0, Debian 1.100.0 via rustup |
| Node.js | **22.19 or newer** (`engines`), 24.x used | Fedora 24.22.3 |
| npm | 10+ | Fedora 11.19.1 |
| C toolchain / pkg-config | For `rusqlite` bundled SQLite and native crates | Both |

Debian trixie ships Rust 1.85.1, which **cannot** build the lockfile (several
dependencies require 1.88–1.90). Installing Rust with `rustup` is mandatory there.
Debian trixie also ships Node 20.19, below the declared engine; the frontend build
still succeeds, but Vitest cannot run on it (its `undici` dependency needs ≥ 22.19).

### Debian build dependencies (verified)

```bash
sudo apt install build-essential pkg-config libssl-dev libgtk-3-dev \
  libwebkit2gtk-4.1-dev libsoup-3.0-dev libjavascriptcoregtk-4.1-dev \
  libsqlite3-dev libdbus-1-dev librsvg2-dev curl ca-certificates file
```

### Fedora build dependencies

```bash
sudo dnf install gcc gcc-c++ make pkgconf-pkg-config openssl-devel gtk3-devel \
  webkit2gtk4.1-devel libsoup3-devel javascriptcoregtk4.1-devel sqlite-devel \
  dbus-devel librsvg2-devel
```

## Spell-check dictionaries

Dictionaries are **not bundled** and are discovered at runtime from
`/usr/share/hunspell`, `/usr/share/myspell/dicts`, `/usr/share/myspell`, and the
`/usr/local` equivalents.

| Distribution | Package | Verified |
|---|---|---|
| Fedora | `hunspell-en` (0.20260225 on F44) | Yes — en_US loaded, checked and suggested |
| Debian | `hunspell-en-us` (1:2020.12.07 on trixie) | Yes — the same test passes in the container |

Without a dictionary, spell checking disables itself and the settings dialog shows
the installation command; the rest of the application is unaffected.

## Platform-dependent behaviour

- **Printing** uses the WebKitGTK/GTK print dialog. Pagination and available
  printers depend on the platform and print backend.
- **PDF export** requires WebKitGTK's “Print to File” backend. Verified working on
  Fedora 44 / WebKitGTK 2.54.2: a 7-page A4 PDF with Unicode, headings, lists and
  marks was produced. Debian trixie ships WebKitGTK 2.54.3 (same 4.1 API) but the
  export was not exercised there.
- **PDF hyperlinks** are rendered as underlined text but are not clickable
  annotations (WebKit's print output contains no `/Annots`). Same on every platform.
- **Page numbers** are not added by the WebKit print path.
- **Single-instance** uses D-Bus through `tauri-plugin-single-instance`; both
  distributions provide it, and a missing session bus means a second instance can
  start independently. Verified on Fedora at process level.
- **Themes** come from the application, not the desktop; “System” follows the
  `prefers-color-scheme` media query exposed by WebKitGTK, which reads the portal
  setting under KDE and GNOME.

## What was actually run on Debian

Inside `debian:trixie` (rootless podman, amd64):

| Step | Result |
|---|---|
| `npm ci` (Playwright browser download skipped) | PASS — 257 packages, 0 vulnerabilities |
| `npm run build` (tsc + vite) | PASS — 2,327 modules, 460.88 kB main bundle |
| `cargo test --workspace --locked` | PASS — 53 tests (31 store + 22 app modules) |
| `cargo build --release --locked` | PASS — 6.1 MB stripped binary |
| `ldd` on the release binary | PASS — 155 libraries, 0 missing |
| `npm run test:run` (Vitest) | FAIL — Debian's Node 20.19 is below Vitest's requirement; not a LiNote defect |
| GUI startup (Xvfb) | PASS — the installed binary and the AppImage start, stay up and create their database |
| Printing, dialogs, dictionaries at runtime | Not run — need an interactive desktop |
| `apt-get install -s ./LiNote_0.1.0_amd64.deb` (historical) | PASS — dependency list resolved in simulation |
| Real `apt install ./LiNote_0.1.0_amd64.deb` | PASS — 76 s including `libwebkit2gtk-4.1-0` and `libgtk-3-0` from the Debian mirrors |
| In-place upgrade to 0.1.1 | PASS — 1 s; `dpkg` reports `0.1.1`, the binary changes and a seeded data directory is untouched |
| Removal (`apt remove`, then `dpkg -r`) | PASS — package, binary, entry and icons removed; notes and settings byte-identical |
| Headless launch of the installed binary | PASS — Xvfb with a D-Bus session: stays running and creates `dev.linote.app/linote.db` with the WebKit sandbox enabled |
| Dialogs, printing, dictionaries in a desktop session | Not run — needs an interactive Debian desktop |

## Reporting a compatibility problem

When filing an issue, include `cat /etc/os-release`, the desktop environment, the
output of `ldd <linote-binary> | grep 'not found'`, the WebKitGTK version
(`pkg-config --modversion webkit2gtk-4.1`), and whether `hunspell-en`/
`hunspell-en-us` is installed.
