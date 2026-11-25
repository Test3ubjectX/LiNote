import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { Plus } from 'lucide-react';
import { IconButton } from './IconButton';
import { TabItem } from './TabItem';
import type { PlaceholderTab } from '../workspace/usePlaceholderTabs';

interface TabBarProps {
  readonly tabs: readonly PlaceholderTab[];
  readonly activeTabId: string | null;
  readonly onSelect: (id: string) => void;
  readonly onClose: (id: string) => void;
  readonly onNewTab: () => void;
}

export function TabBar({ tabs, activeTabId, onSelect, onClose, onNewTab }: TabBarProps) {
  const stripRef = useRef<HTMLDivElement>(null);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key) || tabs.length === 0) return;

    const buttons = Array.from(
      stripRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
    );
    const currentIndex = buttons.findIndex((button) => button === document.activeElement);
    if (currentIndex < 0) return;

    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;

    const nextTab = tabs[nextIndex];
    if (!nextTab) return;
    event.preventDefault();
    onSelect(nextTab.id);
    buttons[nextIndex]?.focus();
    buttons[nextIndex]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  return (
    <div className="tab-bar" data-testid="tab-bar">
      <div
        className="tab-strip"
        role="tablist"
        aria-label="Open notes"
        ref={stripRef}
        onKeyDown={handleKeyDown}
      >
        {tabs.map((tab) => (
          <TabItem
            key={tab.id}
            tab={tab}
            active={tab.id === activeTabId}
            onSelect={onSelect}
            onClose={onClose}
          />
        ))}
      </div>
      <IconButton label="New tab" tooltip="New tab" className="new-tab" onClick={onNewTab}>
        <Plus size={16} aria-hidden="true" />
      </IconButton>
    </div>
  );
}
