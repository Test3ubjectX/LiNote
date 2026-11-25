# Performance Baseline

Measured on the development machine during Phase 6. These are observed numbers, not
targets, and no optimisation was applied based on them: every measured path is well
inside the range where a user perceives no delay. The numbers exist so a future
regression can be recognised and so claims in the README stay honest.

## Environment

| Item | Value |
|---|---|
| OS | Fedora Linux 44 (KDE Plasma), Wayland session |
| CPU / RAM | AMD64 desktop, 16 GiB |
| Node.js | 24.22.3 |
| Rust | 1.100.0 (release profile: `opt-level="s"`, LTO, strip, panic=abort) |
| GTK / WebKitGTK | 3.24.52 / 2.54.2 |
| SQLite | 3.51.2 (bundled `rusqlite` 0.43) |
| Build | release (`npm run tauri:build -- --no-bundle`, `cargo test --release`) |

## Method

- **Engine** (`src/editor/perf.test.ts`): opt-in Vitest test, deterministic
  generated documents, warm-up followed by N timed iterations with
  `performance.now()`. Run:
  `LINOTE_PERF=1 npx vitest run src/editor/perf.test.ts`
- **Persistence** (`crates/linote-store/tests/perf.rs`): ignored Rust test against a
  real file database in an optimised build. Run:
  `cargo test -p linote-store --release --test perf -- --ignored --nocapture`
- **Backup/restore** (`src-tauri/src/backup.rs`): ignored Rust test, same workspace.
  Run: `cargo test -p linote --release --lib backup::tests::backup_performance -- --ignored --nocapture`
- **Startup** (`scripts/perf/startup.sh`): launches the release binary with
  `LINOTE_STARTUP_TRACE=1` and measures wall-clock from spawn to the first
  workspace snapshot being served.
- Documents are generated from a fixed vocabulary; "50,000 words" is one paragraph
  of 50,000 words for persistence tests and 500 paragraphs for engine tests.

## Engine (pure TypeScript, no DOM)

| Operation | ms/op |
|---|---|
| Project 5,000 words | 1.71 |
| Project 50,000 words | 22.17 |
| Reconcile unchanged projection, 5,000 words | 3.61 |
| Reconcile unchanged projection, 50,000 words | 47.84 |
| Statistics, 50,000 words | 7.94 |
| Literal search, 50,000 words, no match | 0.06 |
| Literal search, 50,000 words, many matches | 0.11 |
| Rich (per-block) search, 50,000 words | 0.39 |
| Spell candidate extraction, 50,000 words | 9.83 |
| Markdown decode ~5,000 words | 0.85 |
| Markdown encode 5,000 words | 0.22 |
| Canonical serialize 50,000 words | 0.63 |
| Canonical envelope parse 50,000 words | 0.34 |

## Persistence (SQLite, release build)

Workspace: 21 notes (20 × 5,000 words plus one 50,000-word note).

| Operation | Time |
|---|---|
| Create 21 notes | 5.04 ms total |
| Save note, 5,000 words (first revision) | 0.09 ms |
| Save note, 5,000 words (subsequent revision) | 0.15 ms |
| Save note, 50,000 words | 0.65 ms |
| Save tab view (cursor/scroll) | 0.015 ms |
| Set active tab | 0.06 ms |
| Load workspace (21 notes) | 1.90 ms |
| Load settings | 0.016 ms |
| Save setting | 0.032 ms |
| SQLite online backup snapshot | 1.47 ms |
| Reopen existing database + integrity check | 0.66 ms |
| Database size after WAL checkpoint | ~1.6 MB |

## Backup and restore

Same 21-note workspace.

| Operation | Time |
|---|---|
| Create backup (snapshot, ZIP, self-validation) | 9.50 ms |
| Validate backup (extract, migrate, integrity) | 2.08 ms |
| Apply restore (safety copy, replace, integrity) | 17.59 ms |
| Archive size (deflated) | 51,714 bytes |

## Startup (release binary, KDE Wayland)

| Scenario | Backend ready | Workspace served | Wall clock |
|---|---|---|---|
| Fresh empty workspace | 90–94 ms | 350–374 ms | 399–424 ms |
| Restored workspace (3 notes incl. 60 paragraphs) | 84–93 ms | 309–323 ms | 357–380 ms |

Startup is dominated by GTK/WebKit initialisation and page load, not by SQLite
(backend ready in ~90 ms; the workspace query is ~2 ms). Restoring a populated
workspace adds no measurable startup cost at this size.

## Interpretation

- **Typing is not near any limit.** Autosave is 0.09–0.65 ms, tab-view saves are
  microseconds, and typing itself is handled by ProseMirror/textarea without a full
  document projection.
- **Mode switching is the most expensive user action** on very large documents:
  projecting and reconciling 50,000 words costs ~48 ms once. It is user-initiated and
  does not repeat per keystroke.
- **Search is effectively free** (0.06–0.11 ms at 50,000 words) because it is a
  literal scan over the existing text with no second document representation.
- **Spell checking is the largest repeated background cost** (~10 ms of candidate
  extraction at 50,000 words) but runs 450 ms after typing stops and only sends
  uncached words to the backend.
- **Backup and restore are fast enough to stay synchronous-ish from the user's
  point of view** (tens of milliseconds for a realistic workspace), and still run on
  Rust worker threads rather than the UI thread.
- **PDF export** is bounded by WebKit's print engine. A 7-page A4 document with
  headings, lists, marks and Unicode was produced successfully; the probe measured
  file production rather than milliseconds (the platform dialog path is interactive).

## Informal targets for future work

Derived from the measurements above and typical desktop expectations, not from an
external requirement:

| Area | Reasonable ceiling |
|---|---|
| Autosave per edit (50,000 words) | < 5 ms |
| Keystroke handling | no full-document work per keystroke |
| Startup to usable editor | < 1 s |
| Search update on 50,000 words | < 20 ms |
| Mode switch on 50,000 words | < 100 ms |
| Backup of a realistic workspace | < 500 ms |

No Phase 6 change was made to chase these: current results are already inside them.
The only optimisation-related hardening was bounding work rather than speeding it up
(spell chunking, archive/entry size limits, streaming hashes instead of reading a
whole database into memory).
