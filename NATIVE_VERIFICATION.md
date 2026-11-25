# Native Desktop Verification

What was exercised on the real Tauri/WebKitGTK desktop build during Phase 6, what
could not be, and the exact manual steps that remain.

**Environment:** Fedora 44, KDE Plasma 6 on Wayland, 2560×1440, release build at
`target/release/linote`, isolated data directory per test (`XDG_DATA_HOME`), WebKitGTK
2.54.2, Hunspell `en_US`.

**Automation limits (why some rows say “not executable”):** this machine has no
`xdotool`, `ydotool`, `wtype` or `kdotool`, no `tesseract`, and no passwordless
`sudo`. Under a Wayland session there is no supported way for an agent to click GTK
menus or answer native dialogs. Screenshots were captured with `spectacle`; PDFs were
inspected with `pdfinfo`/`pdftotext`; the database with `sqlite3`.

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
| 8 | Load-failure visibility | seeded a BLOB in a TEXT column | PASS — after the Phase 6 fix, an alert is shown instead of a silent empty state |
| 9 | Plain-mode rendering and spell checking | seeded plain note, screenshot crop | PASS — red wavy underlines on `wrld`, `helo`; flagged words identical to `hunspell -l en_US` for a 7-word sample |
| 10 | Spell dictionary availability | installed `en_US` | PASS — loaded, checked, suggests |
| 11 | Editor font size/family setting applies | `editorFont: mono`, size 20 in SQLite | PASS — editor renders monospaced at the larger size |
| 12 | Crash recovery | `kill -9` while running, then relaunch | PASS — `PRAGMA integrity_check` = ok, 3 tabs intact, relaunch serves workspace in ~360 ms |
| 13 | Single-instance | second launch while first runs | PASS at process level — second exits 0, process count stays 1, first stays alive |
| 14 | PDF export pipeline (platform) | WebKitGTK print probe with the app's print CSS | PASS — 7-page A4 PDF, Unicode/headings/lists/marks preserved, correct pagination |
| 15 | Backup restore determinism | Rust integration tests on real archives | PASS — snapshot, validate, apply, rollback, interrupted recovery |
| 16 | File permissions | `ls -l` after launch | PASS — data dir 0700; db/wal/shm 0600 |

The PDF probe used the same `PrintOperation` settings as `printing.rs`
(`output-uri`, `output-file-format=pdf`, A4, 18/16 mm margins) and the real
`@media print` rules from `src/ui/styles/editor.css`. It validates the platform
pipeline and the print stylesheet, **not** the menu → command wiring.

`pdfinfo`: `Pages: 7`, `Page size: 595 x 842 pts (A4)`. `pdftotext`: “Grüße”, “café”,
“naïve Unicode”, “Section 45” all present; the link is text, not a `/Annots`
annotation.

## Not executable in this environment

These require clicking GTK menus or answering native file dialogs:

| # | Check | Why not |
|---|---|---|
| A | File → Open / Import / Save / Save As with native dialogs (Phase 4) | Needs clicks in GTK file chooser |
| B | File → Print… and the native print dialog | Needs menu click + dialog |
| C | File → Export to PDF… through the app command and `.pdf` save dialog | Needs menu click + dialog |
| D | File → Backup… / Restore from backup… through the app | Needs menu click + dialogs + confirmation |
| E | Spell context menu: suggestions, Ignore, Add to dictionary | Needs right-click |
| F | Find/replace bar driven by real clicks (behaviour covered by Vitest + Playwright) | Needs clicks |
| G | Second-instance window raise/focus | Needs visual confirmation of focus |
| H | Appearance panel interactions (theme/accent/font widgets) | Needs clicks; values verified by setting them directly |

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
5. **Spell** — toggle in Tools, change language, right-click a misspelled word,
   accept a suggestion, Ignore, Add to dictionary, restart and confirm the personal
   word persists.
6. **Single instance** — with LiNote open, launch the binary again from a terminal;
   confirm the existing window is raised and no second window appears.

Record the result of each step; do not mark a step passed without performing it.
