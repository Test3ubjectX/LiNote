import type { DocumentStatistics } from '../../editor/statistics';
import type { SaveStatus } from '../workspace/workspaceController';
import type { EditingMode } from '../workspace/useWorkspace';

interface StatusBarProps {
  readonly hasNote: boolean;
  readonly mode: EditingMode;
  readonly statistics: DocumentStatistics;
  readonly zoom: number;
  readonly saveStatus: SaveStatus;
  readonly saveError?: string;
}

const SAVE_LABEL: Record<SaveStatus, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  unsaved: 'Unsaved changes',
  error: 'Save failed',
};

const SAVE_TONE: Record<SaveStatus, 'neutral' | 'warning' | 'success' | 'error'> = {
  saved: 'success',
  saving: 'neutral',
  unsaved: 'warning',
  error: 'error',
};

export function StatusBar({
  hasNote,
  mode,
  statistics,
  zoom,
  saveStatus,
  saveError,
}: StatusBarProps) {
  const state = hasNote ? SAVE_LABEL[saveStatus] : 'No note open';
  const tone = hasNote ? SAVE_TONE[saveStatus] : 'neutral';

  return (
    <footer className="status-bar" data-testid="status-bar" aria-label="Document status">
      <div className="status-group">
        <span className="status-item status-mode" data-mode={mode}>
          {mode === 'plain' ? 'Plain text' : 'Rich text'}
        </span>
        <span className="status-item">
          Ln {statistics.line}, Col {statistics.column}
        </span>
        <span className="status-item">Words {statistics.words}</span>
        <span className="status-item">Characters {statistics.characters}</span>
      </div>
      <div className="status-group status-group-end">
        <span className="status-item">UTF-8</span>
        <span className="status-item">{zoom}%</span>
        <span
          className="status-item status-save"
          data-tone={tone}
          aria-live="polite"
          title={saveError}
        >
          <span className="status-dot" aria-hidden="true" />
          {state}
        </span>
      </div>
    </footer>
  );
}
