import type { PlaceholderTab } from '../workspace/usePlaceholderTabs';

interface StatusBarProps {
  readonly tab: PlaceholderTab | null;
}

export function StatusBar({ tab }: StatusBarProps) {
  const saveState = !tab ? 'No note open' : tab.unsaved ? 'Unsaved changes' : 'Saved locally';
  const saveTone = !tab ? 'neutral' : tab.unsaved ? 'warning' : 'success';

  return (
    <footer className="status-bar" data-testid="status-bar" aria-label="Document status">
      <div className="status-group">
        <span className="status-item">Ln 1, Col 1</span>
        <span className="status-item">Words 0</span>
        <span className="status-item">Characters 0</span>
      </div>
      <div className="status-group status-group-end">
        <span className="status-item">UTF-8</span>
        <span className="status-item">100%</span>
        <span className="status-item status-save" data-tone={saveTone}>
          <span className="status-dot" aria-hidden="true" />
          {saveState}
        </span>
      </div>
    </footer>
  );
}
