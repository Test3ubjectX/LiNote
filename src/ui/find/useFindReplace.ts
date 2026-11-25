import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { TextSelection } from 'prosemirror-state';
import type { EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { replaceRichMatches } from '../../editor/replace';
import type { PlainTextEditorHandle } from '../../editor/view/PlainTextEditor';
import {
  applyReplacements,
  findMatches,
  findRichMatches,
  type RichSearchMatch,
  type SearchOptions,
  type TextMatch,
} from '../../editor/search';
import type { EditorSession } from '../workspace/useWorkspace';

interface FindReplaceOptions {
  readonly session: EditorSession | null;
  readonly editorView: EditorView | null;
  readonly plainEditorRef: RefObject<PlainTextEditorHandle | null>;
  readonly tabId: string | null;
}

export interface FindReplaceState {
  readonly open: boolean;
  readonly replaceMode: boolean;
  readonly query: string;
  readonly replacement: string;
  readonly focusNonce: number;
  readonly caseSensitive: boolean;
  readonly wholeWord: boolean;
  readonly matches: readonly (TextMatch | RichSearchMatch)[];
  readonly currentIndex: number;
  readonly message: string | null;
  readonly openFind: () => void;
  readonly openReplace: () => void;
  readonly close: () => void;
  readonly setQuery: (value: string) => void;
  readonly setReplacement: (value: string) => void;
  readonly toggleCaseSensitive: () => void;
  readonly toggleWholeWord: () => void;
  readonly next: () => void;
  readonly previous: () => void;
  readonly replaceCurrent: () => void;
  readonly replaceAll: () => void;
  readonly toggleReplaceMode: () => void;
}

export function useFindReplace({
  session,
  editorView,
  plainEditorRef,
  tabId,
}: FindReplaceOptions): FindReplaceState {
  const [open, setOpen] = useState(false);
  const [replaceMode, setReplaceMode] = useState(false);
  const [query, setQueryValue] = useState('');
  const [replacement, setReplacementValue] = useState('');
  const [focusNonce, setFocusNonce] = useState(0);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const previousTab = useRef<string | null>(tabId);

  const options: SearchOptions = useMemo(
    () => ({ caseSensitive, wholeWord }),
    [caseSensitive, wholeWord],
  );

  const richMode = session?.mode === 'rich';
  const document = session?.state.doc;
  const draft = session?.draft ?? '';
  const matches = useMemo(() => {
    if (!document || !query) return [];
    if (richMode) return findRichMatches(document, query, options);
    return findMatches(draft, query, options);
  }, [document, draft, query, options, richMode]);

  const currentIndex = matches.length === 0 ? -1 : Math.min(activeIndex, matches.length - 1);

  useEffect(() => {
    if (previousTab.current !== tabId) {
      previousTab.current = tabId;
      setActiveIndex(0);
      setMessage(null);
    }
  }, [tabId]);

  useEffect(() => {
    if (!open || matches.length === 0 || currentIndex < 0) return;
    const match = matches[currentIndex];
    if (!match) return;
    if (richMode) {
      if (!editorView) return;
      const from = (match as RichSearchMatch).from;
      const to = (match as RichSearchMatch).to;
      const selection = TextSelection.create(editorView.state.doc, from, to);
      const transaction = editorView.state.tr.setSelection(selection);
      try {
        editorView.dispatch(transaction.scrollIntoView());
      } catch {
        // jsdom has no layout; the selection still applies in real WebViews.
      }
    } else {
      plainEditorRef.current?.selectRange(match.start, match.end);
    }
  }, [open, matches, currentIndex, richMode, editorView, plainEditorRef]);

  const setQuery = useCallback((value: string) => {
    setQueryValue(value);
    setActiveIndex(0);
    setMessage(null);
  }, []);

  const selectedText = useCallback((): string => {
    if (!session) return '';
    if (richMode) {
      const state: EditorState = session.state;
      const { from, to } = state.selection;
      if (from === to) return '';
      return state.doc.textBetween(from, to, ' ').slice(0, 200);
    }
    const selection = plainEditorRef.current?.selection();
    if (!selection || selection.anchor === selection.head) return '';
    return session.draft
      .slice(Math.min(selection.anchor, selection.head), Math.max(selection.anchor, selection.head))
      .slice(0, 200);
  }, [session, richMode, plainEditorRef]);

  const openFind = useCallback(() => {
    setReplaceMode(false);
    setOpen(true);
    setFocusNonce((value) => value + 1);
    const selected = selectedText();
    if (selected && !selected.includes('\n')) setQueryValue(selected);
    setMessage(null);
  }, [selectedText]);

  const openReplace = useCallback(() => {
    setReplaceMode(true);
    setOpen(true);
    setFocusNonce((value) => value + 1);
    const selected = selectedText();
    if (selected && !selected.includes('\n')) setQueryValue(selected);
    setMessage(null);
  }, [selectedText]);

  const close = useCallback(() => {
    setOpen(false);
    setMessage(null);
    if (richMode) editorView?.focus();
    else plainEditorRef.current?.focus();
  }, [richMode, editorView, plainEditorRef]);

  const next = useCallback(() => {
    if (matches.length === 0) return;
    setActiveIndex((current) => (Math.min(current, matches.length - 1) + 1) % matches.length);
  }, [matches.length]);

  const previous = useCallback(() => {
    if (matches.length === 0) return;
    setActiveIndex(
      (current) => (Math.min(current, matches.length - 1) - 1 + matches.length) % matches.length,
    );
  }, [matches.length]);

  const replaceCurrent = useCallback(() => {
    if (!session || matches.length === 0 || currentIndex < 0) return;
    const match = matches[currentIndex];
    if (!match) return;
    if (richMode) {
      if (replacement.includes('\n')) {
        setMessage('Rich-text replacement must be a single line.');
        return;
      }
      if (!editorView) return;
      const rich = match as RichSearchMatch;
      const transaction = replaceRichMatches(editorView.state, [rich], replacement);
      transaction.setSelection(
        TextSelection.create(transaction.doc, rich.from + replacement.length),
      );
      editorView.dispatch(transaction.scrollIntoView());
    } else {
      plainEditorRef.current?.replaceRange(match.start, match.end, replacement);
    }
    setMessage('Replaced 1 occurrence.');
  }, [session, matches, currentIndex, richMode, replacement, editorView, plainEditorRef]);

  const replaceAll = useCallback(() => {
    if (!session || matches.length === 0) return;
    if (richMode) {
      if (replacement.includes('\n')) {
        setMessage('Rich-text replacement must be a single line.');
        return;
      }
      if (!editorView) return;
      editorView.dispatch(
        replaceRichMatches(
          editorView.state,
          matches.filter((match): match is RichSearchMatch => 'from' in match),
          replacement,
        ),
      );
    } else {
      const nextDraft = applyReplacements(session.draft, matches, replacement);
      plainEditorRef.current?.replaceAll(nextDraft);
    }
    setMessage(`Replaced ${matches.length} occurrence${matches.length === 1 ? '' : 's'}.`);
  }, [session, matches, richMode, replacement, editorView, plainEditorRef]);

  return {
    open,
    replaceMode,
    query,
    replacement,
    focusNonce,
    caseSensitive,
    wholeWord,
    matches,
    currentIndex,
    message,
    openFind,
    openReplace,
    close,
    setQuery,
    setReplacement: (value) => {
      setReplacementValue(value);
      setMessage(null);
    },
    toggleCaseSensitive: () => {
      setCaseSensitive((value) => !value);
      setActiveIndex(0);
      setMessage(null);
    },
    toggleWholeWord: () => {
      setWholeWord((value) => !value);
      setActiveIndex(0);
      setMessage(null);
    },
    next,
    previous,
    replaceCurrent,
    replaceAll,
    toggleReplaceMode: () => setReplaceMode((value) => !value),
  };
}
