import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  accentContrastColour,
  getSystemTheme,
  loadAppearancePreferences,
  normalizeHexColour,
  resolveAccentColour,
} from './appearanceSettings';
import { persistAppearance } from './appearanceService';
import type {
  AccentId,
  AppearancePreferences,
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

  const value = useMemo<ThemeContextValue>(
    () => ({ preferences, resolvedTheme, setMode, setAccent, setCustomAccent }),
    [preferences, resolvedTheme, setMode, setAccent, setCustomAccent],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
