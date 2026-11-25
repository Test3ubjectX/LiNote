import { createContext } from 'react';
import type { AppearancePreferences, ResolvedTheme } from './appearanceSettings';

export interface ThemeContextValue {
  readonly preferences: AppearancePreferences;
  readonly resolvedTheme: ResolvedTheme;
  readonly setMode: (mode: AppearancePreferences['mode']) => void;
  readonly setAccent: (accent: AppearancePreferences['accent']) => void;
  readonly setCustomAccent: (colour: string) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);
