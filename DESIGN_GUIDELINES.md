# Design Guidelines

LiNote should feel familiar and quick, drawing primarily from Windows Notepad's tabbed workflow while using a modern Linux desktop visual style. The interface keeps the note as the focus. See [README.md](README.md) for product scope and [ARCHITECTURE.md](ARCHITECTURE.md) for UI boundaries.

Phases 1–2 implement the design system, application shell, and production rich/plain editor. The editor is the centrepiece; chrome stays quiet and stable while writing.

## Layout

- One application window, no sidebar, no navigation drawer, no permanent panels.
- Vertical order is fixed:
  1. tab bar at the very top of window content;
  2. menu bar directly below;
  3. compact formatting toolbar;
  4. editor workspace occupying all remaining height;
  5. status bar anchored at the bottom.
- The window uses `height: 100dvh` with a non-scrolling shell; only the editor scrolls.
- The note fills the editor region edge to edge: no centred column and no cap. A small inset (12 px top, 16 px sides) keeps text off the window frame and scrollbar; the editor background spans the full width.
- At narrow widths the tab strip and formatting toolbar scroll horizontally inside their own rows. The page itself never scrolls sideways, and the status bar keeps the active save state visible.
- Tab labels truncate with an ellipsis; the active tab always shows its close control and accent indicator.

## Design tokens

All visual values live in `src/ui/styles/tokens.css` and are consumed through CSS custom properties. Components must not introduce arbitrary colours, spacing, radii, or timings when a token exists.

### Colour

| Token | Purpose |
|---|---|
| `--bg-app` | Window chrome / tab bar background |
| `--bg-surface` | Menu bar, toolbar, menus, popovers |
| `--bg-secondary` | Status bar, secondary controls, subtle fills |
| `--bg-editor` | Writing surface |
| `--bg-hover` | Pointer hover |
| `--bg-active` | Pressed/selected neutral background |
| `--text-primary` | Primary text |
| `--text-secondary` | Secondary labels and status text |
| `--text-muted` | Hints, preview labels, disabled foreground |
| `--border` | Standard separators and control borders |
| `--border-strong` | Stronger dividers and disabled boundaries |
| `--accent` | Active tab chip, focus ring, selected controls. Defaults to muted orange: `#b85c2b` on light, `#efa97e` on dark; the app mark uses the mid tone `#d0854f` |
| `--accent-hover` | Accent hover where a filled accent control is used |
| `--accent-contrast` | Readable foreground on accent fills (computed) |
| `--accent-subtle` | Selected/pressed tint derived from accent |
| `--focus-ring` | Keyboard focus outline (full accent) |
| `--danger` / `--warning` / `--success` | Error, unsaved, saved states |

Light theme uses an off-white application frame (`#eef0f4`), white editor and menus, and dark neutral text. Dark theme is designed independently: deep blue-black chrome, a slightly lifted editor, soft borders, and muted text that remains readable for long writing sessions. It is not an inversion filter.

Accent colours are limited to active state, focus, selection, and small indicators. They are never used as a page background or for every icon. Accent foreground contrast is computed by relative luminance, so amber uses dark text while blue uses white.

### Spacing

`--space-1` 4px · `--space-2` 8px · `--space-3` 12px · `--space-4` 16px · `--space-5` 24px · `--space-6` 32px.

### Corners

The interface is deliberately round: chips, icon targets, the mode switch and the save
pill are full pills, fields and menu rows are softly rounded, and panels are larger still.

`--radius-sm` 8px for fields, small buttons and menu rows · `--radius-md` 10px for
popovers and inline cards · `--radius-lg` 14px for menus, dialogs and the find bar ·
`--radius-window` 14px for the application silhouette ·
`--radius-pill` for tabs, icon targets, segmented controls, swatches and status pills.

A new element takes the radius of its role, never a one-off value. Anything interactive
that floats over the note (menus, the find bar, the colour palette) uses `--radius-lg`.

The application silhouette is rounded too. The native window is transparent (Tauri
`transparent: true`), `html`/`body` paint nothing on the desktop, and `.app-shell`
carries `--radius-window` with `overflow: hidden`. This replaced the earlier
square-corner rule, which existed because a transparent window was not configured:
without it, CSS-rounded corners show black wedges. The browser preview keeps an opaque
page background because it has no desktop behind it.

### Typography

| Token | Value / purpose |
|---|---|
| `--font-ui` | System UI stack (system-ui, Segoe UI, Noto Sans, DejaVu Sans) |
| `--font-editor` | Reserved editor stack; defaults to Noto Sans/system sans |
| `--font-mono` | Developer prototype and shortcuts if needed |
| `--text-2xs` / `--text-xs` / `--text-sm` / `--text-md` / `--text-lg` | 10 / 11 / 12 / 13 / 15px |
| `--text-xl` / `--text-2xl` | 18 / 22px |
| `--editor-font-size` | 15px placeholder for the Phase 2 editor |
| `--weight-regular` / `--weight-medium` / `--weight-semibold` | 400 / 500 / 600 |
| `--leading-tight` / `--leading-normal` / `--leading-relaxed` | 1.2 / 1.5 / 1.65 |

Body UI text is 13px. Menus and toolbar labels are 12px. Status bar text is 11px. Writing text will be 15px with relaxed leading in Phase 2; users will be able to change editor font and size later.

### Other tokens

- Control heights: `--control-sm` 26px, `--control-md` 30px, `--control-lg` 34px.
- Rows: `--tab-height` 40px, `--menubar-height` 32px, `--toolbar-height` 42px, `--statusbar-height` 26px.
- Motion: `--duration-fast` 120ms, `--duration-normal` 180ms, `--ease-standard`.
- Focus: `--focus-width` 2px, `--focus-offset` 2px.
- Layering: `--z-menu` 20, `--z-popover` 30, `--z-tooltip` 40.

## Component styling

- **Tabs:** 28px pill chips inside a 40px strip, 96–220px wide, vertically centred. The active chip uses the accent tint with accent text and a faint accent border; inactive chips are transparent with a hover tint, and no tab carries a top accent line. Close icons appear at 45% opacity, full on hover/active/focus. The app mark (two stacked sheets with a ribbon marker) sits at the start of the strip, immediately before the first tab, replacing the window icon the title bar used to show; it mirrors the original packaged artwork and must stay readable at 16 px.
- **Menu bar:** 32px, transparent, text triggers as 26px hover pills with 18px between menus. Dropdowns use the 14px panel radius, a 244px minimum width, 32px rows with 10px rounding, right-aligned shortcut labels, and hairline dividers that group related commands. A panel opens under the left edge of its trigger and stays inside the viewport; it never shifts left past the trigger to avoid an edge. Disabled commands keep readable labels and are not colour-only signals.
- **Formatting toolbar:** 42px, transparent, grouped 26px circular icon targets with no divider rules — 2px inside a group and 18px between groups is what separates them. Compact borderless selects show a faint hover fill, and the three typography selects (family, size, paragraph style) sit together inside one soft capsule. Colour swatches are circles, Clear formatting ends the character-format group, and the mode switch is a capsule. It scrolls horizontally rather than growing taller. Shortcuts appear in the tooltips of the controls that have one.
- **Editor:** no inner card border or focus rectangle around the page. The writing surface fills the available width with a 16/24px inset, body text at the user's size with 1.7 leading, and a subtle “Start typing…” placeholder on the empty first paragraph. Headings scale relative to the body; lists use standard markers. The editor background is the largest visual area and is separated from chrome by tone, not by a drawn border.
- **Mode switch:** a Rich/Plain capsule (2px inset, active segment accent-tinted) pinned to the right edge of the formatting toolbar. It remains visible while the toolbar scrolls and never triggers formatting itself. Plain mode uses the same writing column and default font with no formatting decorations.
- **Link dialog:** a small modal with a labelled URL field, validation message, and Apply/Cancel/Remove actions. Only http, https, and mailto links are accepted; unsafe schemes show an inline error. The URL field's focus and auto-selection are neutral, and inserted links keep the normal text colour with an underline instead of turning accent-coloured.
- **Selection:** accent-tinted selection at 28% opacity, readable in both themes. Inline highlights compute a contrasting foreground so pale highlights do not inherit light dark-theme text.
- **Status bar:** 26px, 11px secondary text, subtle top border, thin dividers, and a coloured status dot plus text for save state. Line/column and word/character counts are optional; mode, UTF-8, zoom and save state always remain.
- **Settings popover:** 340px panel opened by the cogwheel at the right end of the menu bar. Sections group Theme, Accent colour, Writing (default text mode and row numbers), Status bar (cursor position and word/character count), Spelling (enable plus language) and Updates (automatic check). Binary preferences use a monochrome switch; the panel scrolls inside a capped height rather than growing past the window.

Avoid decorative gradients, oversized headers, card grids in the production shell, large shadows, and animation beyond short hover/focus transitions.

## Themes and appearance behaviour

- Modes: `system` (default, follows the desktop), `light`, `dark`. A stored explicit choice is kept.
- `system` listens to `prefers-color-scheme` and updates immediately when the OS preference changes.
- Theme is applied as `data-theme` on the document root; accent values are inline custom properties (`--accent`, `--accent-contrast`).
- Accent presets: blue, violet, teal, amber, rose, plus a custom hex colour. A preset has separate light and dark values selected by the resolved theme.
- Appearance preferences persist in SQLite through `src/ui/theme/appearanceService.ts`, with a `localStorage` mirror (`linote.appearance.v1`) as the browser fallback. Invalid fields fall back individually. Writing preferences (default mode, row numbers, cursor position, word count) persist in the SQLite settings table through `src/ui/settings/useWritingPreferences.ts`.
- Preferences are non-critical: a blocked/full storage area falls back to in-memory behaviour and does not interrupt writing.

## Accessibility and interaction

- Every icon-only control has an explicit accessible label and a native tooltip (`title`); no control relies on an icon alone.
- Menus use `menubar` / `menu` / `menuitem` roles, `aria-haspopup`/`aria-expanded`, Escape to close and return focus, Arrow Up/Down between items, and Arrow Left/Right between top-level menus.
- Tabs use `tablist`/`tab` roles, `aria-selected`, roving `tabIndex`, and Arrow/Home/End navigation. Close controls are separately labelled buttons, so they never sit inside the tab activation target.
- The Settings control is a dialog popover with native radios and checkbox-backed switches (`role="switch"`); segmented controls keep equal segments so the selected half fills its side (never a tight circle around the label), keyboard focus draws an inset ring around the whole capsule rather than one overflowing segment, and a pointer selection leaves no ring (keyboard arrow navigation for free), Escape to close, focus restoration to the cogwheel, and outside-click dismissal. Document menus never contain application preferences, and the panel closes when a menu opens.
- Focus is always visible. Chrome controls use the 2px accent outline; text fields and selects in floating tools (find/replace, link dialog) use the neutral secondary-text token so opening a tool does not paint accent over its field. Hover and selected states have separate visual treatments as well as colour.
- Disabled menu commands do not respond and are visibly muted; they are never rendered as clickable "soon" buttons.
- Text contrast is checked against the surfaces it uses: light muted text is `#66707f` (≥4.5:1 on the application surfaces), and dark muted text stays above 4.5:1. Accent text is chosen per preset.
- `prefers-reduced-motion` removes transitions without removing state changes.
- Hit areas are at least 24px; primary controls are 26–30px. Nothing is oversized for a desktop application.

## Editor presentation and interaction

- **Writing focus:** no sidebar, no panels, no card chrome around text. The toolbar is 40px and the status bar 26px; everything else belongs to the document.
- **Typographies:** UI text is 13px; document text is 15px with 1.65 leading. Headings are 1.7em/1.4em/1.18em. Font-family marks use bundled/distro-safe stacks (Noto/DejaVu/system), never assume a specific font exists.
- **Empty document:** a single muted “Start typing…” placeholder inside the first paragraph. It is not a setup screen, illustration, or large hero.
- **Formatting state:** selection-aware active/inactive/mixed states are required. Mixed marks use `aria-pressed="mixed"`; mixed colours use a dashed indicator; mixed font values show a disabled “Mixed” option. The toolbar must never display stale state.
- **Mode clarity:** Rich/Plain is always visible in the toolbar and repeated textually in the status bar. Switching does not reset the document, scroll to the top, or add formatting to plain text.
- **Plain mode:** plain text only, no Markdown/HTML decoration, same margins and font size as rich mode, native textarea selection and undo.
- **Status bar:** 1-based line/column, word and character counts, mode, UTF-8, zoom, and the backend-confirmed save state (`Saving…`, `Saved`, `Unsaved changes`, `Save failed`, or `No note open`). Line/column and word/character counts can be hidden in Settings; hiding them never hides mode, zoom or save state. “Saved” appears only after a successful SQLite commit.
- **Zoom:** affects editor content only (50–200%, 10% steps) and never changes font marks. Controls live in View and Ctrl+=/−/0.
- **Keyboard:** focus is always visible on controls; the writing caret is the focus indicator in the text surface. Tab order follows chrome then editor. Shortcuts are documented in README/architecture; menus remain keyboard accessible.

## Persistence, tab lifecycle, and feedback

- **Tabs:** active indicator and close controls remain as established. The context menu uses the shared menu surface; rename replaces the label with a single-line input (Enter confirms, Escape cancels, empty cancels). Dragging shows a 45% source and a 2px accent insertion line on the target side; close controls never start a drag. Double-click and context-menu Rename must not conflict with close.
- **Close Undo:** a compact toast above the status bar names the most recently closed note and offers a single Undo. It is non-blocking, keyboard reachable, and auto-disappears after the 5-second retention expiry. Multiple closes show “and N more”; Undo is last-closed-first.
- **Empty states:** with no saved tabs, show a quiet centred “No notes open” with a New tab action and a one-line explanation that notes save automatically. Do not create demo notes.
- **Save feedback:** status transitions are honest: a local edit shows Unsaved changes, an in-flight commit shows Saving…, success shows Saved with a green dot, and failure shows Save failed with the error on hover/title. The toolbar/tab dirty dot clears only after the commit succeeds.
- **Recovery warnings:** unreadable stored documents or load failures show a compact dismissible error above the writing surface (or the empty state for load failure). Never silently replace data.
- **Loading:** while SQLite restoration is in progress, show a quiet “Loading notes…” rather than an empty state flash.

## Phase boundaries

- Rich/plain editing, selection-aware toolbar, history, statistics, links, zoom, persistent notes, tab lifecycle, retention Undo, session recovery, settings migration, and single-instance behavior are implemented.
- External `.txt`/`.md` Open, Import, Save, and Save As use native dialogs and the existing menu/dialog tokens. Loss and conflict confirmations state what changes and keep the destructive action secondary to Cancel. File-associated tabs show the filename and an unsaved-external indicator; temporary notes remain distinguishable.
- The Settings panel groups application preferences only: theme, accent colour, default mode for new tabs, row numbers, status-bar detail, spelling and automatic update checks. Font family and size belong to the formatting toolbar, where they apply to the selected text.
- The window is undecorated. The tab strip is the title bar: its empty area drags the window, a double click toggles maximise, and minimise/maximise-restore/close sit at its right end in the same height and hover language as the tab row (close hovers in the danger token). The two chrome rows carry the `deep` Tauri drag attribute; buttons and tabs opt out of dragging automatically.
- Resize strips are 4 px along the edges and 10 px at the corners, with matching cursors, and disappear while maximised.
- Chrome uses one surface. A single `--border-subtle` hairline under the tab strip is the only structural line between chrome and the note; the menu bar, toolbar and status bar have no fills, borders or separators and rely on spacing and tone instead. Floating tools (find bar, menus, palette) carry their own `--border` plus the popover shadow. Structural and control borders keep `--border`.
- The three toolbar selects share one normalised height and padding with a drawn chevron (`appearance: none`), because native select widgets cannot be aligned consistently across platforms. Colour controls open a palette panel that lists a crossed-out “no colour” swatch beside the presets, so clearing is one of the colours rather than a separate × glyph.
- Find/replace uses a compact inline bar below the toolbar, not a floating window. Counts and no-result feedback are live and visible; match highlights are a neutral text wash, the active match is stronger with a hairline underline, and the field's auto-selection is neutral. Escape closes the bar without changing content.
- Spell suggestions use the existing context-menu pattern; underlines use the danger token and are decorations only. Spelling is configured inside the Settings panel (one enable switch and a language select with installation guidance) rather than a second dialog. Checkboxes and switches are drawn from neutral text tokens with an SVG tick or thumb, never from the accent colour.
- Row numbers are a preference, off by default. Plain mode numbers newline-separated lines (a wrapped line keeps one number, placed at its first visual row) and rich mode numbers each textblock. Both gutters use muted `--text-xs` tabular figures centred on the row in a 40px margin at the edge of the writing surface, never enter the document model, and are omitted from print/PDF. Rich gutter geometry is measured in the layout phase so a mode switch never paints an empty gutter for a frame. Rich paragraphs carry no inter-paragraph margin, so a paragraph is one row of the same 1.7 leading as plain text; headings keep their own scale.
- Print/PDF output is deliberately light and document-only: A4, readable serif body text, dark text on white, no chrome/decorations, and no screen-theme colours. Backup/restore dialogs use the standard destructive-confirmation pattern, with Cancel focused and a clear statement that the workspace is replaced.
- The Phase 0 editor/database prototype remains at `#/prototype`, lazy-loaded and outside the production shell.

## Acceptance review

Before release, review screenshots and hands-on flows in both themes, keyboard-only use, narrow-window layout, long tab names, many tabs, editor zoom/font sizes, persistence failures, Undo timing, and screen-reader labels. Phase 3 reviewed native migration/empty/restored workspace states, the single-instance process behavior, and formatted light/dark/640×480 Chromium previews including the Undo toast; see [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).
