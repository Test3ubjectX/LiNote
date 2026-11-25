import { FileText } from 'lucide-react';
import type { EditorView } from 'prosemirror-view';
import type { EditorState } from 'prosemirror-state';
import { PlainTextEditor } from '../../editor/view/PlainTextEditor';
import { RichTextEditor } from '../../editor/view/RichTextEditor';
import type { EditorSession, WorkspaceTab } from '../workspace/useWorkspace';

interface EditorWorkspaceProps {
  readonly tab: WorkspaceTab | null;
  readonly session: EditorSession | null;
  readonly onNewTab: () => void;
  readonly onStateChange: (state: EditorState, documentChanged: boolean) => void;
  readonly onViewReady: (view: EditorView | null) => void;
  readonly onDraftChange: (value: string) => void;
  readonly onPlainSelectionChange: (anchor: number, head: number) => void;
  readonly error: string | null;
}

export function EditorWorkspace({
  tab,
  session,
  onNewTab,
  onStateChange,
  onViewReady,
  onDraftChange,
  onPlainSelectionChange,
  error,
}: EditorWorkspaceProps) {
  return (
    <main
      id="editor-panel"
      className="editor-workspace"
      role="tabpanel"
      aria-labelledby={tab ? `tab-button-${tab.id}` : undefined}
      tabIndex={-1}
      data-testid="editor-workspace"
    >
      <div className="editor-scroll">
        {tab && session ? (
          <div
            className="editor-surface"
            data-mode={session.mode}
            style={{ ['--editor-zoom' as string]: String(session.zoom / 100) }}
          >
            {error && (
              <p className="editor-error" role="alert">
                {error}
              </p>
            )}
            <div className="editor-pane" hidden={session.mode !== 'rich'}>
              <RichTextEditor
                state={session.state}
                label="Document editor"
                onStateChange={onStateChange}
                onViewReady={onViewReady}
              />
            </div>
            {session.mode === 'plain' && (
              <PlainTextEditor
                key={tab.id}
                value={session.draft}
                initialAnchor={session.plainAnchor}
                initialHead={session.plainCaret}
                label="Plain-text editor"
                onChange={onDraftChange}
                onSelectionChange={onPlainSelectionChange}
              />
            )}
          </div>
        ) : (
          <div className="editor-no-notes">
            <FileText size={26} aria-hidden="true" />
            <p className="editor-placeholder-title">No notes open</p>
            <button type="button" className="button-secondary" onClick={onNewTab}>
              New tab
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
