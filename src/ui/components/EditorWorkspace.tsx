import { useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { FileText } from 'lucide-react';
import type { EditorView } from 'prosemirror-view';
import type { EditorState } from 'prosemirror-state';
import type { TextMatch } from '../../editor/search';
import type { SearchHighlight } from '../../editor/searchPlugin';
import { PlainTextEditor } from '../../editor/view/PlainTextEditor';
import type { PlainTextEditorHandle } from '../../editor/view/PlainTextEditor';
import { RichLineNumbers } from '../../editor/view/RichLineNumbers';
import { RichTextEditor } from '../../editor/view/RichTextEditor';
import type { EditorSession, WorkspaceTab } from '../workspace/useWorkspace';

/** How long an informational notice stays on screen when the reader ignores it. */
const NOTICE_AUTO_DISMISS_MS = 5000;

export interface EditorWorkspaceProps {
  readonly tab: WorkspaceTab | null;
  readonly session: EditorSession | null;
  readonly loading: boolean;
  readonly onNewTab: () => void;
  readonly onStateChange: (state: EditorState, documentChanged: boolean) => void;
  readonly onViewReady: (view: EditorView | null) => void;
  readonly onDraftChange: (value: string) => void;
  readonly onPlainSelectionChange: (anchor: number, head: number) => void;
  readonly onScrollTopChange: (offset: number) => void;
  readonly error: string | null;
  readonly onDismissError: () => void;
  readonly notice: string | null;
  readonly onDismissNotice: () => void;
  readonly findBar: ReactNode;
  readonly richSearchMatches: readonly SearchHighlight[];
  readonly plainSearchMatches: readonly TextMatch[];
  readonly activeMatchIndex: number;
  readonly spellWords: ReadonlySet<string>;
  readonly plainSpellRanges: readonly TextMatch[];
  readonly plainEditorRef: RefObject<PlainTextEditorHandle | null>;
  readonly lineNumbers: boolean;
  readonly editorView: EditorView | null;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onSpellContextMenu: (details: {
    x: number;
    y: number;
    word: string;
    from: number;
    to: number;
  }) => void;
}

export function EditorWorkspace({
  tab,
  session,
  loading,
  onNewTab,
  onStateChange,
  onViewReady,
  onDraftChange,
  onPlainSelectionChange,
  onScrollTopChange,
  error,
  onDismissError,
  notice,
  onDismissNotice,
  findBar,
  richSearchMatches,
  plainSearchMatches,
  activeMatchIndex,
  spellWords,
  plainSpellRanges,
  plainEditorRef,
  lineNumbers,
  editorView,
  onZoomIn,
  onZoomOut,
  onSpellContextMenu,
}: EditorWorkspaceProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  const dismissNoticeRef = useRef(onDismissNotice);
  const zoomInRef = useRef(onZoomIn);
  const zoomOutRef = useRef(onZoomOut);

  useEffect(() => {
    zoomInRef.current = onZoomIn;
    zoomOutRef.current = onZoomOut;
  }, [onZoomIn, onZoomOut]);

  // Ctrl+wheel zooms the note instead of the webview page. The listener must be
  // non-passive, which React's synthetic wheel handler does not guarantee.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    let accumulated = 0;
    function handleWheel(event: WheelEvent) {
      if (!event.ctrlKey) return;
      event.preventDefault();
      accumulated += event.deltaY;
      if (Math.abs(accumulated) < 40) return;
      if (accumulated < 0) zoomInRef.current();
      else zoomOutRef.current();
      accumulated = 0;
    }
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    dismissNoticeRef.current = onDismissNotice;
  }, [onDismissNotice]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = session?.scrollTop ?? 0;
    // Restore only at tab/mode boundaries; live scrolling is reported upward.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab?.id, session?.mode]);

  // Notices report completed work ("Saved …") or a one-off import caveat. They
  // clear themselves after a few seconds so they never cover the note, while the
  // Dismiss button still lets the reader close one immediately.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => dismissNoticeRef.current(), NOTICE_AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Load failures must be visible even when no tab can be shown; otherwise a
  // damaged database looks exactly like an empty workspace.
  const banner = (
    <>
      {error && (
        <div className="editor-error" role="alert">
          <span>{error}</span>
          <button type="button" className="editor-error-dismiss" onClick={onDismissError}>
            Dismiss
          </button>
        </div>
      )}
      {notice && !error && (
        <div className="editor-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="editor-error-dismiss" onClick={onDismissNotice}>
            Dismiss
          </button>
        </div>
      )}
    </>
  );

  return (
    <main
      id="editor-panel"
      className="editor-workspace"
      role="tabpanel"
      aria-labelledby={tab ? `tab-button-${tab.id}` : undefined}
      tabIndex={-1}
      data-testid="editor-workspace"
    >
      {findBar}
      <div
        className="editor-scroll"
        ref={scrollRef}
        onScroll={(event) => onScrollTopChange(event.currentTarget.scrollTop)}
      >
        {loading ? (
          <div className="editor-no-notes">
            <FileText size={26} aria-hidden="true" />
            <p className="editor-placeholder-title">Loading notes…</p>
          </div>
        ) : tab && session ? (
          <div
            ref={setSurface}
            className="editor-surface"
            data-mode={session.mode}
            data-line-numbers={lineNumbers}
            style={{ ['--editor-zoom' as string]: String(session.zoom / 100) }}
          >
            {banner}
            {session.mode === 'rich' && lineNumbers && (
              <RichLineNumbers
                view={editorView}
                container={surface}
                doc={session.state.doc}
                zoom={session.zoom / 100}
              />
            )}
            <div className="editor-pane" hidden={session.mode !== 'rich'}>
              <RichTextEditor
                state={session.state}
                label="Document editor"
                searchMatches={richSearchMatches}
                activeMatchIndex={activeMatchIndex}
                spellWords={spellWords}
                onStateChange={onStateChange}
                onViewReady={onViewReady}
                onSpellContextMenu={onSpellContextMenu}
              />
            </div>
            {session.mode === 'plain' && (
              <PlainTextEditor
                key={tab.id}
                ref={plainEditorRef}
                value={session.draft}
                initialAnchor={session.plainAnchor}
                initialHead={session.plainCaret}
                label="Plain-text editor"
                searchMatches={plainSearchMatches}
                activeMatchIndex={activeMatchIndex}
                spellRanges={plainSpellRanges}
                lineNumbers={lineNumbers}
                onChange={onDraftChange}
                onSelectionChange={onPlainSelectionChange}
                onSpellContextMenu={onSpellContextMenu}
              />
            )}
          </div>
        ) : (
          <div className="editor-empty-region">
            {banner}
            <div className="editor-no-notes">
              <FileText size={26} aria-hidden="true" />
              <p className="editor-placeholder-title">No notes open</p>
              <p className="editor-placeholder-hint">
                Use + or File → New tab to start a note. Notes are saved automatically.
              </p>
              <button type="button" className="button-secondary" onClick={onNewTab}>
                New tab
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
