import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MenuBar } from './MenuBar';
import { createMenuDefinitions } from '../menus/menuDefinitions';
import { ThemeProvider } from '../theme/ThemeProvider';

function setup() {
  const onNewTab = vi.fn();
  const onOpen = vi.fn();
  const onSave = vi.fn();
  const onSaveAs = vi.fn();
  const onImport = vi.fn();
  const onSettingsOpenChange = vi.fn();
  const onOpenAbout = vi.fn();
  const onCheckForUpdates = vi.fn();
  const onDefaultModeChange = vi.fn();
  const onLineNumbersChange = vi.fn();
  const onCursorPositionChange = vi.fn();
  const onWordCountChange = vi.fn();
  const onToggleSpell = vi.fn();
  const onSpellLanguageChange = vi.fn();
  const onUpdatesEnabledChange = vi.fn();
  const menus = createMenuDefinitions({
    onNewTab,
    onOpen,
    onSave,
    onSaveAs,
    onImport,
    hasActiveNote: true,
    onFind: vi.fn(),
    onReplace: vi.fn(),
    onFindNext: vi.fn(),
    onFindPrevious: vi.fn(),
    onPrint: vi.fn(),
    onExportPdf: vi.fn(),
    onBackup: vi.fn(),
    onRestore: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    canUndo: false,
    canRedo: false,
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onZoomReset: vi.fn(),
    zoom: 100,
    onOpenAbout,
    onCheckForUpdates,
  });
  const settings = {
    defaultMode: 'plain' as const,
    onDefaultModeChange,
    lineNumbers: false,
    onLineNumbersChange,
    cursorPosition: true,
    onCursorPositionChange,
    wordCount: true,
    onWordCountChange,
    defaultApp: {
      status: { plainText: true, markdown: true, available: true, unavailableReason: null },
      busy: false,
      problem: null,
      error: null,
      available: true,
      makeDefault: vi.fn(),
      refresh: vi.fn(),
    },
    spellEnabled: true,
    spellAvailable: true,
    spellLanguage: 'en_US',
    spellLanguages: ['en_US'],
    spellGuidance: null,
    onToggleSpell,
    onSpellLanguageChange,
    updatesEnabled: true,
    onUpdatesEnabledChange,
  };

  function Harness() {
    const [settingsOpen, setSettingsOpen] = useState(false);
    return (
      <ThemeProvider persist={false}>
        <MenuBar
          menus={menus}
          settingsOpen={settingsOpen}
          onSettingsOpenChange={(open) => {
            setSettingsOpen(open);
            onSettingsOpenChange(open);
          }}
          settings={settings}
        />
      </ThemeProvider>
    );
  }

  render(<Harness />);

  return {
    onNewTab,
    onOpen,
    onSave,
    onSaveAs,
    onImport,
    onSettingsOpenChange,
    onOpenAbout,
    onCheckForUpdates,
    onDefaultModeChange,
    onLineNumbersChange,
    onCursorPositionChange,
    onWordCountChange,
    onToggleSpell,
    onSpellLanguageChange,
    onUpdatesEnabledChange,
  };
}

describe('MenuBar', () => {
  it('opens a menu and exposes the file and productivity actions', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('menuitem', { name: 'File' }));

    const item = (label: string) =>
      screen.getByText(label, { exact: true }).closest('button') as HTMLButtonElement;

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(item('New tab')).toBeEnabled();
    expect(item('Open…')).toBeEnabled();
    expect(item('Save')).toBeEnabled();
    expect(item('Save as…')).toBeEnabled();
    expect(item('Import…')).toBeEnabled();
    expect(item('Print…')).toBeEnabled();
    expect(item('Export to PDF…')).toBeEnabled();
    expect(item('Backup…')).toBeEnabled();
    expect(item('Restore from backup…')).toBeEnabled();
    expect(screen.queryByText('Recent documents')).not.toBeInTheDocument();
    expect(item('Exit')).toBeDisabled();
  });

  it('runs a File action and closes the menu', async () => {
    const user = userEvent.setup();
    const { onNewTab } = setup();

    await user.click(screen.getByRole('menuitem', { name: 'File' }));
    await user.click(screen.getByRole('menuitem', { name: /^New tab/ }));

    expect(onNewTab).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes with Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    setup();

    const trigger = screen.getByRole('menuitem', { name: 'File' });
    await user.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes when clicking outside the menu bar', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('menuitem', { name: 'File' }));
    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens with ArrowDown and focuses the first enabled item', async () => {
    setup();

    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'File' }), { key: 'ArrowDown' });

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(await screen.findByRole('menuitem', { name: /^New tab/ })).toHaveFocus();
  });

  it('moves focus between top-level menus with arrow keys', () => {
    setup();

    const file = screen.getByRole('menuitem', { name: 'File' });
    file.focus();
    fireEvent.keyDown(file, { key: 'ArrowRight' });

    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
  });

  it('shows only the four real menus, without Tools or Format', () => {
    setup();

    const triggers = screen
      .getAllByRole('menuitem')
      .map((trigger) => trigger.textContent?.trim() ?? '');

    expect(triggers).toEqual(['File', 'Edit', 'View', 'Help']);
    expect(screen.queryByRole('menuitem', { name: 'Tools' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Format' })).not.toBeInTheDocument();
  });

  it('keeps spelling and writing settings out of the document menus', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(screen.queryByText(/spell checking/i)).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    expect(screen.queryByRole('menuitem', { name: 'Appearance…' })).not.toBeInTheDocument();
  });

  it('opens About LiNote and the update check from the Help menu', async () => {
    const user = userEvent.setup();
    const { onOpenAbout, onCheckForUpdates } = setup();

    await user.click(screen.getByRole('menuitem', { name: 'Help' }));
    await user.click(screen.getByRole('menuitem', { name: 'About LiNote' }));
    expect(onOpenAbout).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('menuitem', { name: 'Help' }));
    await user.click(screen.getByRole('menuitem', { name: 'Check for updates…' }));
    expect(onCheckForUpdates).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('keeps focus on the trigger for a menu with no enabled commands', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider persist={false}>
        <MenuBar
          menus={[
            {
              id: 'help',
              label: 'Help',
              entries: [
                { kind: 'item', id: 'help-placeholder', label: 'Nothing yet', disabled: true },
              ],
            },
          ]}
          settingsOpen={false}
          onSettingsOpenChange={vi.fn()}
          settings={{
            defaultMode: 'plain',
            onDefaultModeChange: vi.fn(),
            lineNumbers: false,
            onLineNumbersChange: vi.fn(),
            cursorPosition: true,
            onCursorPositionChange: vi.fn(),
            wordCount: true,
            onWordCountChange: vi.fn(),
            defaultApp: {
              status: {
                plainText: true,
                markdown: true,
                available: true,
                unavailableReason: null,
              },
              busy: false,
              problem: null,
              error: null,
              available: true,
              makeDefault: vi.fn(),
              refresh: vi.fn(),
            },
            spellEnabled: true,
            spellAvailable: true,
            spellLanguage: 'en_US',
            spellLanguages: ['en_US'],
            spellGuidance: null,
            onToggleSpell: vi.fn(),
            onSpellLanguageChange: vi.fn(),
            updatesEnabled: true,
            onUpdatesEnabledChange: vi.fn(),
          }}
        />
      </ThemeProvider>,
    );

    const help = screen.getByRole('menuitem', { name: 'Help' });
    await user.click(help);

    const panel = await screen.findByRole('menu');
    expect(help).toHaveFocus();
    expect(panel).not.toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(help).toHaveFocus();
  });

  it('opens the settings panel from the cogwheel and exposes its choices', async () => {
    const user = userEvent.setup();
    const {
      onDefaultModeChange,
      onLineNumbersChange,
      onCursorPositionChange,
      onWordCountChange,
      onToggleSpell,
      onUpdatesEnabledChange,
    } = setup();

    const trigger = screen.getByRole('button', { name: 'Settings' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(trigger);

    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Plain' })).toBeChecked();

    await user.click(screen.getByRole('radio', { name: 'Rich' }));
    expect(onDefaultModeChange).toHaveBeenCalledWith('rich');
    // A pointer choice must not leave a focus ring on the segment; focus moves
    // to the panel so Tab and arrow keys still work for keyboard users.
    expect(screen.getByRole('dialog', { name: 'Settings' })).toHaveFocus();

    await user.click(screen.getByRole('switch', { name: /Row numbers/ }));
    expect(onLineNumbersChange).toHaveBeenCalledWith(true);

    await user.click(screen.getByRole('switch', { name: /Cursor position/ }));
    expect(onCursorPositionChange).toHaveBeenCalledWith(false);

    await user.click(screen.getByRole('switch', { name: /Word and character count/ }));
    expect(onWordCountChange).toHaveBeenCalledWith(false);

    await user.click(screen.getByRole('switch', { name: /Check spelling while typing/ }));
    expect(onToggleSpell).toHaveBeenCalledWith(false);

    await user.click(screen.getByRole('switch', { name: /Check for new versions automatically/ }));
    expect(onUpdatesEnabledChange).toHaveBeenCalledWith(false);

    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveValue('en_US');
  });

  it('closes the settings panel with Escape and returns focus to the cogwheel', async () => {
    const user = userEvent.setup();
    setup();

    const trigger = screen.getByRole('button', { name: 'Settings' });
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Settings' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
