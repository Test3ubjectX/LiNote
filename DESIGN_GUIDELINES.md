# Design Guidelines

LiNote should feel familiar and quick, drawing primarily from Windows Notepad's tabbed workflow while using a modern Linux desktop visual style. The interface keeps the note as the focus. See [README.md](README.md) for product scope and [ARCHITECTURE.md](ARCHITECTURE.md) for UI boundaries.

Phase 1 implements the design system and application shell. The editor placeholder is intentional; page chrome must already be stable when the real editor arrives in Phase 2.

## Layout

- One application window, no sidebar, no navigation drawer, no permanent panels.
- Vertical order is fixed:
  1. tab bar at the very top of window content;
  2. menu bar directly below;
  3. compact formatting toolbar;
  4. editor workspace occupying all remaining height;
  5. status bar anchored at the bottom.
- The window uses `height: 100dvh` with a non-scrolling shell; only the editor scrolls.
- The editor writing column is centered and capped at `840px`; the editor background spans the full width.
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
| `--accent` | Active tab line, focus ring, selected controls |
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

`--radius-sm` 4px for controls and menu items · `--radius-md` 8px for panels and popovers · `--radius-lg` 12px for larger cards in the developer prototype · `--radius-pill` for status/tab dots and accent swatches.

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

- Control heights: `--control-sm` 24px, `--control-md` 28px, `--control-lg` 32px.
- Rows: `--tab-height` 38px, `--menubar-height` 34px, `--toolbar-height` 40px, `--statusbar-height` 26px.
- Motion: `--duration-fast` 120ms, `--duration-normal` 180ms, `--ease-standard`.
- Focus: `--focus-width` 2px, `--focus-offset` 2px.
- Layering: `--z-menu` 20, `--z-popover` 30, `--z-tooltip` 40.

## Component styling

- **Tabs:** 33px tall inside a 38px strip, 96–220px wide, rounded top corners, white editor surface for the active tab, 2px accent line on the active tab, orange dot for unsaved changes. Close icons are always present but restrained until hover/focus.
- **Menu bar:** 34px, text triggers, 26px hover pills, dropdowns with 8px radius, 244px minimum width, 30px rows, right-aligned shortcut labels, and dividers that group related commands. Disabled commands keep readable labels and are not colour-only signals.
- **Formatting toolbar:** 40px, grouped icon buttons of 24px, vertical separators, compact native selects, colour swatches, and a `Preview` marker. It scrolls horizontally rather than growing taller.
- **Editor:** no inner card border. A single centered writing column, generous top/side padding, and a muted empty-state hint. The editor background is the largest visual area.
- **Status bar:** 26px, 11px secondary text, subtle top border, thin dividers, and a coloured status dot plus text for save state.
- **Appearance popover:** 286px panel, segmented theme control, preset accent swatches, and a native colour input for custom accents.

Avoid decorative gradients, oversized headers, card grids in the production shell, large shadows, and animation beyond short hover/focus transitions.

## Themes and appearance behaviour

- Modes: `light` (default), `dark`, `system`.
- `system` listens to `prefers-color-scheme` and updates immediately when the OS preference changes.
- Theme is applied as `data-theme` on the document root; accent values are inline custom properties (`--accent`, `--accent-contrast`).
- Accent presets: blue, violet, teal, amber, rose, plus a custom hex colour. A preset has separate light and dark values selected by the resolved theme.
- Appearance preferences persist through a small settings service (`src/ui/theme/appearanceSettings.ts`) in `localStorage` under `linote.appearance.v1`. Invalid fields fall back individually. This is a temporary storage location; it is isolated so it can move to the SQLite settings table in Phase 4 without touching components.
- Preferences are non-critical: a blocked/full storage area falls back to in-memory behaviour and does not interrupt writing.

## Accessibility and interaction

- Every icon-only control has an explicit accessible label and a native tooltip (`title`); no control relies on an icon alone.
- Menus use `menubar` / `menu` / `menuitem` roles, `aria-haspopup`/`aria-expanded`, Escape to close and return focus, Arrow Up/Down between items, and Arrow Left/Right between top-level menus.
- Tabs use `tablist`/`tab` roles, `aria-selected`, roving `tabIndex`, and Arrow/Home/End navigation. Close controls are separately labelled buttons, so they never sit inside the tab activation target.
- The appearance control is a dialog popover with native radios (keyboard arrow navigation for free), Escape to close, focus restoration to the trigger, and outside-click dismissal.
- Focus is always visible with a 2px full-accent outline. Hover and selected states have separate visual treatments as well as colour.
- Disabled menu commands do not respond and are visibly muted; they are never rendered as clickable "soon" buttons.
- Text contrast is checked against the surfaces it uses: light muted text is `#66707f` (≥4.5:1 on the application surfaces), and dark muted text stays above 4.5:1. Accent text is chosen per preset.
- `prefers-reduced-motion` removes transitions without removing state changes.
- Hit areas are at least 24px; primary controls are 26–30px. Nothing is oversized for a desktop application.

## Phase 1 boundaries

- Formatting controls change only their own visual state and are marked `Preview`; they are not connected to a document.
- Tabs and `+` create/close/select placeholder tabs in memory only. No note is persisted or restored.
- Menus expose planned commands as disabled except “New tab” and “Appearance…”.
- The Phase 0 editor/database prototype lives at `#/prototype`, is lazy-loaded, and is not part of the production shell.

## Acceptance review

Before release, review screenshots and hands-on flows in both themes, keyboard-only use, narrow-window layout, long tab names, many tabs, editor zoom/font sizes, persistence failures, Undo timing, and screen-reader labels. Phase 1 reviewed a native light screenshot plus dark and 640×480 previews; see [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).
