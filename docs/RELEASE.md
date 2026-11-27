# Release engineering

How LiNote is versioned, packaged, published and checked for updates. The product scope and
constraints are recorded below; decisions are recorded in
[DECISIONS.md](DECISIONS.md) (D-052 to D-064).

**Status:** packages build from the tagged, public repository, the release workflow attests them,
and the update check is notify-only. The application is licensed under GPL-3.0-or-later; each
package carries the full licence text and the third-party notices.

## Version policy

One release version, three files, checked by tooling:

| File | Field |
|---|---|
| `package.json` | `version` |
| `src-tauri/tauri.conf.json` | `version` |
| `Cargo.toml` | `[workspace.package] version` |

```bash
npm run version:check        # fails when the three disagree or a value is not semver
npm run version:set -- 0.2.0 # rewrites all three, keeping the rest of each file intact
```

- Versions are SemVer `MAJOR.MINOR.PATCH`, with an optional prerelease suffix
  (`0.2.0-beta.1`). Build metadata (`+…`) is not accepted.
- `0.1.0` is the first release version. The earlier `0.0.0` in `package.json` was an unused
  placeholder and was corrected, not a change of scheme.
- A release tag is `v` plus the version (`v0.1.0`). The release workflow refuses a tag that does
  not match `package.json`.
- A prerelease version publishes a GitHub prerelease and is compared with semver ordering by the
  update check, so a user on `0.2.0-beta.1` is offered `0.2.0`, and a user on `0.2.0` is not
  offered `0.2.0-rc.2`.
- The README install commands name the release version in their download URLs. Update them with
  the version; `npm run test:release` fails while they disagree with `package.json`.

## Identity and metadata

| Field | Value | Note |
|---|---|---|
| Product name | LiNote | Window title, desktop entry `Name` |
| Identifier | `dev.linote.app` | Unchanged; fixes the data directory |
| Binary | `/usr/bin/linote` | Cargo package name |
| Package name | `li-note` | Derived by Tauri from the product name; RPM and DEB agree |
| Release file names | `LiNote-<version>-1.x86_64.rpm`, `LiNote_<version>_amd64.deb`, `LiNote_<version>_amd64.AppImage` | Product-cased |
| Publisher / maintainer | `Test3ubjectX <348221983+Test3ubjectX@users.noreply.github.com>` | The project's deliberate pseudonym (D-063). It appears as the DEB `Maintainer` and in the Debian copyright; the RPM bundler emits no packager field. The address is a GitHub noreply alias and is not a monitored mailbox, so contact goes through the repository |
| Copyright | `Copyright (C) 2026 Test3ubjectX` | The same pseudonym, chosen with the publisher (D-063) |
| Licence | `GPL-3.0-or-later` (SPDX) | Chosen by the product owner on 2026-11-26 (D-057). The RPM `License` tag uses this identifier; the full text is bundled from [LICENSE](../LICENSE) |
| Architecture | `x86_64` only | ARM64 is not built, tested or advertised |
| Source repository | `https://github.com/Test3ubjectX/LiNote` | Public; the tagged tree is the corresponding source |
| Security contact | GitHub private vulnerability reporting | <https://github.com/Test3ubjectX/LiNote/security/advisories/new>; no separate email |
| Category | Utility | Desktop `Categories=Utility;` |

The packages declare `.txt` (`text/plain`) and `.md` (`text/markdown`) as editor associations, so
a file manager can offer LiNote for a note. No default handler is claimed, and the binary opens a
path passed by the launcher (D-061). A text file with no extension
is accepted too and opens as plain text (D-062); files with other extensions are refused.
Settings offers the user a **Make LiNote the default** action, which calls `xdg-mime` with fixed
arguments and then reads both associations back before showing the result (D-065). It is the only
way LiNote changes the default, and it never happens at install time.

## Package contents

RPM and DEB install the same application tree, plus the licence text:

```text
/usr/bin/linote
/usr/share/applications/LiNote.desktop      Exec=linote %f, Icon=linote, StartupWMClass=linote,
                                            MimeType=text/plain;text/markdown
/usr/share/icons/hicolor/{32x32,128x128,256x256@2,512x512}/apps/linote.png
/usr/share/doc/li-note/copyright            DEB (DEP-5) and AppImage: copyright + GPL text
/usr/share/doc/li-note/THIRD_PARTY_NOTICES.md  DEB and AppImage: dependency attribution
/usr/share/licenses/li-note/LICENSE         RPM and AppImage: verbatim GPL-3.0
/usr/share/licenses/li-note/THIRD_PARTY_NOTICES.md  RPM: dependency attribution
```

Package scripts are not used: nothing runs at install, upgrade or removal time, and no user data
is touched by the package manager.

The desktop entry is rendered from `packaging/li-note.desktop`, which adds `%f` to `Exec` and the
MIME types from `bundle.fileAssociations`. Without a field code the launcher starts LiNote with no
argument, and the association would look broken. The shared `mimeinfo.cache` is refreshed by the
distribution's `desktop-file-utils` trigger, which desktops already have; the package itself runs
no script, so on a minimal system the entry appears in the next cache rebuild.

## Licence and corresponding source

LiNote is `GPL-3.0-or-later` (D-057). The full text lives in [LICENSE](../LICENSE); the tests pin its
SHA-256, so an edited or truncated copy fails the build. The RPM `License` tag carries the SPDX
identifier, the DEB ships a DEP-5 `copyright` file, and the AppImage carries both files.

The GPL requires that everyone who receives a binary can also get its corresponding source. The
release workflow builds from a pushed tag and nothing else, so **the tagged tree is the
corresponding source**, and GitHub attaches source archives to every release automatically.

- Publish only from a **public** repository and only from the tag. A release built from a private
  tree, or from uncommitted changes, would be non-compliant and must not be uploaded.
- A `SHA256SUMS` file accompanies the packages; it does not replace the source obligation.
- Modified versions distributed by anyone else must also be GPL-3.0-or-later and carry their own
  corresponding source. Nothing in the packages restricts that.
- Third-party notices: [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) lists every resolved Rust
  crate and bundled npm package with its licence and embeds the licence texts those packages ship.
  It is generated from the lockfiles by `npm run notices` and bundled in all three formats. The
  release test fails when a locked dependency is absent, so a dependency change cannot silently
  drop attribution. Regenerate it whenever `Cargo.lock` or `package-lock.json` changes.

## Dependencies

| Format | Declared dependencies | Source |
|---|---|---|
| DEB | `libwebkit2gtk-4.1-0, libgtk-3-0, xdg-utils` | Tauri's default list, verified by a real `apt install` in a clean Debian 13 container, plus `xdg-utils` for the default-app control (D-065) |
| RPM | `webkit2gtk4.1, gtk3, xdg-utils` plus automatic `libwebkit2gtk-4.1.so.0()(64bit)` and `libgtk-3.so.0()(64bit)` | Tauri's list, verified by a real install in a clean Fedora 44 container, plus `xdg-utils` for the default-app control (D-065) |

All three formats ship the same application. The AppImage bundles GTK 3, WebKitGTK 4.1 and
JavaScriptCore (about 130 MB of libraries) and loads them from the bundle. It is still **not**
fully self-contained: the bundler excludes ordinary desktop libraries such as fontconfig,
HarfBuzz, FriBidi and EGL/GLES, and a bare Debian 13 image fails to start until they are
installed. Calling the AppImage portable to any Linux system would be false.

Hunspell dictionaries are not bundled in any format; spell checking is disabled with installation
guidance when no dictionary is present.

## Artifact integrity

Two independent checks accompany a release.

**Checksums.** `SHA256SUMS` sits next to the packages:

```bash
sha256sum --check SHA256SUMS
```

- Checksums detect corruption and accidental substitution. They do not establish publisher
  authenticity: an attacker able to replace a package can replace the checksum too.

**Build provenance.** The release workflow attests the DEB, RPM, AppImage and `install.sh`
(D-064). GitHub signs a statement that binds each file's digest to this repository, workflow and
commit, with a short-lived certificate and no key of ours:

```bash
gh attestation verify LiNote-0.1.2-1.x86_64.rpm --repo Test3ubjectX/LiNote
```

- A successful check means the file was built by `.github/workflows/release.yml` from that commit
  in this repository. A modified file, or one rebuilt elsewhere, does not verify.
- `gh` 2.49 or newer provides `gh attestation`. The attestations are also listed in the
  repository's Actions tab.
- Only workflow builds are attested: a local `npm run tauri:build` produces files with checksums
  only, because no attestation is issued to a local build.
- The check needs network access to GitHub; `SHA256SUMS` stays the offline check.
- The workflow builds from the tagged commit only, runs the full quality gates before packaging,
  and grants `id-token: write` and `attestations: write` to the build job solely for signing. The
  repository token stays read-only outside the publishing job, and no signing key exists in the
  repository, CI variables or releases.

## The release workflow

`.github/workflows/release.yml`

- **Trigger:** a pushed `v*.*.*` tag, or a manual run that names an existing tag. A branch push
  never builds a release.
- **Source:** a tag push checks out the tag. A manual run checks out the tag named in `tag`
  (`ref: inputs.tag || github.ref`), so the published binaries always match the tagged source.
- **Publish:** automatic for a tag; a manual run publishes only when its `publish` input is true.
  `gh release create --verify-tag` refuses to invent a tag. The publish job has no checkout, so it
  passes `--repo "$GITHUB_REPOSITORY"`; without it `gh` looks for a local `.git` directory and
  fails with `not a git repository`.
- **Permissions:** workflow default `contents: read`. The build job adds `id-token: write` and
  `attestations: write` only to sign attestations; only the publish job elevates to
  `contents: write`.
- **Attestations:** after the artifacts and `SHA256SUMS` are collected, `actions/attest` signs one
  statement per subject (DEB, RPM, AppImage, `install.sh`).
- **Actions:** `actions/checkout`, `actions/setup-node`, `actions/upload-artifact`,
  `actions/download-artifact` and `actions/attest` are pinned by commit SHA with the major version
  in a comment.
- **Build host:** `ubuntu-24.04` with WebKitGTK 4.1, `patchelf` and `libfuse2t64`; the AppImage
  bundler runs with `APPIMAGE_EXTRACT_AND_RUN=1` so FUSE is not required.
- **Gates before packaging:** `npm run verify:web` (versions, release tooling, typecheck, lint,
  formatting, unit tests, production build) and `npm run verify:rust` (format, clippy with
  warnings denied, tests).
- **Artifacts:** the three packages, `install.sh`, `SHA256SUMS`, `update.json` and
  `RELEASE_NOTES.md`.

The workflow derives the release address from the repository it runs in
(`${{ github.server_url }}/${{ github.repository }}`). No owner or URL is hardcoded in the source.

### Configuring the update address in a local build

`src-tauri/src/update.rs` reads `LINOTE_UPDATE_MANIFEST_URL` at compile time (`option_env!`), and
accepts the same variable at runtime for verification. Without an HTTPS value the application
reports that update checking is not configured instead of contacting anything.

```bash
LINOTE_UPDATE_MANIFEST_URL="https://example.org/linote/releases/latest/download/update.json" \
  npm run tauri:build -- --bundles deb
```

## Update manifest

`update.json`, published as a release asset:

```json
{
  "schema": 1,
  "version": "0.2.0",
  "releasedAt": "2026-02-03T04:05:06.000Z",
  "url": "https://github.com/OWNER/REPOSITORY/releases/tag/v0.2.0",
  "notes": "Short text shown in the dialog."
}
```

- Generated by `node scripts/release/manifest.mjs --version … --url … --notes … --out …`
  (tested by `npm run test:release`).
- `schema` must be `1`. Unknown fields are ignored so newer releases can add data.
- `version` must be semver and `url` must be HTTPS on the same host as the manifest; otherwise the
  client rejects the manifest and reports it as unavailable.
- `notes` is capped at 600 characters; longer text is truncated.
- The client fetches with an 8 s timeout, a 64 KiB body cap, a fixed `LiNote/<version>` user agent
  and no cookies, query parameters or identifiers.

The release repository must be publicly readable: the check is an unauthenticated GET, and a
private repository's release assets need credentials LiNote does not have. With a private
repository the check reports "unavailable" and the application stays usable.

The application compares versions with the `semver` crate, stores `updates.lastCheckedAt` and
`updates.lastNotifiedVersion`, checks automatically at most once a day, and announces a release
once. `updates.enabled = false` disables automatic checks; a manual check still works.

## Installer

`scripts/release/install.sh` is published as a release asset and covered by `SHA256SUMS`, so a
user needs no checkout. Download and verify it before running; it is ordinary text, never piped
into a shell (tested by `scripts/release/tests/install.test.sh`):

```bash
BASE=https://github.com/Test3ubjectX/LiNote/releases/latest/download
curl -fsSLO "$BASE/install.sh"
curl -fsSLO "$BASE/SHA256SUMS"
grep ' install\.sh$' SHA256SUMS | sha256sum --check
gh attestation verify install.sh --repo Test3ubjectX/LiNote
bash install.sh --base-url "$BASE" --version 0.1.2 --install
```

The script:

- Accepts `--base-url` (HTTPS only), `--version`, `--install`, `--dry-run`.
- Detects `fedora` and `debian`/`ubuntu`; refuses other distributions and non-`x86_64`
  architectures with a clear message.
- Downloads `SHA256SUMS` and the matching package with `curl --proto '=https' --tlsv1.2`,
  verifies the checksum, and fails closed on a mismatch, a missing entry or a missing file.
- Without `--install` it prints the exact `dnf`/`apt` command and changes nothing.
- With `--install` it prints the command, asks for confirmation, then runs it — through `sudo`
  unless already root.
- Never deletes application data, never edits unrelated system configuration and never pipes a
  remote script into a shell.

## Building and inspecting locally

```bash
npm ci
npm run version:check
npm run tauri:build -- --bundles deb,rpm,appimage

rpm -qip target/release/bundle/rpm/*.rpm
rpm -qp --requires target/release/bundle/rpm/*.rpm
rpm2cpio target/release/bundle/rpm/*.rpm | cpio -i --to-stdout --quiet '*/*.desktop'
ar t target/release/bundle/deb/*.deb            # or dpkg-deb -I when dpkg is installed
```

The AppImage bundler downloads `linuxdeploy`, the AppImage plugin and the AppRun runtime from
GitHub into `~/.cache/tauri` on first use. Those downloads are a build-time supply-chain input:
the workflow fetches them at build time over HTTPS, and they are not committed.

## Verification status

| Check | Fedora 44 (this host) | Debian 13 (container) |
|---|---|---|
| Package builds | yes (`rpmbuild` present) | yes (deb built on Fedora, no `dpkg-deb` needed) |
| Metadata and dependency list | inspected, real install resolves | inspected, real install resolves |
| Install | yes (clean container, 47 s) | yes (clean container, 76 s) |
| Upgrade over existing package | yes, 0.1.0 → 0.1.1 in place | yes, 0.1.0 → 0.1.1 in place |
| Removal keeps user data | yes (`dnf remove`, `rpm -e`) | yes (`apt remove`, `dpkg -r`) |
| Desktop entry validity | `desktop-file-validate` | `desktop-file-validate` |
| File associations and launcher open | `.desktop` carries `Exec=linote %f` and both MIME types; Dolphin's Open With opened an extensionless text file on the real desktop | same entry; a cold launch of an extensionless file and a forwarded second launch were verified headlessly |
| Launch from package | yes — from the application menu on Fedora 44, and headless under Xvfb | headless under Xvfb only |
| File dialogs, print/PDF, spell check from package | not exercised (verified on the development build) | no |
| AppImage launch | yes — the published 0.1.2 asset built by the workflow starts under Xvfb and opens a note | same published asset, same result once the desktop libraries are installed |
| Build provenance | PASS — the public attestation API returns a SLSA v1 statement for the DEB, RPM, AppImage and `install.sh` of v0.1.2, binding each digest to this repository, `release.yml` and commit `49630a8` | same statement |

Upgrade, removal and the seeded data directory were checked by digest in both container
round-trips; the earlier note that only a same-version reinstall had been tried is
superseded.

Runtime compatibility is claimed only where a package was installed and launched. Everything else
is recorded as unverified here and in [NATIVE_VERIFICATION.md](NATIVE_VERIFICATION.md).

## Known limitations

- The AppImage bundles WebKitGTK 4.1 but still needs ordinary desktop libraries (fontconfig,
  HarfBuzz, FriBidi, EGL/GLES); it is not portable to a minimal system without them.
- The AppImage reuses the DEB data directory, so its embedded entry also carries
  `Exec=linote %f` and both MIME types; the AppDir root symlink points at that entry.
- The package is named `li-note` while the file names are `LiNote-…` (Tauri's derivation).
- Downgrades are unsupported: an older build refuses a database written by a newer schema. Take a
  backup before downgrading.
- Build provenance covers only files built by the release workflow; a locally built package has
  checksums only, and no GPG signature is attached. Verify with `gh attestation verify` and use
  the official release page.
- ARM64 has no build, package or runtime validation and is not advertised.
