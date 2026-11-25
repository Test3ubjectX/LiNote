import { FileText } from 'lucide-react';
import type { PlaceholderTab } from '../workspace/usePlaceholderTabs';

interface EditorWorkspaceProps {
  readonly tab: PlaceholderTab | null;
  readonly onNewTab: () => void;
}

/**
 * Phase 1 editor placeholder. It deliberately contains no editable surface: the
 * real ProseMirror/Tiptap editor is introduced in Phase 2.
 */
export function EditorWorkspace({ tab, onNewTab }: EditorWorkspaceProps) {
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
        {tab ? (
          <div className="editor-surface">
            <div className="editor-placeholder">
              <FileText size={18} aria-hidden="true" />
              <p className="editor-placeholder-title">Start writing</p>
              <p className="editor-placeholder-hint">
                The rich-text editor arrives in Phase 2. This is the application shell and design
                system preview.
              </p>
            </div>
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
