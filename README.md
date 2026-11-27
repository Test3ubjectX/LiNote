# LiNote

LiNote is a lightweight, local-first Linux notepad. One window, a tab for each note, plain or rich
text, and no account, cloud or telemetry: your writing stays on your machine and is saved
automatically. Notes open and save as standard `.txt` or `.md` files, including from your file
manager.

## Install

x86_64 packages for Fedora and Debian/Ubuntu, plus an AppImage. Copy one line into a terminal.

**Fedora**

```bash
sudo dnf install https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.2/LiNote-0.1.2-1.x86_64.rpm
```

**Debian / Ubuntu**

```bash
curl -fLO https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.2/LiNote_0.1.2_amd64.deb && sudo apt install ./LiNote_0.1.2_amd64.deb
```

**AppImage**

```bash
curl -fLO https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.2/LiNote_0.1.2_amd64.AppImage && chmod +x LiNote_0.1.2_amd64.AppImage && ./LiNote_0.1.2_amd64.AppImage
```

The AppImage bundles GTK 3, WebKitGTK 4.1 and JavaScriptCore itself and loads them from the
bundle; it still needs the ordinary desktop libraries a normal system already has (fontconfig,
HarfBuzz, FriBidi, EGL/GLES).

**Checksum-verified install** — detects your distribution, checks the download against
`SHA256SUMS`, and asks before using `sudo`. [Read the script](scripts/release/install.sh) first.

```bash
curl -fsSLO https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.2/install.sh && bash install.sh --base-url https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.2 --version 0.1.2 --install
```

Every download also carries GitHub build provenance, so you can check that the file was built
from this repository's release workflow:

```bash
gh attestation verify LiNote-0.1.2-1.x86_64.rpm --repo Test3ubjectX/LiNote
```

Start LiNote from your application menu, or run `linote`.

Installing LiNote does not take over `.txt` or `.md` files. To make it the default, open
**Settings → Default app** and press **Make LiNote the default**; the panel shows which of the two
types LiNote currently opens. An AppImage must be integrated with your desktop first.

## Updating

LiNote checks for a newer release at most once a day and only notifies you; it never downloads or
installs anything. Check immediately with **Help → Check for updates…**. To upgrade, use the same
method you installed with — your notes and settings are kept.

**Fedora**

```bash
sudo dnf install https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.2/LiNote-0.1.2-1.x86_64.rpm
```

**Debian / Ubuntu**

```bash
curl -fLO https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.2/LiNote_0.1.2_amd64.deb && sudo apt install ./LiNote_0.1.2_amd64.deb
```

**AppImage** — download the new file and use it in place of the old one:

```bash
curl -fLO https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.2/LiNote_0.1.2_amd64.AppImage && chmod +x LiNote_0.1.2_amd64.AppImage
```

**Checksum-verified installer** — the same script upgrades an existing install:

```bash
curl -fsSLO https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.2/install.sh && bash install.sh --base-url https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.2 --version 0.1.2 --install
```

## Uninstalling

The package is named `li-note` (the application is LiNote and the command is `linote`).

**Fedora**

```bash
sudo dnf remove li-note
```

**Debian / Ubuntu**

```bash
sudo apt remove li-note
```

**AppImage** — delete the file you downloaded; nothing was installed system-wide.

Removing the package never deletes your notes. To remove the notes and settings as well, delete
the data directory (this cannot be undone):

```bash
rm -rf ~/.local/share/dev.linote.app
```

## Screenshots

![LiNote in the light theme](docs/screenshots/linote-workspace-light-preview.png)

![LiNote in the dark theme](docs/screenshots/linote-workspace-dark-preview.png)

![LiNote in a narrow window](docs/screenshots/linote-workspace-narrow-preview.png)

## Licence

LiNote is free software under the GNU General Public License, version 3 or later
(`GPL-3.0-or-later`). See [LICENSE](LICENSE).
