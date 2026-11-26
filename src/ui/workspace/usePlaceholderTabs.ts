import { useRef, useState } from 'react';

export interface PlaceholderTab {
  readonly id: string;
  readonly title: string;
  readonly unsaved: boolean;
}

/**
 * Representative data for the placeholder interface. Tabs live only in this hook's
 * state: nothing is persisted and no document is created in the placeholder shell.
 */
export const INITIAL_PLACEHOLDER_TABS: readonly PlaceholderTab[] = [
  { id: 'welcome', title: 'Welcome to LiNote', unsaved: false },
  { id: 'meeting-notes', title: 'Meeting notes', unsaved: true },
  { id: 'ideas', title: 'Ideas for later', unsaved: false },
];

interface PlaceholderTabsState {
  readonly tabs: readonly PlaceholderTab[];
  readonly activeTabId: string | null;
  readonly activeTab: PlaceholderTab | null;
  readonly addTab: () => void;
  readonly closeTab: (id: string) => void;
  readonly selectTab: (id: string) => void;
}

export function usePlaceholderTabs(): PlaceholderTabsState {
  const [tabs, setTabs] = useState<PlaceholderTab[]>(() =>
    INITIAL_PLACEHOLDER_TABS.map((tab) => ({ ...tab })),
  );
  const [activeTabId, setActiveTabId] = useState<string | null>(
    INITIAL_PLACEHOLDER_TABS[1]?.id ?? null,
  );
  const untitledCount = useRef(0);

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null;

  function addTab() {
    untitledCount.current += 1;
    const count = untitledCount.current;
    const tab: PlaceholderTab = {
      id: `untitled-${count}`,
      title: count === 1 ? 'Untitled note' : `Untitled note ${count}`,
      unsaved: true,
    };
    setTabs((current) => [...current, tab]);
    setActiveTabId(tab.id);
  }

  function closeTab(id: string) {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;

    const next = tabs.filter((tab) => tab.id !== id);
    setTabs(next);
    if (activeTabId === id) {
      const fallback = next[Math.min(index, next.length - 1)];
      setActiveTabId(fallback?.id ?? null);
    }
  }

  function selectTab(id: string) {
    if (tabs.some((tab) => tab.id === id)) setActiveTabId(id);
  }

  return { tabs, activeTabId, activeTab, addTab, closeTab, selectTab };
}
