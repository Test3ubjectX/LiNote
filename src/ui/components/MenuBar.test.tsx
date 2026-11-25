import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MenuBar } from './MenuBar';
import { createMenuDefinitions } from '../menus/menuDefinitions';
import { ThemeProvider } from '../theme/ThemeProvider';

function setup() {
  const onNewTab = vi.fn();
  const onOpenAppearance = vi.fn();
  const onAppearanceOpenChange = vi.fn();
  const menus = createMenuDefinitions({
    onNewTab,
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

  return { onNewTab, onOpenAppearance, onAppearanceOpenChange };
}

describe('MenuBar', () => {
  it('opens a menu and exposes disabled planned actions', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('menuitem', { name: 'File' }));

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^New tab/ })).toBeEnabled();
    const saveItems = screen.getAllByRole('menuitem', { name: /Save/ });
    expect(saveItems).toHaveLength(2);
    saveItems.forEach((item) => expect(item).toBeDisabled());
    expect(screen.getByRole('menuitem', { name: /^Recent documents/ })).toBeDisabled();
    expect(screen.getByRole('menuitem', { name: /^Exit/ })).toBeDisabled();
  });

  it('runs the only enabled File action and closes the menu', async () => {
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

  it('exposes the appearance trigger in the menu bar', async () => {
    const user = userEvent.setup();
    setup();

    const trigger = screen.getByRole('button', { name: 'Appearance' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Appearance settings' })).toBeInTheDocument();
  });
});
