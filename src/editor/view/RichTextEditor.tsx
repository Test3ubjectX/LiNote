import { useEffect, useRef } from 'react';
import type { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

interface RichTextEditorProps {
  readonly state: EditorState;
  readonly label: string;
  readonly onStateChange: (state: EditorState, documentChanged: boolean) => void;
  readonly onViewReady: (view: EditorView | null) => void;
}

/**
 * Thin, reusable ProseMirror React mount. The EditorState is owned by the
 * workspace session; this component only mounts the view, forwards transactions,
 * and synchronises an externally replaced state (tab switch or mode switch).
 */
export function RichTextEditor({ state, label, onStateChange, onViewReady }: RichTextEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onStateChangeRef = useRef(onStateChange);
  const onViewReadyRef = useRef(onViewReady);

  useEffect(() => {
    onStateChangeRef.current = onStateChange;
    onViewReadyRef.current = onViewReady;
  }, [onStateChange, onViewReady]);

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

  return <div className="rich-text-surface" ref={hostRef} />;
}
