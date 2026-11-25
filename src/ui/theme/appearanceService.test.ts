import { afterEach, describe, expect, it } from 'vitest';
import {
  createPreviewRepository,
  createMemoryStorage,
} from '../../lib/persistence/previewRepository';
import { setWorkspaceRepositoryForTests } from '../../lib/persistence';
import type { WorkspaceRepository } from '../../lib/persistence/repository';
import { DEFAULT_APPEARANCE, saveAppearancePreferences } from './appearanceSettings';
import type { SettingsStorage } from './appearanceSettings';
import {
  APPEARANCE_SETTING_KEY,
  loadPersistedAppearance,
  persistAppearance,
} from './appearanceService';

function storage(): SettingsStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

let repository: WorkspaceRepository | null = null;

afterEach(() => {
  setWorkspaceRepositoryForTests(null);
  repository = null;
});

describe('appearance settings migration', () => {
  it('imports valid Phase 1 local settings once and prefers the database later', async () => {
    const settingsStorage = storage();
    repository = createPreviewRepository(createMemoryStorage());
    setWorkspaceRepositoryForTests(repository);
    saveAppearancePreferences(
      { ...DEFAULT_APPEARANCE, mode: 'dark', accent: 'violet', customAccent: '#123456' },
      settingsStorage,
    );

    const first = await loadPersistedAppearance(settingsStorage);
    expect(first).toEqual({
      mode: 'dark',
      accent: 'violet',
      customAccent: '#123456',
      editorFont: DEFAULT_APPEARANCE.editorFont,
      editorFontSize: DEFAULT_APPEARANCE.editorFontSize,
    });

    const stored = await repository.loadSettings();
    expect(stored[APPEARANCE_SETTING_KEY]).toContain('"mode":"dark"');

    saveAppearancePreferences({ ...DEFAULT_APPEARANCE, mode: 'light' }, settingsStorage);
    const second = await loadPersistedAppearance(settingsStorage);
    expect(second.mode).toBe('dark');
  });

  it('uses defaults for invalid legacy values and persists them', async () => {
    const settingsStorage = storage();
    settingsStorage.setItem(
      'linote.appearance.v1',
      JSON.stringify({ mode: 'sepia', accent: 'orange', customAccent: 'nope' }),
    );
    repository = createPreviewRepository(createMemoryStorage());
    setWorkspaceRepositoryForTests(repository);

    const loaded = await loadPersistedAppearance(settingsStorage);
    expect(loaded).toEqual(DEFAULT_APPEARANCE);
    const stored = await repository.loadSettings();
    expect(stored[APPEARANCE_SETTING_KEY]).toBeTruthy();
  });

  it('persists changes to the database and the local mirror', async () => {
    const settingsStorage = storage();
    repository = createPreviewRepository(createMemoryStorage());
    setWorkspaceRepositoryForTests(repository);

    await persistAppearance(
      { ...DEFAULT_APPEARANCE, mode: 'light', accent: 'teal', customAccent: '#00aa88' },
      settingsStorage,
    );

    const stored = await repository.loadSettings();
    expect(stored[APPEARANCE_SETTING_KEY]).toContain('"accent":"teal"');
    expect(settingsStorage.getItem('linote.appearance.v1')).toContain('"mode":"light"');
  });
});
