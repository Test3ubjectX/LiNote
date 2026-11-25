import { isTauriRuntime } from '../backend';
import { tauriSpellService } from './tauriSpellService';
import type { SpellService } from './types';

const unavailable = {
  available: false,
  languages: [],
  selected: null,
  guidance:
    'Spell checking uses local Hunspell dictionaries in the desktop application. Browser preview has no dictionary access.',
};

function createPreviewSpellService(): SpellService {
  return {
    languages: async () => unavailable,
    setLanguage: async () => ({
      available: false,
      language: null,
      guidance: unavailable.guidance,
    }),
    check: async () => [],
    suggest: async () => [],
  };
}

let service: SpellService | null = null;

export function getSpellService(): SpellService {
  if (!service) service = isTauriRuntime() ? tauriSpellService : createPreviewSpellService();
  return service;
}

export function setSpellServiceForTests(next: SpellService | null): void {
  service = next;
}

export type { SpellLanguages, SpellService, SpellStatus } from './types';
