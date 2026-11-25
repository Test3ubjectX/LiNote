import { useCallback, useEffect, useState } from 'react';
import { getWorkspaceRepository } from '../../lib/persistence';
import type { WorkspaceRepository } from '../../lib/persistence/repository';

const ENABLED_KEY = 'spell.enabled';
const LANGUAGE_KEY = 'spell.language';
const PERSONAL_KEY = 'spell.personal';

export interface SpellPreferences {
  readonly loaded: boolean;
  readonly enabled: boolean;
  readonly language: string;
  readonly personalWords: readonly string[];
  readonly setEnabled: (enabled: boolean) => void;
  readonly setLanguage: (language: string) => void;
  readonly addWord: (word: string) => void;
}

function parsePersonalWords(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [
      ...new Set(
        parsed
          .filter((value): value is string => typeof value === 'string')
          .map((value) => value.trim())
          .filter((value) => value.length > 0 && value.length <= 100)
          .slice(0, 1_000),
      ),
    ];
  } catch {
    return [];
  }
}

/** Persisted spell preferences; defaults preserve a useful out-of-box experience. */
export function useSpellPreferences(
  repository: WorkspaceRepository = getWorkspaceRepository(),
): SpellPreferences {
  const [loaded, setLoaded] = useState(false);
  const [enabled, setEnabledState] = useState(true);
  const [language, setLanguageState] = useState('');
  const [personalWords, setPersonalWords] = useState<readonly string[]>([]);

  useEffect(() => {
    let cancelled = false;
    void repository
      .loadSettings()
      .then((settings) => {
        if (cancelled) return;
        setEnabledState(settings[ENABLED_KEY] !== 'false');
        setLanguageState(settings[LANGUAGE_KEY] ?? '');
        setPersonalWords(parsePersonalWords(settings[PERSONAL_KEY]));
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [repository]);

  const setEnabled = useCallback(
    (value: boolean) => {
      setEnabledState(value);
      void repository.saveSetting(ENABLED_KEY, value ? 'true' : 'false').catch(() => undefined);
    },
    [repository],
  );

  const setLanguage = useCallback(
    (value: string) => {
      setLanguageState(value);
      void repository.saveSetting(LANGUAGE_KEY, value).catch(() => undefined);
    },
    [repository],
  );

  const addWord = useCallback(
    (word: string) => {
      const trimmed = word.trim();
      if (!trimmed || trimmed.length > 100) return;
      setPersonalWords((current) => {
        if (
          current.some((candidate) => candidate.toLocaleLowerCase() === trimmed.toLocaleLowerCase())
        ) {
          return current;
        }
        const next = [...current, trimmed].slice(-1_000);
        const serialized = JSON.stringify(next);
        // The settings table caps values at 16 KiB; never silently attempt a write
        // that the store will reject.
        if (serialized.length > 12 * 1024) return current;
        void repository.saveSetting(PERSONAL_KEY, serialized).catch(() => undefined);
        return next;
      });
    },
    [repository],
  );

  return { loaded, enabled, language, personalWords, setEnabled, setLanguage, addWord };
}
