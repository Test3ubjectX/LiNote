import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const windowApi = vi.hoisted(() => ({
  getCurrentWindow: vi.fn(),
  show: vi.fn(),
  setFocus: vi.fn(),
}));

const runtime = vi.hoisted(() => ({ tauri: false }));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: windowApi.getCurrentWindow,
}));

vi.mock('./backend', () => ({
  isTauriRuntime: () => runtime.tauri,
}));

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
}

describe('revealWindow', () => {
  beforeEach(() => {
    vi.resetModules();
    runtime.tauri = false;
    windowApi.show.mockReset().mockResolvedValue(undefined);
    windowApi.setFocus.mockReset().mockResolvedValue(undefined);
    windowApi.getCurrentWindow.mockReset().mockReturnValue({
      show: windowApi.show,
      setFocus: windowApi.setFocus,
    });
  });

  it('does nothing outside the Tauri runtime', async () => {
    const { revealWindow } = await import('./revealWindow');

    await revealWindow();

    expect(windowApi.getCurrentWindow).not.toHaveBeenCalled();
  });

  it('shows and focuses the main window exactly once', async () => {
    runtime.tauri = true;
    const { revealWindow } = await import('./revealWindow');

    await revealWindow();
    await revealWindow();

    expect(windowApi.show).toHaveBeenCalledTimes(1);
    expect(windowApi.setFocus).toHaveBeenCalledTimes(1);
  });

  it('swallows a rejected reveal so the Rust watchdog remains the fallback', async () => {
    runtime.tauri = true;
    windowApi.show.mockRejectedValue(new Error('permission denied'));
    const { revealWindow } = await import('./revealWindow');

    await expect(revealWindow()).resolves.toBeUndefined();
    expect(windowApi.setFocus).not.toHaveBeenCalled();
  });

  it('keeps the window hidden until the frontend reveals it', () => {
    const config = readJson('../../src-tauri/tauri.conf.json') as {
      app: { windows: Array<{ label: string; visible?: boolean; transparent?: boolean }> };
    };
    const main = config.app.windows.find((window) => window.label === 'main');
    expect(main?.transparent).toBe(true);
    expect(main?.visible).toBe(false);

    const capabilities = readJson('../../src-tauri/capabilities/default.json') as {
      permissions: string[];
    };
    expect(capabilities.permissions).toEqual(
      expect.arrayContaining(['core:window:allow-show', 'core:window:allow-set-focus']),
    );
  });
});
