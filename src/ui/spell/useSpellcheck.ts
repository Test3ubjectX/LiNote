import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { extractSpellWords } from '../../editor/search';
import { getSpellService } from '../../lib/spell';
import type { SpellLanguages, SpellService, SpellStatus } from '../../lib/spell';

const CHECK_DEBOUNCE_MS = 450;
const EMPTY = new Set<string>();

interface SpellcheckOptions {
  readonly text: string;
  readonly enabled: boolean;
  readonly language: string;
  readonly personalWords: readonly string[];
  readonly service?: SpellService;
}

export interface SpellcheckState {
  readonly available: boolean;
  readonly languages: readonly string[];
  readonly language: string | null;
  readonly guidance: string | null;
  readonly misspelled: ReadonlySet<string>;
  readonly suggest: (word: string) => Promise<readonly string[]>;
  readonly ignoreWord: (word: string) => void;
}

/**
 * Debounced, local-only spell checking. Only unique candidate words are sent to
 * the Rust dictionary; results are cached per language and never alter the
 * document. Personal and ignored words are filtered before any request.
 */
export function useSpellcheck({
  text,
  enabled,
  language,
  personalWords,
  service = getSpellService(),
}: SpellcheckOptions): SpellcheckState {
  const [info, setInfo] = useState<SpellLanguages | null>(null);
  const [status, setStatus] = useState<SpellStatus | null>(null);
  const [misspelled, setMisspelled] = useState<ReadonlySet<string>>(EMPTY);
  const [checkedLanguage, setCheckedLanguage] = useState<string | null>(null);
  const [ignored, setIgnored] = useState<ReadonlySet<string>>(EMPTY);
  const cache = useRef(new Map<string, boolean>());
  const generation = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void service
      .languages()
      .then((languages) => {
        if (!cancelled) setInfo(languages);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setInfo({
            available: false,
            languages: [],
            selected: null,
            guidance:
              error instanceof Error ? error.message : 'Spell-check dictionaries are unavailable.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [service]);

  const languages = info?.languages ?? EMPTY_LANGUAGES;
  const selectedLanguage = useMemo(() => {
    if (!info?.available) return null;
    if (language && info.languages.includes(language)) return language;
    return info.selected ?? info.languages[0] ?? null;
  }, [info, language]);

  useEffect(() => {
    if (!selectedLanguage) return;
    let cancelled = false;
    cache.current.clear();
    void service
      .setLanguage(selectedLanguage)
      .then((nextStatus) => {
        if (cancelled) return;
        setStatus(nextStatus);
        setCheckedLanguage(nextStatus.available ? selectedLanguage : null);
        setMisspelled(EMPTY);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setStatus({
          available: false,
          language: selectedLanguage,
          guidance:
            error instanceof Error ? error.message : 'The spell-check dictionary could not load.',
        });
        setCheckedLanguage(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedLanguage, service]);

  const available = status?.available ?? info?.available ?? false;
  const guidance = status?.guidance ?? info?.guidance ?? null;
  const personal = useMemo(
    () => new Set(personalWords.map((word) => word.toLocaleLowerCase())),
    [personalWords],
  );

  useEffect(() => {
    if (!enabled || !available || !selectedLanguage || checkedLanguage !== selectedLanguage) {
      return;
    }
    const timeout = window.setTimeout(() => {
      const allWords = extractSpellWords(text);
      const relevant = allWords.filter((word) => {
        const lower = word.toLocaleLowerCase();
        return !personal.has(lower) && !ignored.has(lower);
      });
      const unknown = new Set(
        relevant
          .filter((word) => cache.current.get(word.toLocaleLowerCase()) === false)
          .map((word) => word.toLocaleLowerCase()),
      );
      const pending = [
        ...new Set(
          relevant
            .map((word) => word.toLocaleLowerCase())
            .filter((lower) => !cache.current.has(lower)),
        ),
      ];
      if (pending.length === 0) {
        setMisspelled(unknown);
        return;
      }
      const currentGeneration = ++generation.current;
      void (async () => {
        try {
          for (let offset = 0; offset < pending.length; offset += 2_000) {
            const chunk = pending.slice(offset, offset + 2_000);
            const unknownWords = await service.check(chunk);
            if (currentGeneration !== generation.current) return;
            for (const word of chunk) cache.current.set(word, true);
            for (const word of unknownWords) {
              cache.current.set(word.toLocaleLowerCase(), false);
              unknown.add(word.toLocaleLowerCase());
            }
          }
          setMisspelled(unknown);
        } catch (error: unknown) {
          if (currentGeneration !== generation.current) return;
          setMisspelled(EMPTY);
          setStatus({
            available: false,
            language: selectedLanguage,
            guidance: error instanceof Error ? error.message : 'Spell checking could not complete.',
          });
        }
      })();
    }, CHECK_DEBOUNCE_MS);
    return () => window.clearTimeout(timeout);
  }, [text, enabled, available, selectedLanguage, checkedLanguage, personal, ignored, service]);

  const suggest = useCallback(
    async (word: string) => {
      try {
        return await service.suggest(word);
      } catch {
        return [];
      }
    },
    [service],
  );

  const ignoreWord = useCallback((word: string) => {
    const lower = word.toLocaleLowerCase();
    setIgnored((current) => new Set([...current, lower]));
  }, []);

  const effectiveMisspelled =
    enabled && available && checkedLanguage === selectedLanguage
      ? misspelled
      : (EMPTY as ReadonlySet<string>);

  return {
    available,
    languages,
    language: selectedLanguage,
    guidance,
    misspelled: effectiveMisspelled,
    suggest,
    ignoreWord,
  };
}

const EMPTY_LANGUAGES: readonly string[] = [];
