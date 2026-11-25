import { useEffect, useRef } from 'react';
import type { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { searchPluginKey } from '../searchPlugin';
import type { SearchHighlight } from '../searchPlugin';
import { spellPluginKey, spellWordAt } from '../spellPlugin';

interface RichTextEditorProps {
  readonly state: EditorState;
  readonly label: string;
  readonly searchMatches: readonly SearchHighlight[];
  readonly activeMatchIndex: number;
  readonly spellWords: ReadonlySet<string>;
  readonly onStateChange: (state: EditorState, documentChanged: boolean) => void;
  readonly onViewReady: (view: EditorView | null) => void;
  readonly onSpellContextMenu: (details: {
    x: number;
    y: number;
    word: string;
    from: number;
    to: number;
  }) => void;
}

/**
 * Thin, reusable ProseMirror React mount. The EditorState is owned by the
 * workspace session; this component only mounts the view, forwards transactions,
 * and synchronises an externally replaced state (tab switch or mode switch).
 */
export function RichTextEditor({
  state,
  label,
  searchMatches,
  activeMatchIndex,
  spellWords,
  onStateChange,
  onViewReady,
  onSpellContextMenu,
}: RichTextEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onStateChangeRef = useRef(onStateChange);
  const onViewReadyRef = useRef(onViewReady);
  const onSpellContextMenuRef = useRef(onSpellContextMenu);
  const spellWordsRef = useRef(spellWords);

  useEffect(() => {
    onStateChangeRef.current = onStateChange;
    onViewReadyRef.current = onViewReady;
    onSpellContextMenuRef.current = onSpellContextMenu;
    spellWordsRef.current = spellWords;
  }, [onStateChange, onViewReady, onSpellContextMenu, spellWords]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const view = new EditorView(host, {
      state,
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        'data-placeholder': 'Start typing…',
        spellcheck: 'false',
      },
      dispatchTransaction(transaction) {
        const next = view.state.apply(transaction);
        view.updateState(next);
        onStateChangeRef.current(next, transaction.docChanged);
      },
      handleDOMEvents: {
        click(_view, event) {
          const target = event.target;
          if (target instanceof HTMLElement && target.closest('a')) {
            // Links are edited through the link dialog; never navigate the webview.
            event.preventDefault();
            return true;
          }
          return false;
        },
        contextmenu(_view, event) {
          const position = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (!position) return false;
          const info = spellWordAt(view.state, position.pos);
          if (!info || !spellWordsRef.current.has(info.word.toLocaleLowerCase())) return false;
          event.preventDefault();
          onSpellContextMenuRef.current({
            x: event.clientX,
            y: event.clientY,
            word: info.word,
            from: info.from,
            to: info.to,
          });
          return true;
        },
      },
    });

    viewRef.current = view;
    onViewReadyRef.current(view);

    return () => {
      onViewReadyRef.current(null);
      viewRef.current = null;
      view.destroy();
    };
    // The view is created once; subsequent states are applied by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [label]);

  useEffect(() => {
    const view = viewRef.current;
    if (view && view.state !== state) view.updateState(state);
  }, [state]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch(
      view.state.tr.setMeta(searchPluginKey, {
        matches: searchMatches,
        activeIndex: activeMatchIndex,
      }),
    );
  }, [searchMatches, activeMatchIndex]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch(view.state.tr.setMeta(spellPluginKey, spellWords));
  }, [spellWords]);

  return <div className="rich-text-surface" ref={hostRef} />;
}
