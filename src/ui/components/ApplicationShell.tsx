import { useState } from 'react';
import { EditorWorkspace } from './EditorWorkspace';
import { FormattingToolbar } from './FormattingToolbar';
import { MenuBar } from './MenuBar';
import { StatusBar } from './StatusBar';
import { TabBar } from './TabBar';
import { createMenuDefinitions } from '../menus/menuDefinitions';
import { usePlaceholderTabs } from '../workspace/usePlaceholderTabs';
import '../styles/controls.css';
import '../styles/shell.css';

export function ApplicationShell() {
  const { tabs, activeTabId, activeTab, addTab, closeTab, selectTab } = usePlaceholderTabs();
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  const menus = createMenuDefinitions({
    onNewTab: addTab,
    onOpenAppearance: () => setAppearanceOpen(true),
  });

  return (
    <div className="app-shell" data-testid="app-shell">
      <header className="app-chrome">
        <TabBar
          tabs={tabs}
          activeTabId={activeTabId}
          onSelect={selectTab}
          onClose={closeTab}
          onNewTab={addTab}
        />
        <MenuBar
          menus={menus}
          appearanceOpen={appearanceOpen}
          onAppearanceOpenChange={setAppearanceOpen}
        />
        <FormattingToolbar />
      </header>
      <EditorWorkspace tab={activeTab} onNewTab={addTab} />
      <StatusBar tab={activeTab} />
    </div>
  );
}
