import { useCallback, useEffect, useState } from 'react';
import { getWorkspaceRepository } from '../../lib/persistence';
import type { WorkspaceRepository } from '../../lib/persistence/repository';
import type { EditingMode } from '../../lib/persistence/types';

const DEFAULT_MODE_KEY = 'writing.defaultMode';
const LINE_NUMBERS_KEY = 'writing.lineNumbers';
const CURSOR_POSITION_KEY = 'writing.cursorPosition';
const WORD_COUNT_KEY = 'writing.wordCount';

export interface WritingPreferences {
  readonly loaded: boolean;
  /** Mode a brand-new empty tab opens in; open/imported files keep their format. */
  readonly defaultMode: EditingMode;
  readonly lineNumbers: boolean;
  /** Status-bar detail that can be hidden; the save state never is. */
  readonly cursorPosition: boolean;
  readonly wordCount: boolean;
  readonly setDefaultMode: (mode: EditingMode) => void;
  readonly setLineNumbers: (enabled: boolean) => void;
  readonly setCursorPosition: (enabled: boolean) => void;
  readonly setWordCount: (enabled: boolean) => void;
}

/**
 * Settings that describe the writing surface rather than one document. New tabs
 * default to plain text (the product rule); choosing rich here does not convert
 * existing notes, and TXT/Markdown files still open in their own mode.
 *
 * Cursor position and word count default on. Saving them as `'false'` keeps an
 * older settings row, which lacks the key, on the visible default.
 */
export function useWritingPreferences(
  repository: WorkspaceRepository = getWorkspaceRepository(),
): WritingPreferences {
  const [loaded, setLoaded] = useState(false);
  const [defaultMode, setDefaultModeState] = useState<EditingMode>('plain');
  const [lineNumbers, setLineNumbersState] = useState(false);
  const [cursorPosition, setCursorPositionState] = useState(true);
  const [wordCount, setWordCountState] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void repository
      .loadSettings()
      .then((settings) => {
        if (cancelled) return;
        if (settings[DEFAULT_MODE_KEY] === 'rich') setDefaultModeState('rich');
        if (settings[LINE_NUMBERS_KEY] === 'true') setLineNumbersState(true);
        if (settings[CURSOR_POSITION_KEY] === 'false') setCursorPositionState(false);
        if (settings[WORD_COUNT_KEY] === 'false') setWordCountState(false);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [repository]);

  const save = useCallback(
    (key: string, value: string) => {
      void repository.saveSetting(key, value).catch(() => undefined);
    },
    [repository],
  );

  const setDefaultMode = useCallback(
    (mode: EditingMode) => {
      setDefaultModeState(mode);
      save(DEFAULT_MODE_KEY, mode);
    },
    [save],
  );

  const setLineNumbers = useCallback(
    (enabled: boolean) => {
      setLineNumbersState(enabled);
      save(LINE_NUMBERS_KEY, enabled ? 'true' : 'false');
    },
    [save],
  );

  const setCursorPosition = useCallback(
    (enabled: boolean) => {
      setCursorPositionState(enabled);
      save(CURSOR_POSITION_KEY, enabled ? 'true' : 'false');
    },
    [save],
  );

  const setWordCount = useCallback(
    (enabled: boolean) => {
      setWordCountState(enabled);
      save(WORD_COUNT_KEY, enabled ? 'true' : 'false');
    },
    [save],
  );

  return {
    loaded,
    defaultMode,
    lineNumbers,
    cursorPosition,
    wordCount,
    setDefaultMode,
    setLineNumbers,
    setCursorPosition,
    setWordCount,
  };
}
