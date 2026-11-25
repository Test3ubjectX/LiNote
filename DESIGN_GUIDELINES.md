# Design Guidelines

LiNote should feel familiar and quick, drawing primarily from Windows Notepad's tabbed workflow while using a modern Linux desktop visual style. The interface should keep the note as the focus. See [README.md](README.md) for product scope and [ARCHITECTURE.md](ARCHITECTURE.md) for UI boundaries.

## Layout

- One application window. No sidebar.
- Top tab strip with visible active state, close control, and `+` button. Tabs represent individual notes; new tabs are blank.
- A compact formatting toolbar near the editor with common actions: undo/redo, bold, italic, underline, text size/color, and list controls where supported. Place less common actions in a menu or overflow.
- Main editor uses available space with comfortable line length and restrained page chrome.
- Bottom status bar shows useful context such as line/column in plain mode, word/character count, current mode, and save/persistence state. Avoid redundant metrics.
- Keep rounded corners, subtle borders, consistent spacing, and familiar symbols. Do not rely on icons alone for accessible names.

## Visual system

- Default theme: light. Also support dark and follow-system modes.
- Accent color is user configurable; ensure foreground/background contrast in every theme.
- Typography should favor readable system UI text and a distinct, configurable editor font. Editor size is adjustable and persisted.
- Prefer a small spacing scale and restrained shadows. Avoid decorative gradients or high-contrast chrome that competes with content.
- Respect OS scaling and high-DPI displays. Layout must remain usable at narrow window sizes.

## Interaction

- New tab creates an empty note in rich-text mode. Focus moves to the editor.
- Closing a temporary note starts a short Undo window before deletion. Make the undo action easy to reach and keyboard accessible. Closing a saved note's tab closes the tab only.
- Switching rich/plain mode is explicit and reversible. No-edit switching restores original formatting. If plain edits create ambiguous formatting reconciliation, preserve data and offer a clear resolution rather than silently flattening.
- Show save/persistence errors and unsaved export warnings near the relevant action. Autosave should otherwise remain quiet.
- Launching LiNote a second time focuses the existing window.
- Update availability is a notification with user-controlled follow-up; no background install.

## Accessibility and keyboard

- All primary actions work by keyboard and have visible focus indicators.
- Tabs expose label, selected state, close action, and logical traversal order to assistive technology.
- Toolbar actions have accessible names, state, tooltip, and standard shortcuts where appropriate.
- Maintain readable contrast, scalable text, reduced-motion support, and semantic headings/landmarks.
- Do not intercept standard text-editing shortcuts unexpectedly; document the final shortcut map in README once implemented.

## Content and state feedback

- Distinguish temporary tabs from saved files without clutter.
- Make active mode and persistence state discoverable. Use plain language such as “Saved locally” or “Couldn’t save”.
- Empty notes should look ready for typing, not like a setup screen.
- Confirm destructive overwrite or lossy export; do not repeatedly interrupt ordinary autosave.

## Acceptance review

Before release, review screenshots and hands-on flows in both themes, keyboard-only use, narrow-window layout, long tab names, many tabs, editor zoom/font sizes, persistence failures, Undo timing, and screen-reader labels. See [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

