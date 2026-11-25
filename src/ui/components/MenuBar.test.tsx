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
  const onOpenAppearance = vi.fn();
  const onAppearanceOpenChange = vi.fn();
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
    spellEnabled: true,
    spellAvailable: true,
    onOpenSpellSettings: vi.fn(),
    onToggleSpell: vi.fn(),
    onPrint: vi.fn(),
    onExportPdf: vi.fn(),
    onBackup: vi.fn(),
    onRestore: vi.fn(),
    onOpenAppearance,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    canUndo: false,
    canRedo: false,
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onZoomReset: vi.fn(),
    zoom: 100,
  });

  function Harness() {
    const [appearanceOpen, setAppearanceOpen] = useState(false);
    return (
      <ThemeProvider persist={false}>
        <MenuBar
          menus={menus}
          appearanceOpen={appearanceOpen}
          onAppearanceOpenChange={(open) => {
            setAppearanceOpen(open);
            onAppearanceOpenChange(open);
          }}
        />
      </ThemeProvider>
    );
  }

  render(<Harness />);

  return { onNewTab, onOpen, onSave, onSaveAs, onImport, onOpenAppearance, onAppearanceOpenChange };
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

  it('opens appearance settings from the View menu', async () => {
    const user = userEvent.setup();
    const { onOpenAppearance } = setup();

    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    await user.click(screen.getByRole('menuitem', { name: 'Appearance…' }));

    expect(onOpenAppearance).toHaveBeenCalledTimes(1);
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

  it('keeps spell checking reachable from the Edit menu', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));

    expect(await screen.findByRole('menuitem', { name: /^Disable spell checking/ })).toBeVisible();
    expect(screen.getByRole('menuitem', { name: 'Spell check settings…' })).toBeVisible();
  });

  it('keeps focus on the trigger for a menu with no enabled commands', async () => {
    const user = userEvent.setup();
    setup();

    const help = screen.getByRole('menuitem', { name: 'Help' });
    await user.click(help);

    const panel = await screen.findByRole('menu');
    expect(help).toHaveFocus();
    expect(panel).not.toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(help).toHaveFocus();
  });

  it('exposes the appearance trigger in the menu bar', async () => {
    const user = userEvent.setup();
    setup();

    const trigger = screen.getByRole('button', { name: 'Appearance' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Appearance settings' })).toBeInTheDocument();
  });
});
