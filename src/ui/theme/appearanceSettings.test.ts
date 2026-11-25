import { describe, expect, it } from 'vitest';
import {
  ACCENT_PRESETS,
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
  accentContrastColour,
  MAX_EDITOR_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  clampEditorFontSize,
  isAccentId,
  isEditorFontId,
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
  it('uses light and blue as the defaults', () => {
    expect(parseAppearancePreferences(null)).toEqual(DEFAULT_APPEARANCE);
    expect(DEFAULT_APPEARANCE.mode).toBe('light');
    expect(DEFAULT_APPEARANCE.accent).toBe('blue');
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
    expect(parsed.mode).toBe('light');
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
    expect(isAccentId('orange')).toBe(false);
    expect(normalizeHexColour('#AABBCC')).toBe('#aabbcc');
    expect(normalizeHexColour('#abc')).toBeNull();
    expect(normalizeHexColour(null)).toBeNull();
  });

  it('resolves preset accents for each theme', () => {
    const preferences = { ...DEFAULT_APPEARANCE, accent: 'blue' as const };
    expect(resolveAccentColour(preferences, 'light')).toBe('#1d4ed8');
    expect(resolveAccentColour(preferences, 'dark')).toBe('#7aa2ff');
    expect(ACCENT_PRESETS).toHaveLength(5);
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

  it('clamps editor font size and rejects unknown font families', () => {
    expect(clampEditorFontSize(15)).toBe(15);
    expect(clampEditorFontSize(2)).toBe(MIN_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize(999)).toBe(MAX_EDITOR_FONT_SIZE);
    expect(clampEditorFontSize(15.6)).toBe(16);
    expect(clampEditorFontSize('15')).toBe(DEFAULT_APPEARANCE.editorFontSize);
    expect(clampEditorFontSize(Number.NaN)).toBe(DEFAULT_APPEARANCE.editorFontSize);
    expect(clampEditorFontSize(Infinity)).toBe(DEFAULT_APPEARANCE.editorFontSize);

    expect(isEditorFontId('serif')).toBe(true);
    expect(isEditorFontId('comic')).toBe(false);
  });

  it('parses editor text preferences field by field', () => {
    const parsed = parseAppearancePreferences(
      JSON.stringify({
        mode: 'dark',
        accent: 'rose',
        customAccent: '#000000',
        editorFont: 'mono',
        editorFontSize: 18,
      }),
    );
    expect(parsed.editorFont).toBe('mono');
    expect(parsed.editorFontSize).toBe(18);
    expect(parsed.mode).toBe('dark');

    const fallback = parseAppearancePreferences(
      JSON.stringify({ editorFont: 'comic', editorFontSize: 'large' }),
    );
    expect(fallback.editorFont).toBe(DEFAULT_APPEARANCE.editorFont);
    expect(fallback.editorFontSize).toBe(DEFAULT_APPEARANCE.editorFontSize);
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
