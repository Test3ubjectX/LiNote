export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type AccentId = 'blue' | 'violet' | 'teal' | 'amber' | 'rose' | 'custom';
export type EditorFontId = 'sans' | 'system' | 'serif' | 'mono';

export interface AppearancePreferences {
  readonly mode: ThemeMode;
  readonly accent: AccentId;
  readonly customAccent: string;
  readonly editorFont: EditorFontId;
  readonly editorFontSize: number;
}

export interface AccentPreset {
  readonly id: Exclude<AccentId, 'custom'>;
  readonly label: string;
  readonly light: string;
  readonly dark: string;
}

/**
 * Accent colours are semantic tokens, not a paint palette. Light values keep
 * accent text readable on white; dark values stay legible on the dark surfaces.
 */
export const ACCENT_PRESETS: readonly AccentPreset[] = [
  { id: 'blue', label: 'Blue', light: '#1d4ed8', dark: '#7aa2ff' },
  { id: 'violet', label: 'Violet', light: '#6d28d9', dark: '#b79cff' },
  { id: 'teal', label: 'Teal', light: '#0f766e', dark: '#5eead4' },
  { id: 'amber', label: 'Amber', light: '#a16207', dark: '#fbbf24' },
  { id: 'rose', label: 'Rose', light: '#be123c', dark: '#fb7185' },
];

export const DEFAULT_APPEARANCE: AppearancePreferences = {
  mode: 'light',
  accent: 'blue',
  customAccent: '#2563eb',
  editorFont: 'sans',
  editorFontSize: 15,
};

/** Editor font stacks. Each falls back through commonly installed Linux fonts. */
export const EDITOR_FONT_STACKS: Readonly<Record<EditorFontId, string>> = {
  sans: "'Noto Sans', 'Segoe UI', system-ui, sans-serif",
  system: 'system-ui, sans-serif',
  serif: "'Noto Serif', Georgia, 'Times New Roman', serif",
  mono: "'Noto Sans Mono', 'DejaVu Sans Mono', monospace",
};

export const EDITOR_FONT_OPTIONS: ReadonlyArray<{ id: EditorFontId; label: string }> = [
  { id: 'sans', label: 'Noto Sans' },
  { id: 'system', label: 'System' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Monospace' },
];

export const MIN_EDITOR_FONT_SIZE = 12;
export const MAX_EDITOR_FONT_SIZE = 28;

export const APPEARANCE_STORAGE_KEY = 'linote.appearance.v1';

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'];
const ACCENT_IDS: readonly AccentId[] = ['blue', 'violet', 'teal', 'amber', 'rose', 'custom'];
const EDITOR_FONT_IDS: readonly EditorFontId[] = ['sans', 'system', 'serif', 'mono'];
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && THEME_MODES.includes(value as ThemeMode);
}

export function isAccentId(value: unknown): value is AccentId {
  return typeof value === 'string' && ACCENT_IDS.includes(value as AccentId);
}

/** Clamps a persisted font size; NaN and non-numbers fall back to the default. */
export function clampEditorFontSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    return DEFAULT_APPEARANCE.editorFontSize;
  return Math.min(MAX_EDITOR_FONT_SIZE, Math.max(MIN_EDITOR_FONT_SIZE, Math.round(value)));
}

export function isEditorFontId(value: unknown): value is EditorFontId {
  return typeof value === 'string' && EDITOR_FONT_IDS.includes(value as EditorFontId);
}

export function normalizeHexColour(value: unknown): string | null {
  return typeof value === 'string' && HEX_COLOUR.test(value) ? value.toLowerCase() : null;
}

/**
 * Parses persisted appearance data field by field. A bad field falls back to its
 * default instead of discarding the user's other valid preferences.
 */
export function parseAppearancePreferences(raw: string | null): AppearancePreferences {
  if (raw === null) return DEFAULT_APPEARANCE;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return DEFAULT_APPEARANCE;
  }
  if (!isRecord(parsed)) return DEFAULT_APPEARANCE;

  return {
    mode: isThemeMode(parsed['mode']) ? parsed['mode'] : DEFAULT_APPEARANCE.mode,
    accent: isAccentId(parsed['accent']) ? parsed['accent'] : DEFAULT_APPEARANCE.accent,
    customAccent: normalizeHexColour(parsed['customAccent']) ?? DEFAULT_APPEARANCE.customAccent,
    editorFont: isEditorFontId(parsed['editorFont'])
      ? parsed['editorFont']
      : DEFAULT_APPEARANCE.editorFont,
    editorFontSize: clampEditorFontSize(parsed['editorFontSize']),
  };
}

function createMemoryStorage(): SettingsStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

let fallbackStorage: SettingsStorage | null = null;

/** localStorage when available; an in-memory fallback keeps the UI usable in tests. */
export function getAppearanceStorage(): SettingsStorage {
  if (typeof window === 'undefined') {
    fallbackStorage ??= createMemoryStorage();
    return fallbackStorage;
  }
  try {
    const storage = window.localStorage;
    const probe = '__linote_storage_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    fallbackStorage ??= createMemoryStorage();
    return fallbackStorage;
  }
}

export function loadAppearancePreferences(
  storage: SettingsStorage = getAppearanceStorage(),
): AppearancePreferences {
  try {
    return parseAppearancePreferences(storage.getItem(APPEARANCE_STORAGE_KEY));
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function saveAppearancePreferences(
  preferences: AppearancePreferences,
  storage: SettingsStorage = getAppearanceStorage(),
): void {
  try {
    storage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // A full or blocked storage area must not break the interface; preferences
    // simply remain for the current session.
  }
}

export function resolveAccentColour(
  preferences: AppearancePreferences,
  theme: ResolvedTheme,
): string {
  if (preferences.accent === 'custom') {
    return normalizeHexColour(preferences.customAccent) ?? DEFAULT_APPEARANCE.customAccent;
  }
  const preset = ACCENT_PRESETS.find((candidate) => candidate.id === preferences.accent);
  if (!preset) return theme === 'dark' ? (ACCENT_PRESETS[0]?.dark ?? '#7aa2ff') : '#1d4ed8';
  return theme === 'dark' ? preset.dark : preset.light;
}

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map(
    (offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255,
  );
  const linear = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0);
}

/** Picks black or white text by whichever has the higher WCAG contrast ratio. */
export function accentContrastColour(accent: string): string {
  const hex = normalizeHexColour(accent);
  if (!hex) return '#ffffff';
  const luminance = relativeLuminance(hex);
  const whiteContrast = 1.05 / (luminance + 0.05);
  const darkContrast = (luminance + 0.05) / 0.05;
  return darkContrast >= whiteContrast ? '#101318' : '#ffffff';
}

export function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
