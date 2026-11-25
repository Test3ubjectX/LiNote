import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE } from './appearanceSettings';
import type { SettingsStorage } from './appearanceSettings';
import { ThemeProvider } from './ThemeProvider';
import { useTheme } from './useTheme';

function memoryStorage(): SettingsStorage & { read(key: string): string | null } {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    read: (key) => values.get(key) ?? null,
  };
}

function Probe() {
  const { preferences, resolvedTheme, setMode, setAccent, setCustomAccent } = useTheme();
  return (
    <div>
      <span data-testid="mode">{preferences.mode}</span>
      <span data-testid="resolved">{resolvedTheme}</span>
      <span data-testid="accent-id">{preferences.accent}</span>
      <button type="button" onClick={() => setMode('dark')}>
        Go dark
      </button>
      <button type="button" onClick={() => setMode('system')}>
        Follow system
      </button>
      <button type="button" onClick={() => setAccent('teal')}>
        Teal accent
      </button>
      <button type="button" onClick={() => setCustomAccent('#ff00aa')}>
        Custom accent
      </button>
    </div>
  );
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

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-theme');
  const root = document.documentElement;
  root.style.removeProperty('--accent');
  root.style.removeProperty('--accent-contrast');
});

describe('ThemeProvider', () => {
  it('applies the default light theme and blue accent', () => {
    render(
      <ThemeProvider persist={false}>
        <Probe />
      </ThemeProvider>,
    );

    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#1d4ed8');
    expect(screen.getByTestId('resolved')).toHaveTextContent('light');
  });

  it('switches theme and accent, and persists the choice', async () => {
    const storage = memoryStorage();
    const user = userEvent.setup();

    render(
      <ThemeProvider storage={storage}>
        <Probe />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Go dark' }));
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#7aa2ff');

    await user.click(screen.getByRole('button', { name: 'Teal accent' }));
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#5eead4');
    expect(storage.read('linote.appearance.v1')).toContain('"mode":"dark"');
    expect(storage.read('linote.appearance.v1')).toContain('"accent":"teal"');
  });

  it('applies a custom accent and its readable foreground', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider persist={false}>
        <Probe />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Custom accent' }));

    expect(screen.getByTestId('accent-id')).toHaveTextContent('custom');
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#ff00aa');
    expect(document.documentElement.style.getPropertyValue('--accent-contrast')).toBe('#101318');
  });

  it('follows the system preference and reacts to changes', async () => {
    const media = installMatchMedia(false);
    const user = userEvent.setup();

    render(
      <ThemeProvider persist={false} initialPreferences={{ ...DEFAULT_APPEARANCE, mode: 'system' }}>
        <Probe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('resolved')).toHaveTextContent('light');

    act(() => media.setDark(true));

    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Go dark' }));
    expect(screen.getByTestId('mode')).toHaveTextContent('dark');
  });

  it('applies editor font family and size as CSS variables', () => {
    render(
      <ThemeProvider
        persist={false}
        initialPreferences={{ ...DEFAULT_APPEARANCE, editorFont: 'mono', editorFontSize: 20 }}
      >
        <Probe />
      </ThemeProvider>,
    );
    expect(document.documentElement.style.getPropertyValue('--editor-font-size')).toBe('20px');
    expect(document.documentElement.style.getPropertyValue('--font-editor')).toContain('monospace');
  });

  it('throws when useTheme is used outside the provider', () => {
    expect(() => render(<Probe />)).toThrow(/ThemeProvider/);
  });
});
