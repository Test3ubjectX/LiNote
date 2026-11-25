import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { WindowControls } from './WindowControls';
import type { WindowHandle } from './WindowControls';

function makeWindow(overrides: Partial<WindowHandle> = {}) {
  let resizeHandler: (() => void) | null = null;
  const appWindow: WindowHandle = {
    minimize: vi.fn(async () => undefined),
    toggleMaximize: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    isMaximized: vi.fn(async () => false),
    onResized: vi.fn(async (handler: () => void) => {
      resizeHandler = handler;
      return () => {
        resizeHandler = null;
      };
    }),
    startResizeDragging: vi.fn(async () => undefined),
    ...overrides,
  };
  return { appWindow, notifyResized: () => resizeHandler?.() };
}

describe('WindowControls', () => {
  it('minimises, maximises and closes the window', async () => {
    const user = userEvent.setup();
    const { appWindow } = makeWindow();
    render(<WindowControls appWindow={appWindow} />);

    await user.click(screen.getByRole('button', { name: 'Minimise window' }));
    await user.click(screen.getByRole('button', { name: 'Maximise window' }));
    await user.click(screen.getByRole('button', { name: 'Close window' }));

    expect(appWindow.minimize).toHaveBeenCalledTimes(1);
    expect(appWindow.toggleMaximize).toHaveBeenCalledTimes(1);
    expect(appWindow.close).toHaveBeenCalledTimes(1);
  });

  it('switches to the restore label when the window is maximised', async () => {
    const { appWindow, notifyResized } = makeWindow({
      isMaximized: vi.fn(async () => false),
    });
    const { container } = render(<WindowControls appWindow={appWindow} />);
    await screen.findByRole('button', { name: 'Maximise window' });
    expect(container.querySelector('.window-resize')).not.toBeNull();

    vi.mocked(appWindow.isMaximized).mockResolvedValue(true);
    notifyResized();

    await screen.findByRole('button', { name: 'Restore window' });
    await waitFor(() => expect(container.querySelector('.window-resize')).toBeNull());
  });

  it('starts a resize drag from each edge', async () => {
    const { appWindow } = makeWindow();
    const { container } = render(<WindowControls appWindow={appWindow} />);

    fireEvent.pointerDown(container.querySelector('.window-resize-north') as Element);
    fireEvent.pointerDown(container.querySelector('.window-resize-north-west') as Element);

    expect(appWindow.startResizeDragging).toHaveBeenNthCalledWith(1, 'North');
    expect(appWindow.startResizeDragging).toHaveBeenNthCalledWith(2, 'NorthWest');
  });

  it('renders nothing outside the Tauri runtime', () => {
    const { container } = render(<WindowControls appWindow={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
