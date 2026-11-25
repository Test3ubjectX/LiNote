import { X } from 'lucide-react';
import { IconButton } from './IconButton';
import type { PlaceholderTab } from '../workspace/usePlaceholderTabs';

interface TabItemProps {
  readonly tab: PlaceholderTab;
  readonly active: boolean;
  readonly onSelect: (id: string) => void;
  readonly onClose: (id: string) => void;
}

export function TabItem({ tab, active, onSelect, onClose }: TabItemProps) {
  return (
    <div className="tab" data-active={active} data-testid={`tab-${tab.id}`}>
      <button
        type="button"
        role="tab"
        id={`tab-button-${tab.id}`}
        className="tab-select"
        aria-selected={active}
        aria-controls="editor-panel"
        aria-label={tab.unsaved ? `${tab.title}, unsaved changes` : tab.title}
        tabIndex={active ? 0 : -1}
        onClick={() => onSelect(tab.id)}
      >
        {tab.unsaved && <span className="tab-unsaved-dot" aria-hidden="true" />}
        <span className="tab-title">{tab.title}</span>
      </button>
      <IconButton
        label={`Close ${tab.title}`}
        tooltip={`Close ${tab.title}`}
        className="tab-close"
        onClick={() => onClose(tab.id)}
      >
        <X size={13} aria-hidden="true" />
      </IconButton>
    </div>
  );
}
