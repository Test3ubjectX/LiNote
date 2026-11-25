import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  EDITOR_FONT_STACKS,
  accentContrastColour,
  clampEditorFontSize,
  getSystemTheme,
  loadAppearancePreferences,
  normalizeHexColour,
  resolveAccentColour,
} from './appearanceSettings';
import { persistAppearance } from './appearanceService';
import type {
  AccentId,
  AppearancePreferences,
  EditorFontId,
  ResolvedTheme,
  SettingsStorage,
  ThemeMode,
} from './appearanceSettings';
import { ThemeContext } from './themeContext';
import type { ThemeContextValue } from './themeContext';

interface ThemeProviderProps {
  readonly children: ReactNode;
  readonly initialPreferences?: AppearancePreferences;
  readonly storage?: SettingsStorage;
  /** Disable only in tests that should not touch storage. */
  readonly persist?: boolean;
}

export function ThemeProvider({
  children,
  initialPreferences,
  storage,
  persist = true,
}: ThemeProviderProps) {
  const [preferences, setPreferences] = useState<AppearancePreferences>(() => {
    if (initialPreferences) return initialPreferences;
    return storage ? loadAppearancePreferences(storage) : loadAppearancePreferences();
  });
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme());

  useEffect(() => {
    if (preferences.mode !== 'system') return;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemTheme(query.matches ? 'dark' : 'light');
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [preferences.mode]);

  const resolvedTheme: ResolvedTheme =
    preferences.mode === 'system' ? systemTheme : preferences.mode;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset['theme'] = resolvedTheme;
    const accent = resolveAccentColour(preferences, resolvedTheme);
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-contrast', accentContrastColour(accent));
    root.style.setProperty('--editor-font-size', `${preferences.editorFontSize}px`);
    root.style.setProperty('--font-editor', EDITOR_FONT_STACKS[preferences.editorFont]);
  }, [preferences, resolvedTheme]);

  useEffect(() => {
    if (!persist) return;
    void persistAppearance(preferences, storage);
  }, [persist, preferences, storage]);

  const setMode = useCallback((mode: ThemeMode) => {
    setPreferences((current) => ({ ...current, mode }));
  }, []);

  const setAccent = useCallback((accent: AccentId) => {
    setPreferences((current) => ({ ...current, accent }));
  }, []);

  const setCustomAccent = useCallback((colour: string) => {
    const normalized = normalizeHexColour(colour);
    if (!normalized) return;
    setPreferences((current) => ({ ...current, accent: 'custom', customAccent: normalized }));
  }, []);

  const setEditorFont = useCallback((editorFont: EditorFontId) => {
    setPreferences((current) => ({ ...current, editorFont }));
  }, []);

  const setEditorFontSize = useCallback((size: number) => {
    setPreferences((current) => ({ ...current, editorFontSize: clampEditorFontSize(size) }));
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preferences,
      resolvedTheme,
      setMode,
      setAccent,
      setCustomAccent,
      setEditorFont,
      setEditorFontSize,
    }),
    [
      preferences,
      resolvedTheme,
      setMode,
      setAccent,
      setCustomAccent,
      setEditorFont,
      setEditorFontSize,
    ],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
