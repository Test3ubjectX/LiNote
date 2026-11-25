import type { DocumentStatistics } from '../../editor/statistics';
import type { EditingMode } from '../workspace/useWorkspace';

interface StatusBarProps {
  readonly hasNote: boolean;
  readonly mode: EditingMode;
  readonly statistics: DocumentStatistics;
  readonly zoom: number;
  readonly dirty: boolean;
}

export function StatusBar({ hasNote, mode, statistics, zoom, dirty }: StatusBarProps) {
  const saveState = !hasNote ? 'No note open' : dirty ? 'Unsaved changes' : 'Temporary note';
  const saveTone = !hasNote ? 'neutral' : dirty ? 'warning' : 'neutral';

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
        <span className="status-item status-save" data-tone={saveTone} aria-live="polite">
          <span className="status-dot" aria-hidden="true" />
          {saveState}
        </span>
      </div>
    </footer>
  );
}
