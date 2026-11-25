import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

function follows(first: HTMLElement, second: HTMLElement): boolean {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
}

function installMatchMedia(initialDark: boolean) {
  let listener: ((event: MediaQueryListEvent) => void) | null = null;
  const query = {
    matches: initialDark,
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (_type: string, callback: (event: MediaQueryListEvent) => void) => {
      listener = callback;
    },
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: () => true,
  } as unknown as MediaQueryList;

  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => query),
  );

  return {
    setDark(value: boolean) {
      (query as unknown as { matches: boolean }).matches = value;
      listener?.({ matches: value } as MediaQueryListEvent);
    },
  };
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.style.removeProperty('--accent');
  document.documentElement.style.removeProperty('--accent-contrast');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LiNote application shell', () => {
  it('renders all major regions in the required order', () => {
    render(<App />);

    const tabBar = screen.getByTestId('tab-bar');
    const menuBar = screen.getByTestId('menu-bar');
    const toolbar = screen.getByTestId('formatting-toolbar');
    const editor = screen.getByTestId('editor-workspace');
    const statusBar = screen.getByTestId('status-bar');

    expect(follows(tabBar, menuBar)).toBe(true);
    expect(follows(menuBar, toolbar)).toBe(true);
    expect(follows(toolbar, editor)).toBe(true);
    expect(follows(editor, statusBar)).toBe(true);
    expect(document.querySelector('aside')).toBeNull();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('starts with representative tabs and a selected active tab', () => {
    render(<App />);

    expect(screen.getByRole('tablist', { name: 'Open notes' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Meeting notes' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByTestId('status-bar')).toHaveTextContent('Temporary note');
  });

  it('selects, closes, and adds placeholder tabs without persistence', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('tab', { name: 'Ideas for later' }));
    expect(screen.getByRole('tab', { name: 'Ideas for later' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByTestId('status-bar')).toHaveTextContent('Temporary note');

    await user.click(screen.getByLabelText('Close Ideas for later'));
    expect(screen.queryByRole('tab', { name: 'Ideas for later' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'New tab' }));
    const newTab = screen.getByRole('tab', { name: 'Untitled note' });
    expect(newTab).toHaveAttribute('aria-selected', 'true');

    while (screen.queryAllByLabelText(/^Close /).length > 0) {
      const firstClose = screen.queryAllByLabelText(/^Close /)[0];
      if (!firstClose) break;
      await user.click(firstClose);
    }

    expect(screen.getByText('No notes open')).toBeInTheDocument();
    expect(screen.getByTestId('status-bar')).toHaveTextContent('No note open');

    const editor = screen.getByTestId('editor-workspace');
    await user.click(within(editor).getByRole('button', { name: 'New tab' }));
    expect(screen.getByRole('tab', { name: /Untitled note/ })).toBeInTheDocument();
  });

  it('mounts the canonical rich-text editor and switches modes', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole('textbox', { name: 'Document editor' })).toBeInTheDocument();
    expect(screen.getByTestId('status-bar')).toHaveTextContent('Rich text');

    await user.click(screen.getByRole('button', { name: 'Plain' }));

    expect(screen.getByRole('textbox', { name: 'Plain-text editor' })).toBeInTheDocument();
    expect(screen.getByTestId('status-bar')).toHaveTextContent('Plain text');
    expect(screen.getByRole('button', { name: 'Bold' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Rich' }));

    expect(screen.getByRole('textbox', { name: 'Document editor' })).toBeInTheDocument();
    expect(screen.getByTestId('status-bar')).toHaveTextContent('Rich text');
  });

  it('zooms the editor from the View menu without changing the interface scale', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    await user.click(screen.getByRole('menuitem', { name: /^Zoom in/ }));
    expect(screen.getByTestId('status-bar')).toHaveTextContent('110%');

    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    await user.click(screen.getByRole('menuitem', { name: /^Reset zoom/ }));
    expect(screen.getByTestId('status-bar')).toHaveTextContent('100%');
  });

  it('adds a tab from the File menu', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('menuitem', { name: 'File' }));
    await user.click(screen.getByRole('menuitem', { name: /^New tab/ }));

    expect(screen.getByRole('tab', { name: /Untitled note/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('changes theme and accent, and restores the saved appearance', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);

    await user.click(screen.getByRole('button', { name: 'Appearance' }));
    expect(screen.getByRole('dialog', { name: 'Appearance settings' })).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.dataset['theme']).toBe('dark');

    await user.click(screen.getByRole('radio', { name: 'Violet accent' }));
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#b79cff');
    expect(window.localStorage.getItem('linote.appearance.v1')).toContain('"mode":"dark"');

    unmount();
    render(<App />);

    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#b79cff');
  });

  it('follows system theme changes while in system mode', async () => {
    const media = installMatchMedia(false);
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Appearance' }));
    await user.click(screen.getByRole('radio', { name: 'System' }));

    expect(document.documentElement.dataset['theme']).toBe('light');
    act(() => media.setDark(true));
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('closes appearance settings with Escape', async () => {
    const user = userEvent.setup();
    render(<App />);

    const trigger = screen.getByRole('button', { name: 'Appearance' });
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Appearance settings' })).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: 'Appearance settings' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('supports a custom accent colour', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Appearance' }));
    const colourInput = screen.getByLabelText('Custom accent colour');
    expect(colourInput).toHaveValue('#2563eb');

    fireEvent.change(colourInput, { target: { value: '#00aa66' } });

    expect(screen.getByRole('radio', { name: 'Custom accent' })).toBeChecked();
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#00aa66');
  });
});
