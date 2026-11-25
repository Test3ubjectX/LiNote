import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setFileServiceForTests } from '../lib/files';
import type { FileService } from '../lib/files/types';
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
  setFileServiceForTests(null);
});

function createFileService(overrides: Partial<FileService> = {}): FileService {
  return {
    pickOpenFile: vi.fn(async () => null),
    pickSaveFile: vi.fn(async () => null),
    readFile: vi.fn(async () => {
      throw new Error('not used');
    }),
    statFile: vi.fn(async () => null),
    writeFile: vi.fn(async () => {
      throw new Error('not used');
    }),
    ...overrides,
  };
}

async function renderReady() {
  const result = render(<App />);
  await screen.findByText('No notes open');
  return result;
}

async function createTab(user: ReturnType<typeof userEvent.setup>) {
  const tabBar = screen.getByTestId('tab-bar');
  const before = screen.queryAllByRole('tab').length;
  await user.click(within(tabBar).getByRole('button', { name: 'New tab' }));
  await waitFor(() => {
    expect(screen.queryAllByRole('tab')).toHaveLength(before + 1);
  });
  const tabs = screen.getAllByRole('tab');
  return tabs[tabs.length - 1] as HTMLElement;
}

describe('LiNote application shell', () => {
  it('renders all major regions in the required order', async () => {
    await renderReady();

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

  it('starts empty when there is no saved workspace', async () => {
    await renderReady();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.getByTestId('status-bar')).toHaveTextContent('No note open');
  });

  it('creates an empty note, switches modes, and reports saved state', async () => {
    const user = userEvent.setup();
    await renderReady();
    await createTab(user);

    expect(screen.getByTestId('status-bar')).toHaveTextContent('Saved');
    expect(screen.getByTestId('status-bar')).toHaveTextContent('Words 0');
    expect(screen.getByRole('textbox', { name: 'Document editor' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Plain' }));
    expect(screen.getByRole('textbox', { name: 'Plain-text editor' })).toBeInTheDocument();
    expect(screen.getByTestId('status-bar')).toHaveTextContent('Plain text');

    await user.click(screen.getByRole('button', { name: 'Rich' }));
    expect(screen.getByRole('textbox', { name: 'Document editor' })).toBeInTheDocument();
  });

  it('renames, closes, and restores a tab with Undo', async () => {
    const user = userEvent.setup();
    await renderReady();
    const tab = await createTab(user);

    await user.dblClick(tab);
    const input = screen.getByLabelText('Note title');
    await user.clear(input);
    await user.type(input, 'Project notes{Enter}');
    const renamed = await screen.findByRole('tab', { name: 'Project notes' });

    fireEvent.contextMenu(renamed.closest('.tab') as HTMLElement, {
      clientX: 20,
      clientY: 20,
    });
    await user.click(screen.getByRole('menuitem', { name: 'Close' }));

    expect(await screen.findByText(/Closed “Project notes”/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('tab', { name: 'Project notes' })).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('tab', { name: 'Project notes' })).toBeInTheDocument();
  });

  it('keeps notes in preview storage across a fresh app mount', async () => {
    const user = userEvent.setup();
    const first = await renderReady();
    const tab = await createTab(user);
    await user.dblClick(tab);
    const input = screen.getByLabelText('Note title');
    await user.clear(input);
    await user.type(input, 'Persisted note{Enter}');
    await screen.findByRole('tab', { name: 'Persisted note' });

    first.unmount();
    render(<App />);
    expect(await screen.findByRole('tab', { name: 'Persisted note' })).toBeInTheDocument();
  });

  it('closes all tabs into the normal empty state', async () => {
    const user = userEvent.setup();
    await renderReady();
    await createTab(user);
    await createTab(user);

    while (screen.queryAllByLabelText(/^Close /).length > 0) {
      const close = screen.queryAllByLabelText(/^Close /)[0];
      if (!close) break;
      await user.click(close);
    }

    expect(await screen.findByText('No notes open')).toBeInTheDocument();
    expect(screen.getByTestId('status-bar')).toHaveTextContent('No note open');
  });

  it('adds a tab from the File menu', async () => {
    const user = userEvent.setup();
    await renderReady();

    await user.click(screen.getByRole('menuitem', { name: 'File' }));
    await user.click(screen.getByRole('menuitem', { name: /^New tab/ }));
    expect(await screen.findByRole('tab', { name: 'Untitled note' })).toBeInTheDocument();
  });

  it('zooms the editor from the View menu', async () => {
    const user = userEvent.setup();
    await renderReady();
    await createTab(user);

    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    await user.click(screen.getByRole('menuitem', { name: /^Zoom in/ }));
    expect(screen.getByTestId('status-bar')).toHaveTextContent('110%');

    await user.click(screen.getByRole('menuitem', { name: 'View' }));
    await user.click(screen.getByRole('menuitem', { name: /^Reset zoom/ }));
    expect(screen.getByTestId('status-bar')).toHaveTextContent('100%');
  });

  it('changes theme and accent, and restores the saved appearance', async () => {
    const user = userEvent.setup();
    await renderReady();

    await user.click(screen.getByRole('button', { name: 'Appearance' }));
    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.dataset['theme']).toBe('dark');

    await user.click(screen.getByRole('radio', { name: 'Violet accent' }));
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#b79cff');

    await waitFor(() => {
      expect(window.localStorage.getItem('linote.appearance.v1')).toContain('"mode":"dark"');
    });
  });

  it('follows system theme changes while in system mode', async () => {
    const media = installMatchMedia(false);
    const user = userEvent.setup();
    await renderReady();

    await user.click(screen.getByRole('button', { name: 'Appearance' }));
    await user.click(screen.getByRole('radio', { name: 'System' }));

    expect(document.documentElement.dataset['theme']).toBe('light');
    act(() => media.setDark(true));
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('routes Ctrl+O, Ctrl+S, and Ctrl+Shift+S to the file service', async () => {
    const user = userEvent.setup();
    const service = createFileService();
    setFileServiceForTests(service);
    await renderReady();
    await createTab(user);

    const shell = screen.getByTestId('app-shell');
    fireEvent.keyDown(shell, { key: 'o', ctrlKey: true });
    await waitFor(() => expect(service.pickOpenFile).toHaveBeenCalledTimes(1));

    fireEvent.keyDown(shell, { key: 's', ctrlKey: true });
    await waitFor(() => expect(service.pickSaveFile).toHaveBeenCalledTimes(1));
    expect(service.pickSaveFile).toHaveBeenLastCalledWith(expect.stringMatching(/\.md$/), 'md');

    fireEvent.keyDown(shell, { key: 's', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(service.pickSaveFile).toHaveBeenCalledTimes(2));
  });

  it('supports a custom accent colour', async () => {
    const user = userEvent.setup();
    await renderReady();

    await user.click(screen.getByRole('button', { name: 'Appearance' }));
    const colourInput = screen.getByLabelText('Custom accent colour');
    fireEvent.change(colourInput, { target: { value: '#00aa66' } });

    expect(screen.getByRole('radio', { name: 'Custom accent' })).toBeChecked();
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#00aa66');
  });
});
