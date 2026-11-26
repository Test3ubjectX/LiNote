import { getWorkspaceRepository } from '../../lib/persistence';

/** Automatic update checks are opt-out; they only ever read a release manifest. */
export const UPDATES_ENABLED_SETTING_KEY = 'updates.enabled';

export async function loadUpdatesEnabled(): Promise<boolean> {
  try {
    const settings = await getWorkspaceRepository().loadSettings();
    return settings[UPDATES_ENABLED_SETTING_KEY] !== 'false';
  } catch {
    return true;
  }
}

export async function persistUpdatesEnabled(enabled: boolean): Promise<void> {
  try {
    await getWorkspaceRepository().saveSetting(
      UPDATES_ENABLED_SETTING_KEY,
      enabled ? 'true' : 'false',
    );
  } catch {
    // The switch still applies for this session; the next launch falls back to the
    // stored value. Update preferences never block editing.
  }
}
