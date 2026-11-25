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
  readonly onOpen: () => void;
  readonly onSave: () => void;
  readonly onSaveAs: () => void;
  readonly onImport: () => void;
  readonly hasActiveNote: boolean;
  readonly onFind: () => void;
  readonly onReplace: () => void;
  readonly onFindNext: () => void;
  readonly onFindPrevious: () => void;
  readonly spellEnabled: boolean;
  readonly spellAvailable: boolean;
  readonly onOpenSpellSettings: () => void;
  readonly onToggleSpell: () => void;
  readonly onPrint: () => void;
  readonly onExportPdf: () => void;
  readonly onBackup: () => void;
  readonly onRestore: () => void;
  readonly onOpenAppearance: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onZoomReset: () => void;
  readonly zoom: number;
}

function disabledItem(id: string, label: string, shortcut?: string): MenuItemDefinition {
  return { kind: 'item', id, label, shortcut, disabled: true };
}

function actionItem(
  id: string,
  label: string,
  onSelect: () => void,
  options: { shortcut?: string; disabled?: boolean } = {},
): MenuItemDefinition {
  return {
    kind: 'item',
    id,
    label,
    shortcut: options.shortcut,
    disabled: options.disabled,
    onSelect,
  };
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
  onOpen,
  onSave,
  onSaveAs,
  onImport,
  hasActiveNote,
  onFind,
  onReplace,
  onFindNext,
  onFindPrevious,
  spellEnabled,
  spellAvailable,
  onOpenSpellSettings,
  onToggleSpell,
  onPrint,
  onExportPdf,
  onBackup,
  onRestore,
  onOpenAppearance,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  zoom,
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
        actionItem('file-open', 'Open…', onOpen, { shortcut: 'Ctrl+O' }),
        actionItem('file-save', 'Save', onSave, {
          shortcut: 'Ctrl+S',
          disabled: !hasActiveNote,
        }),
        actionItem('file-save-as', 'Save as…', onSaveAs, {
          shortcut: 'Ctrl+Shift+S',
          disabled: !hasActiveNote,
        }),
        actionItem('file-import', 'Import…', onImport),
        separator('file-separator-2'),
        actionItem('file-print', 'Print…', onPrint, {
          shortcut: 'Ctrl+P',
          disabled: !hasActiveNote,
        }),
        actionItem('file-pdf', 'Export to PDF…', onExportPdf, { disabled: !hasActiveNote }),
        separator('file-separator-3'),
        actionItem('file-backup', 'Backup…', onBackup),
        actionItem('file-restore', 'Restore from backup…', onRestore),
        separator('file-separator-4'),
        disabledItem('file-exit', 'Exit'),
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      entries: [
        actionItem('edit-undo', 'Undo', onUndo, { shortcut: 'Ctrl+Z', disabled: !canUndo }),
        actionItem('edit-redo', 'Redo', onRedo, { shortcut: 'Ctrl+Y', disabled: !canRedo }),
        separator('edit-separator-1'),
        disabledItem('edit-cut', 'Cut', 'Ctrl+X'),
        disabledItem('edit-copy', 'Copy', 'Ctrl+C'),
        disabledItem('edit-paste', 'Paste', 'Ctrl+V'),
        disabledItem('edit-select-all', 'Select all', 'Ctrl+A'),
        separator('edit-separator-2'),
        actionItem('edit-find', 'Find…', onFind, {
          shortcut: 'Ctrl+F',
          disabled: !hasActiveNote,
        }),
        actionItem('edit-replace', 'Replace…', onReplace, {
          shortcut: 'Ctrl+H',
          disabled: !hasActiveNote,
        }),
        actionItem('edit-find-next', 'Find next', onFindNext, {
          shortcut: 'F3',
          disabled: !hasActiveNote,
        }),
        actionItem('edit-find-previous', 'Find previous', onFindPrevious, {
          shortcut: 'Shift+F3',
          disabled: !hasActiveNote,
        }),
      ],
    },
    {
      id: 'tools',
      label: 'Tools',
      entries: [
        actionItem(
          'tools-spell-toggle',
          spellEnabled ? 'Disable spell checking' : 'Enable spell checking',
          onToggleSpell,
          { disabled: !spellAvailable && !spellEnabled },
        ),
        actionItem('tools-spell-settings', 'Spell check settings…', onOpenSpellSettings),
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
        actionItem('view-zoom-in', 'Zoom in', onZoomIn, { shortcut: 'Ctrl++' }),
        actionItem('view-zoom-out', 'Zoom out', onZoomOut, { shortcut: 'Ctrl+-' }),
        actionItem('view-zoom-reset', `Reset zoom (${zoom}%)`, onZoomReset, {
          shortcut: 'Ctrl+0',
          disabled: zoom === 100,
        }),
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
