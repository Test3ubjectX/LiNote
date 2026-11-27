# Native Desktop Verification

What was exercised on the real Tauri/WebKitGTK desktop build during verification, what
could not be, and the exact manual steps that remain.

**Environment:** Fedora 44, KDE Plasma 6 on Wayland, 2560×1440, release build at
`target/release/linote`, isolated data directory per test (`XDG_DATA_HOME`), WebKitGTK
2.54.2, Hunspell `en_US`.

**Automation limits (why some rows say “not executable”):** this machine has no
`xdotool`, `ydotool`, `wtype` or `kdotool`, no `tesseract`, and no passwordless
`sudo`. The session sets `NO_AT_BRIDGE=1`, which hides GTK apps from AT-SPI; launching
the build with `env -u NO_AT_BRIDGE` exposes the WebKit content, and `pyatspi` can then
activate buttons and read toggle states (rows 22–23). It still cannot drag the
pointer, right-click, or answer a native file dialog. Screenshots were captured with
`spectacle`; PDFs were inspected with `pdfinfo`/`pdftotext`; the database with
`sqlite3`.

## Verified on the real desktop build

| # | Check | Method | Result |
|---|---|---|---|
| 1 | Cold start, empty workspace | launch + screenshot + startup trace | PASS — window renders, ~400 ms to first workspace |
| 2 | Release build under hardened CSP still reaches the backend | launch; workspace persists | PASS — IPC works, no CSP violation (UI would fall back to the preview store otherwise) |
| 3 | Workspace restoration: 3 tabs, order, active tab | seeded SQLite, relaunch | PASS — tabs and active tab restored |
| 4 | Canonical rich rendering | screenshot | PASS — H1, bold, italic, link, underline, strikethrough, bullets, wrapped paragraph, Unicode (Grüße/café/naïve) |
| 5 | Light and dark themes, accent | screenshot both | PASS — correct contrast and accent in each |
| 6 | Status bar statistics | screenshot | PASS — “Ln/Col”, words, characters, mode, UTF-8, zoom, save state |
| 7 | Per-tab failure isolation | seeded one invalid document | PASS — bad tab dropped with a visible per-tab warning; other tabs load |
| 8 | Load-failure visibility | seeded a BLOB in a TEXT column | PASS — after the fix, an alert is shown instead of a silent empty state |
| 9 | Plain-mode rendering and spell checking | seeded plain note, screenshot crop | PASS — red wavy underlines on `wrld`, `helo`; flagged words identical to `hunspell -l en_US` for a 7-word sample |
| 10 | Spell dictionary availability | installed `en_US` | PASS — loaded, checked, suggests |
| 12 | Crash recovery | `kill -9` while running, then relaunch | PASS — `PRAGMA integrity_check` = ok, 3 tabs intact, relaunch serves workspace in ~360 ms |
| 13 | Single-instance | second launch while first runs | PASS at process level — second exits 0, process count stays 1, first stays alive |
| 14 | PDF export pipeline (platform) | WebKitGTK print probe with the app's print CSS | PASS — 7-page A4 PDF, Unicode/headings/lists/marks preserved, correct pagination |
| 15 | Backup restore determinism | Rust integration tests on real archives | PASS — snapshot, validate, apply, rollback, interrupted recovery |
| 16 | File permissions | `ls -l` after launch | PASS — data dir 0700; db/wal/shm 0600 |
| 17 | New-tab control follows the last tab | screenshot of the tab strip | PASS — `+` sits immediately after the open tab, not at the window edge |
| 18 | Toolbar selects align; colour palette reachable | screenshot of the toolbar | PASS — font, size and paragraph selects share height and baseline; colour triggers show the active colour |
| 19 | Hairline chrome dividers | screenshot | PASS — tab strip, menu bar, toolbar and status bar separators are a faint hairline rather than a drawn border |
| 19a | Note fills the editor width | screenshot | PASS — text begins 16 px from the window edge; no centred 840 px column |
| 20 | Appearance panel is theme and accent only | Playwright (real browser UI) | PASS — the editor-text group is gone; theme/accent still apply and persist |
| 21 | New tab opens in plain-text mode | Playwright `opens new tabs in plain-text mode by default` | PASS — plain editor and `Plain text` status; Verified in the real UI, not by a native click |
| 22 | New tab opens in plain-text mode (native window) | AT-SPI: activate `New tab`, read the `Plain` toggle and the editor role | PASS — a second tab appears with `Plain` pressed and the `Plain-text editor` entry exposed |
| 23 | OS title bar removed; controls work | screenshots + AT-SPI on the real window | PASS — no compositor title bar; `Maximise window` becomes `Restore window` and back; `Close window` flushed and exited (`pgrep` = 0) |
| 24 | Taskbar/window icon is the LiNote notepad, not the Wayland fallback | Wayland protocol trace (`WAYLAND_DEBUG=1`), packaged entry and icon digests, and the product owner's confirmation after the 0.1.1 reinstall | PASS — the release binary sets `xdg_toplevel.set_app_id("linote")`, and 0.1.1 installs exactly one entry, `LiNote.desktop`, with `StartupWMClass=linote` and `Icon=linote`. The four packaged PNGs are byte-identical to `src-tauri/icons` (D-059), `kiconfinder6 linote` resolves the 256 px file, and no entry references the old `linote-3d`/`linote-orange` icons; the stale user-level `dev.linote.app.desktop` that shadowed the package is gone. Plasma maps the app id to that entry through `StartupWMClass`, which is how the stale dev entry was being matched before. The product owner saw the stacked-sheet icon on the taskbar |
| 25 | Drag the window; resize from every edge | needs pointer drag | NOT RUN — `start_dragging`/`start_resize_dragging` paths are wired but cannot be injected here |
| 26 | App mark before the first tab; muted orange accent | active-window screenshot | PASS for placement and accent — the mark sits left of the first tab, and the tab line / mode switch / status dot use `#efa97e` in dark mode. The screenshot predates D-059; the mark now draws the stacked sheets, guarded by `AppMark.test.tsx` |
| 27 | Menu bar holds File, Edit, View, Help only; spell checking under Edit | active-window screenshot + AT-SPI on the real window | PASS — no Tools or Format triggers; opening Edit shows `Disable spell checking` and `Spell check settings…` |
| 28 | Rounder chrome: pill tabs, circular toolbar targets, capsule mode switch, save pill | light/dark screenshots of the real bundle in Chromium + native dark window screenshot | PASS — active tab is an accent-tinted chip, groups are separated by space, the status line ends in a save pill |
| 29 | Each menu opens under its trigger and stays inside the window | Playwright `opens the Help menu under its trigger, inside the window` + native Help screenshot | PASS — Help panel x equals the trigger's left edge, its right edge stays inside the viewport, and the panel draws no focus ring of its own |
| 30 | A note opens from the launcher and from a second launch | headless `fedora:44` container, real release binary: `linote /notes/one.txt`, then `linote /notes/two.md`, then `linote /notes/ignore.html` | PASS — the first launch opens one.txt and keeps running, the second exits 0 and the running window opens two.md, and the unsupported `.html` argument is ignored. The database records exactly the two notes and two tabs |
| 31 | The packages hand the chosen file to the binary | extracted `LiNote.desktop` from the built DEB, RPM and AppImage | PASS — `Exec=linote %f`, `MimeType=text/plain;text/markdown`, `StartupWMClass=linote`; the association is `Editor` with no default handler claimed. The AppImage reuses the DEB data directory and carries the same entry |
| 32 | An extensionless text file opens as plain text | headless `fedora:44` container, real release binary: `linote /notes/Idiums`, then `linote /notes/ordinary.txt`, then `linote /notes/ignore.html` | PASS — the extensionless file and the `.txt` both open and are stored as `external_format = txt`, the `.html` argument is still refused, and one instance served both files (D-062) |
| 33 | The Debian package starts and opens launcher paths on Debian 13 | `debian:trixie` container with Xvfb: install the built DEB, then `linote /notes/Idiums`, `linote /notes/plain.txt`, `linote /notes/ignore.html` | PASS — the installed binary starts, the second launch hands over, both text files are stored as `external_format = txt`, `.html` is refused and two tabs remain. The entry validates and carries `%f`. Dialogs, printing and a real desktop session are still unverified |
| 34 | Dolphin's Open With opens an extensionless text file in LiNote | real Fedora 44 KDE Plasma 6 desktop, rebuilt 0.1.1 RPM installed; right-click `Idiums` → Open With → LiNote | PASS — the product owner confirmed the tab opens with the file. A launcher probe had recorded the exact argument (`/home/test3ubjectx/Desktop/Idiums`) before the fix, which is why the extensionless case was missing |
| 35 | Published artifacts carry build provenance | release run 46030847816 for tag `v0.1.2`: the build job's **Attest the release artifacts** step, then the downloaded assets checked against `SHA256SUMS` and each digest queried through the public attestation API | PASS — all four assets verify against `SHA256SUMS`, and `/repos/Test3ubjectX/LiNote/attestations/sha256:<digest>` returns one attestation each. Its DSSE payload is a SLSA v1 statement listing the RPM, AppImage, DEB and `install.sh` with those digests, provenance of `refs/tags/v0.1.2` from `.github/workflows/release.yml` in `Test3ubjectX/LiNote`, resolved to commit `49630a8`. `gh` is not installed on this host, so the statement was read from the API instead of `gh attestation verify`; the command in the README is the same check with the signature chain validated (D-064) |
| 36 | The default-app control reads and changes both text associations | real Fedora 44 KDE session, `target/release/linote` built from this tree, isolated `XDG_DATA_HOME`/`XDG_CONFIG_HOME` with the shipped `LiNote.desktop`; Settings opened and **Make LiNote the default** pressed through AT-SPI | PASS — with only `text/plain` set, the panel read “Plain text: LiNote, Markdown: Another app” and offered the button; after the click both read LiNote, the button disappeared and the panel confirmed both types, and the isolated `mimeapps.list` plus `xdg-mime query default` reported `LiNote.desktop` for both MIME types. The installed package is still 0.1.1, so the same click on an installed 0.1.2 is the remaining release check (D-065) |
| 37 | The published AppImage starts and opens a note on both distributions | the 0.1.2 AppImage downloaded from the release, run in `fedora:44` and `debian:trixie` containers under `dbus-run-session -- xvfb-run` with an isolated `XDG_DATA_HOME`, `APPIMAGE_EXTRACT_AND_RUN=1`, and the README's ordinary desktop libraries installed | PASS — on both images the process stays up, creates `dev.linote.app/linote.db` with the WebKit sandbox enabled, and stores the note it was given as `one.txt`, `external_format = txt`. The CI build is smaller than the local one (83.8 MB against 116.7 MB) because it links the Ubuntu 24.04 libraries (ICU 74) rather than Fedora's (ICU 77); the bundled set still contains GTK 3, WebKitGTK 4.1, the WebKit processes and the injected bundle, just at `usr/lib/x86_64-linux-gnu` paths |

The PDF probe used the same `PrintOperation` settings as `printing.rs`
(`output-uri`, `output-file-format=pdf`, A4, 18/16 mm margins) and the real
`@media print` rules from `src/ui/styles/editor.css`. It validates the platform
pipeline and the print stylesheet, **not** the menu → command wiring.

Rows 17–19 were captured after the interface refinements below. Row 21 is a Playwright
assertion; row 22 repeats it on the real window through AT-SPI, which is the stronger
check. Row 24 is established from the shipped package, the released binary's Wayland
app id and the matching icon digests, and was confirmed on the taskbar by the product
owner after the 0.1.1 reinstall.

`pdfinfo`: `Pages: 7`, `Page size: 595 x 842 pts (A4)`. `pdftotext`: “Grüße”, “café”,
“naïve Unicode”, “Section 45” all present; the link is text, not a `/Annots`
annotation.

## Packages, installer and update check

| Check | Result |
|---|---|
| RPM install in a clean `fedora:44` container | PASS — `dnf install` from a local file completes in 47 s and pulls `webkit2gtk4.1`, `gtk3` and the rest from the Fedora repositories; `rpm -q li-note` reports `0.1.0-1`. The package has no scriptlets, so install, upgrade and erase are pure file operations |
| RPM in-place upgrade 0.1.0 → 0.1.1 in a clean container | PASS — a 0.1.0 package rebuilt from tag `v0.1.0` is replaced by the published 0.1.1 package in one `dnf upgrade` transaction. Afterwards `rpm -q li-note` reports `0.1.1-1`, exactly one package is registered, the binary digest changes, `rpm -V` is silent and every packaged path exists. Both versions package the same eight paths |
| RPM upgrade and removal leave user data untouched | PASS — a seeded `~/.local/share/dev.linote.app` (`linote.db` plus `localstorage/prefs`) is byte-identical after the install, after the upgrade and after removal |
| RPM removal, `dnf remove` and `rpm -e` | PASS — both unregister the package and remove `/usr/bin/linote`, `LiNote.desktop` and all four icon sizes; notes and settings stay. An empty `/usr/share/licenses/li-note/` directory remains, which is cosmetic |
| DEB install in a clean `debian:trixie` container | PASS — `apt install` of a local file completes in 76 s, pulls `libwebkit2gtk-4.1-0` and `libgtk-3-0`, and installs `0.1.0`; the package has no maintainer scripts |
| DEB in-place upgrade 0.1.0 → 0.1.1 | PASS — `apt install` over the installed 0.1.0 completes in 1 s (`Unpacking li-note (0.1.1) over (0.1.0)`), reports `0.1.1`, replaces the binary and leaves one installation. Notes and settings stay byte-identical |
| DEB removal, `apt remove` and `dpkg -r` | PASS — both unregister the package and remove the binary, desktop entry and all four icon sizes; notes and settings stay byte-identical |
| Headless launch from the installed DEB | PASS — under `xvfb-run` with a D-Bus session the process starts with the WebKit sandbox enabled, stays up and creates `dev.linote.app/linote.db` in an isolated `XDG_DATA_HOME`. Menus, dialogs and print still need a desktop session |
| Desktop entry validity | PASS — `desktop-file-validate` on the entry extracted from the RPM |
| DEB dependency resolution | PASS — the real install above resolves the declared dependencies; the earlier `apt-get install -s` simulation agrees |
| AppImage launch | PASS — started on Fedora 44 Wayland from the build directory with an isolated `XDG_DATA_HOME`, and from the published `LiNote_0.1.1_amd64.AppImage` in a `debian:trixie` container with WebKitGTK installed; both created `dev.linote.app/linote.db` and stayed running |
| AppImage dependency set | PASS with a caveat — the bundle ships GTK 3, WebKitGTK 4.1 and JavaScriptCore, and the running process maps those bundled libraries even on a host without WebKitGTK. The bundler excludes ordinary desktop libraries: a bare `debian:trixie` fails on `libfribidi.so.0`, and with fontconfig, HarfBuzz, FriBidi, EGL, GLESv2, libgpg-error and libcom-err installed it starts and creates its database. Not self-contained |
| Install a package on this desktop and launch from the menu | PASS — in-place RPM upgrade from 0.1.0 to 0.1.1 on Fedora 44 (KDE Plasma 6, Wayland), then launched from the menu. `rpm -q li-note` reports `0.1.1-1.x86_64` and `rpm -V li-note` reports no modified packaged files; the product owner confirmed the upgraded application starts and works normally, with existing notes and settings preserved |
| RPM in-place upgrade keeps user data | PASS — the upgrade replaced only packaged files; `~/.local/share/dev.linote.app/linote.db` and the restored session survived, and the 0.1.1 window opens without the earlier startup flash |
| Debian 13 desktop dialogs, print and spell check from the package | **Not run** — no Debian desktop session; the headless launch above covers startup only |
| Update check against a published manifest | **Not yet observed** — `update.json` is published for v0.1.1 and points 0.1.0 installs at the release page, but no scheduled in-app check has been observed against it; parsing, ordering and rejection rules are covered by Rust unit tests and the dialog by Vitest |

The round-trip used `fedora:44` with both packages mounted read-only: `dnf install` of a
0.1.0 package rebuilt from tag `v0.1.0` (no 0.1.0 package is downloadable any more),
`dnf upgrade` to the published 0.1.1 package, `dnf remove li-note`, then a reinstall and
`rpm -e li-note`, with `sha256sum` over a pre-seeded data directory after every step.
Installing into a container proves the package and its dependency metadata; it cannot
prove a desktop launch or the tray and taskbar appearance.

Row 30 used the release binary mounted into the container; the package entry was checked
by extracting it from the built bundles. The desktop entry is generated from
`packaging/li-note.desktop`, so a missing `%f` would fail the release test rather than a
manual check. Row 33 is a containered Debian 13 runtime check, not a desktop session:
native dialogs, printing and a real Debian desktop remain outstanding.

The Debian round-trip used `debian:trixie` with the same sequence
(`apt install` 0.1.0, `apt install` 0.1.1, `apt remove`, reinstall, `dpkg -r`) and added a
headless start: `dbus-run-session -- xvfb-run -a linote` with an isolated `XDG_DATA_HOME`
starts the binary with the WebKit sandbox enabled and creates the database. The published
AppImage was checked the same way, and in a container without WebKitGTK the running process
maps the bundle's own `libwebkit2gtk-4.1.so.0` and `libjavascriptcoregtk-4.1.so.0`.

## Not executable in this environment

These require clicking GTK menus or answering native file dialogs:

| # | Check | Why not |
|---|---|---|
| A | File → Open / Import / Save / Save As with native dialogs | Needs clicks in GTK file chooser |
| B | File → Print… and the native print dialog | Needs menu click + dialog |
| C | File → Export to PDF… through the app command and `.pdf` save dialog | Needs menu click + dialog |
| D | File → Backup… / Restore from backup… through the app | Needs menu click + dialogs + confirmation |
| E | Spell context menu: suggestions, Ignore, Add to dictionary | Needs right-click |
| F | Find/replace bar driven by real clicks (behaviour covered by Vitest + Playwright) | Needs clicks |
| G | Second-instance window raise/focus | Needs visual confirmation of focus |
| H | Appearance panel interactions (theme/accent/font widgets) | Needs clicks; values verified by setting them directly |

AT-SPI can activate menu items and buttons when the app is launched with
`NO_AT_BRIDGE` unset, so these are now reachable in principle; they were not re-run
this round because the dialogs behind them still need a person to choose paths and
confirm.

Their logic paths are covered by automated tests: controller-level file flows with an
injected file service, backup/restore integration tests, print-HTML tests, and
Playwright find/replace. What remains unproven is the thin native wiring.

## Manual procedure (≈15 minutes)

Run `npm run tauri:dev` and use disposable files in `/tmp`.

1. **Open/Import/Save/Save As** — open a `.txt` and a `.md`; edit; Ctrl+S; Save As to
   another folder; cancel a dialog and confirm nothing changes; restart and confirm
   the association is remembered; edit the file in another editor and confirm the
   conflict prompt appears; make the target read-only and confirm the save fails
   without marking the note saved.
2. **Print** — empty note, short note, long note (the 60-paragraph fixture); check
   white background, no chrome, no search/spell underlines, page breaks.
3. **PDF** — export the same three; open the files; confirm Unicode, headings,
   lists, bold/italic/underline/strike; confirm the file lands at the chosen path
   with `.pdf`; confirm the tab still shows the same TXT/MD association and saved
   state.
4. **Backup/restore** — create several notes (rich, plain, temporary, file-linked),
   reorder tabs, change theme; Backup; change content again; Restore; confirm the
   confirmation dialog, then that the pre-backup state returns after reload; restart
   and confirm persistence. Then point Restore at a truncated `.linote-backup` and
   confirm it is rejected without touching the workspace.
5. **Spell** — toggle in Edit, change language, right-click a misspelled word,
   accept a suggestion, Ignore, Add to dictionary, restart and confirm the personal
   word persists.
6. **Single instance** — with LiNote open, launch the binary again from a terminal;
   confirm the existing window is raised and no second window appears.

**Taskbar icon on Wayland:** the compositor matches a window to a desktop entry by app
id. LiNote's window sets `xdg_toplevel.set_app_id("linote")` (measured with
`WAYLAND_DEBUG=1`), and Plasma resolves the entry through `StartupWMClass=linote`, which
is how the packaged `LiNote.desktop` matches. With no matching entry, a raw
`target/release/linote` launch shows the compositor's generic glyph. On a machine with
the package installed no extra entry is needed; for a bare checkout, install a
development entry once (paths must match this checkout):

```bash
for size in 32x32 128x128 256x256 512x512; do install -d ~/.local/share/icons/hicolor/$size/apps; done
install -m644 src-tauri/icons/32x32.png ~/.local/share/icons/hicolor/32x32/apps/linote-stack.png
install -m644 src-tauri/icons/128x128.png ~/.local/share/icons/hicolor/128x128/apps/linote-stack.png
install -m644 src-tauri/icons/128x128@2x.png ~/.local/share/icons/hicolor/256x256/apps/linote-stack.png
install -m644 src-tauri/icons/icon.png ~/.local/share/icons/hicolor/512x512/apps/linote-stack.png
printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=LiNote (development)' \
  'Exec=/home/test3ubjectx/Documents/LiNote/target/release/linote' \
  'Icon=linote-stack' 'StartupWMClass=linote' 'Terminal=false' 'Categories=Utility;TextEditor;' \
  > ~/.local/share/applications/linote-dev.desktop
gtk-update-icon-cache -f -t ~/.local/share/icons/hicolor
kbuildsycoca6 --noincremental
```

The entry points at `target/release/linote`, so it only works after a release build. A fresh
checkout or `git clean -fdX` removes `target/` and `node_modules/`; rebuild before launching:

```bash
npm ci
npm run tauri:build -- --no-bundle
```

The desktop file may carry any name; `StartupWMClass=linote` is what ties it to the
window, because the app id is the binary name rather than the Tauri identifier. Keep
`Icon=` pointing at an installed icon. KDE caches icon pixmaps in memory, so replacing
the PNG behind an existing icon name can keep showing the old artwork until the panel
restarts; name a new icon (`linote-stack` here) instead of overwriting one, and run
`kbuildsycoca6` so the new entry is indexed. Artwork shipped inside the package keeps
the stable name `linote`, so after an upgrade that changes the artwork, restart
plasmashell if the old pixmap is still on screen.

Record the result of each step; do not mark a step passed without performing it.
