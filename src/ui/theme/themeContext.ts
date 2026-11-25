import { createContext } from 'react';
import type { AppearancePreferences, ResolvedTheme } from './appearanceSettings';

export interface ThemeContextValue {
  readonly preferences: AppearancePreferences;
  readonly resolvedTheme: ResolvedTheme;
  readonly setMode: (mode: AppearancePreferences['mode']) => void;
  readonly setAccent: (accent: AppearancePreferences['accent']) => void;
  readonly setCustomAccent: (colour: string) => void;
  readonly setEditorFont: (font: AppearancePreferences['editorFont']) => void;
  readonly setEditorFontSize: (size: number) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);
