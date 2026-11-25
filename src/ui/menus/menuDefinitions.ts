export interface MenuItemDefinition {
  readonly kind: 'item';
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly disabled?: boolean;
  readonly onSelect?: () => void;
}

export interface MenuSeparatorDefinition {
  readonly kind: 'separator';
  readonly id: string;
}

export type MenuEntry = MenuItemDefinition | MenuSeparatorDefinition;

export interface MenuDefinition {
  readonly id: string;
  readonly label: string;
  readonly entries: readonly MenuEntry[];
}

interface MenuFactoryOptions {
  readonly onNewTab: () => void;
  readonly onOpenAppearance: () => void;
}

function disabledItem(id: string, label: string, shortcut?: string): MenuItemDefinition {
  return { kind: 'item', id, label, shortcut, disabled: true };
}

function separator(id: string): MenuSeparatorDefinition {
  return { kind: 'separator', id };
}

/**
 * Phase 1 exposes only the actions that genuinely exist: adding a placeholder tab
 * and opening appearance settings. Everything else is visibly disabled with its
 * planned shortcut instead of pretending to work.
 */
export function createMenuDefinitions({
  onNewTab,
  onOpenAppearance,
}: MenuFactoryOptions): MenuDefinition[] {
  return [
    {
      id: 'file',
      label: 'File',
      entries: [
        {
          kind: 'item',
          id: 'file-new-tab',
          label: 'New tab',
          shortcut: 'Ctrl+N',
          onSelect: onNewTab,
        },
        separator('file-separator-1'),
        disabledItem('file-open', 'Open…', 'Ctrl+O'),
        disabledItem('file-save', 'Save', 'Ctrl+S'),
        disabledItem('file-save-as', 'Save as…', 'Ctrl+Shift+S'),
        separator('file-separator-2'),
        disabledItem('file-recent', 'Recent documents'),
        separator('file-separator-3'),
        disabledItem('file-print', 'Print…', 'Ctrl+P'),
        disabledItem('file-export', 'Export…'),
        separator('file-separator-4'),
        disabledItem('file-exit', 'Exit'),
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      entries: [
        disabledItem('edit-undo', 'Undo', 'Ctrl+Z'),
        disabledItem('edit-redo', 'Redo', 'Ctrl+Y'),
        separator('edit-separator-1'),
        disabledItem('edit-cut', 'Cut', 'Ctrl+X'),
        disabledItem('edit-copy', 'Copy', 'Ctrl+C'),
        disabledItem('edit-paste', 'Paste', 'Ctrl+V'),
        disabledItem('edit-select-all', 'Select all', 'Ctrl+A'),
        separator('edit-separator-2'),
        disabledItem('edit-find', 'Find…', 'Ctrl+F'),
        disabledItem('edit-replace', 'Replace…', 'Ctrl+H'),
      ],
    },
    {
      id: 'view',
      label: 'View',
      entries: [
        {
          kind: 'item',
          id: 'view-appearance',
          label: 'Appearance…',
          onSelect: onOpenAppearance,
        },
        separator('view-separator-1'),
        disabledItem('view-zoom-in', 'Zoom in', 'Ctrl++'),
        disabledItem('view-zoom-out', 'Zoom out', 'Ctrl+-'),
        disabledItem('view-zoom-reset', 'Reset zoom', 'Ctrl+0'),
        separator('view-separator-2'),
        disabledItem('view-status-bar', 'Status bar'),
      ],
    },
    {
      id: 'format',
      label: 'Format',
      entries: [
        disabledItem('format-bold', 'Bold', 'Ctrl+B'),
        disabledItem('format-italic', 'Italic', 'Ctrl+I'),
        disabledItem('format-underline', 'Underline', 'Ctrl+U'),
        disabledItem('format-strikethrough', 'Strikethrough'),
        separator('format-separator-1'),
        disabledItem('format-text-colour', 'Text colour'),
        disabledItem('format-highlight', 'Highlight'),
        separator('format-separator-2'),
        disabledItem('format-headings', 'Headings'),
        disabledItem('format-bulleted-list', 'Bulleted list'),
        disabledItem('format-numbered-list', 'Numbered list'),
        disabledItem('format-align', 'Alignment'),
      ],
    },
    {
      id: 'help',
      label: 'Help',
      entries: [
        disabledItem('help-about', 'About LiNote'),
        disabledItem('help-shortcuts', 'Keyboard shortcuts', 'F1'),
        disabledItem('help-documentation', 'Documentation'),
      ],
    },
  ];
}
