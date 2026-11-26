import { getWorkspaceRepository } from '../../lib/persistence';
import {
  loadAppearancePreferences,
  parseAppearancePreferences,
  saveAppearancePreferences,
} from './appearanceSettings';
import type { AppearancePreferences, SettingsStorage } from './appearanceSettings';

export const APPEARANCE_SETTING_KEY = 'appearance';

/**
 * Loads appearance preferences from SQLite. If the database has no setting yet,
 * the earlier local-storage value is validated, written to the database, and
 * returned. The local copy is only a fallback/mirror and is never allowed to
 * overwrite an existing database value.
 */
export async function loadPersistedAppearance(
  storage?: SettingsStorage,
): Promise<AppearancePreferences> {
  try {
    const settings = await getWorkspaceRepository().loadSettings();
    const raw = settings[APPEARANCE_SETTING_KEY];
    if (raw) return parseAppearancePreferences(raw);

    const local = loadAppearancePreferences(storage);
    await getWorkspaceRepository().saveSetting(APPEARANCE_SETTING_KEY, JSON.stringify(local));
    return local;
  } catch {
    return loadAppearancePreferences(storage);
  }
}

/** Writes the database value first; the local mirror keeps browser fallback working. */
export async function persistAppearance(
  preferences: AppearancePreferences,
  storage?: SettingsStorage,
): Promise<void> {
  saveAppearancePreferences(preferences, storage);
  try {
    await getWorkspaceRepository().saveSetting(APPEARANCE_SETTING_KEY, JSON.stringify(preferences));
  } catch {
    // Local storage remains the fallback when the database is unavailable.
  }
}
