import { invoke } from '@tauri-apps/api/core';
import type { SpellLanguages, SpellService, SpellStatus } from './types';

export const tauriSpellService: SpellService = {
  languages: () => invoke<SpellLanguages>('spell_languages'),
  setLanguage: (language) => invoke<SpellStatus>('spell_set_language', { language }),
  check: (words) => invoke<string[]>('spell_check', { words: [...words] }),
  suggest: (word) => invoke<string[]>('spell_suggest', { word }),
};
