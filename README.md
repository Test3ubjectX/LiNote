# LiNote

LiNote is a lightweight, local-first Linux notepad. One window, a tab for each note, plain or rich
text, and no account, cloud or telemetry: your writing stays on your machine and is saved
automatically. Files open and save as standard `.txt` or `.md`.

## Install

x86_64 packages for Fedora and Debian/Ubuntu, plus an AppImage. Copy one line into a terminal.

**Fedora**

```bash
sudo dnf install https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.0/LiNote-0.1.0-1.x86_64.rpm
```

**Debian / Ubuntu**

```bash
curl -fLO https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.0/LiNote_0.1.0_amd64.deb && sudo apt install ./LiNote_0.1.0_amd64.deb
```

**AppImage**

```bash
curl -fLO https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.0/LiNote_0.1.0_amd64.AppImage && chmod +x LiNote_0.1.0_amd64.AppImage && ./LiNote_0.1.0_amd64.AppImage
```

The AppImage uses your distribution's WebKitGTK 4.1 runtime (`webkit2gtk4.1` on Fedora,
`libwebkit2gtk-4.1-0` on Debian and Ubuntu).

**Checksum-verified install** — detects your distribution, checks the download against
`SHA256SUMS`, and asks before using `sudo`. [Read the script](scripts/release/install.sh) first.

```bash
curl -fsSLO https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.0/install.sh && bash install.sh --base-url https://github.com/Test3ubjectX/LiNote/releases/download/v0.1.0 --version 0.1.0 --install
```

Start LiNote from your application menu, or run `linote`.

## Screenshots

![LiNote in the light theme](docs/screenshots/linote-workspace-light-preview.png)

![LiNote in the dark theme](docs/screenshots/linote-workspace-dark-preview.png)

![LiNote in a narrow window](docs/screenshots/linote-workspace-narrow-preview.png)

## Licence

LiNote is free software under the GNU General Public License, version 3 or later
(`GPL-3.0-or-later`). See [LICENSE](LICENSE).
