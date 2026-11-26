import { describe, expect, it } from 'vitest';
import {
  ACCENT_PRESETS,
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
  accentContrastColour,
  isAccentId,
  isThemeMode,
  loadAppearancePreferences,
  normalizeHexColour,
  parseAppearancePreferences,
  resolveAccentColour,
  saveAppearancePreferences,
} from './appearanceSettings';
import type { SettingsStorage } from './appearanceSettings';

function memoryStorage(initial: Record<string, string> = {}): SettingsStorage {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe('appearance settings', () => {
  it('follows the system theme with the muted orange accent by default', () => {
    expect(parseAppearancePreferences(null)).toEqual(DEFAULT_APPEARANCE);
    expect(DEFAULT_APPEARANCE.mode).toBe('system');
    expect(DEFAULT_APPEARANCE.accent).toBe('orange');
  });

  it('round-trips valid preferences through storage', () => {
    const storage = memoryStorage();
    const preferences = {
      ...DEFAULT_APPEARANCE,
      mode: 'dark' as const,
      accent: 'teal' as const,
      customAccent: '#00ffaa',
    };

    saveAppearancePreferences(preferences, storage);
    expect(loadAppearancePreferences(storage)).toEqual(preferences);
    expect(storage.getItem(APPEARANCE_STORAGE_KEY)).toContain('"mode":"dark"');
  });

  it('falls back per field instead of discarding valid preferences', () => {
    const parsed = parseAppearancePreferences(
      JSON.stringify({ mode: 'purple', accent: 'violet', customAccent: 'not-a-colour' }),
    );
    expect(parsed.mode).toBe('system');
    expect(parsed.accent).toBe('violet');
    expect(parsed.customAccent).toBe(DEFAULT_APPEARANCE.customAccent);
  });

  it('ignores corrupt or non-object storage values', () => {
    expect(parseAppearancePreferences('{bad json')).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearancePreferences('"dark"')).toEqual(DEFAULT_APPEARANCE);
  });

  it('validates theme modes, accent ids, and hex colours', () => {
    expect(isThemeMode('system')).toBe(true);
    expect(isThemeMode('sepia')).toBe(false);
    expect(isAccentId('rose')).toBe(true);
    expect(isAccentId('orange')).toBe(true);
    expect(isAccentId('magenta')).toBe(false);
    expect(normalizeHexColour('#AABBCC')).toBe('#aabbcc');
    expect(normalizeHexColour('#abc')).toBeNull();
    expect(normalizeHexColour(null)).toBeNull();
  });

  it('resolves preset accents for each theme', () => {
    const blue = { ...DEFAULT_APPEARANCE, accent: 'blue' as const };
    expect(resolveAccentColour(blue, 'light')).toBe('#1d4ed8');
    expect(resolveAccentColour(blue, 'dark')).toBe('#7aa2ff');
    expect(resolveAccentColour(DEFAULT_APPEARANCE, 'light')).toBe('#b85c2b');
    expect(resolveAccentColour(DEFAULT_APPEARANCE, 'dark')).toBe('#efa97e');
    expect(ACCENT_PRESETS).toHaveLength(6);
  });

  it('uses the custom accent when selected', () => {
    const preferences = {
      ...DEFAULT_APPEARANCE,
      accent: 'custom' as const,
      customAccent: '#123456',
    };
    expect(resolveAccentColour(preferences, 'light')).toBe('#123456');
    expect(resolveAccentColour(preferences, 'dark')).toBe('#123456');
  });

  it('chooses readable foreground colours for accents', () => {
    expect(accentContrastColour('#1d4ed8')).toBe('#ffffff');
    expect(accentContrastColour('#fbbf24')).toBe('#101318');
    expect(accentContrastColour('#000000')).toBe('#ffffff');
    expect(accentContrastColour('#ffffff')).toBe('#101318');
    expect(accentContrastColour('invalid')).toBe('#ffffff');
  });

  it('returns defaults when storage cannot be read', () => {
    const storage: SettingsStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => undefined,
    };
    expect(loadAppearancePreferences(storage)).toEqual(DEFAULT_APPEARANCE);
    expect(() => saveAppearancePreferences(DEFAULT_APPEARANCE, storage)).not.toThrow();
  });
});
