import { useEffect, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { redo, redoDepth, undo, undoDepth } from 'prosemirror-history';
import type { Command } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { EditorWorkspace } from './EditorWorkspace';
import { FormattingToolbar } from './FormattingToolbar';
import { LinkDialog } from '../../editor/view/LinkDialog';
import { MenuBar } from './MenuBar';
import { StatusBar } from './StatusBar';
import { TabBar } from './TabBar';
import { currentLinkHref, removeLink, setLink } from '../../editor/commands';
import { projectDocument } from '../../editor/model/document';
import {
  computeDocumentStatistics,
  lineColumnAtPosition,
  lineColumnToOffset,
} from '../../editor/statistics';
import { createMenuDefinitions } from '../menus/menuDefinitions';
import { useWorkspace } from '../workspace/useWorkspace';
import type { EditingMode } from '../workspace/useWorkspace';
import '../styles/controls.css';
import '../styles/editor.css';
import '../styles/shell.css';

export function ApplicationShell() {
  const workspace = useWorkspace();
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  const activeTab = workspace.activeTab;
  const session = activeTab?.session ?? null;
  const mode: EditingMode = session?.mode ?? 'rich';
  const richMode = mode === 'rich' && session !== null;

  const displayTabs = workspace.tabs.map((tab) => ({
    id: tab.id,
    title: tab.title,
    unsaved: tab.session.dirty,
  }));

  const editorState = session?.state;
  const draft = session?.draft;
  const plainCaret = session?.plainCaret;
  const statistics = useMemo(() => {
    if (!session || !editorState) {
      return { line: 1, column: 1, words: 0, characters: 0 };
    }
    if (session.mode === 'plain') {
      return computeDocumentStatistics(session.draft, session.plainCaret);
    }
    const projection = projectDocument(editorState.doc);
    const { line, column } = lineColumnAtPosition(editorState.doc, editorState.selection.head);
    return computeDocumentStatistics(projection, lineColumnToOffset(projection, line, column));
    // `draft`/`plainCaret` change when plain mode is active; the doc changes in rich mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorState, draft, plainCaret, session?.mode]);

  function execute(command: Command): boolean {
    const view = editorView;
    if (!view || !richMode) return false;
    const applied = command(view.state, view.dispatch, view);
    if (applied) view.focus();
    return applied;
  }

  function handleModeChange(target: EditingMode) {
    const result = workspace.switchMode(target);
    setEditorError(result.ok ? null : (result.error ?? 'Could not switch editing mode.'));
  }

  function resetTransientUi() {
    setLinkOpen(false);
    setEditorError(null);
  }

  function handleAddTab() {
    resetTransientUi();
    workspace.addTab();
  }

  function handleCloseTab(id: string) {
    resetTransientUi();
    workspace.closeTab(id);
  }

  function handleSelectTab(id: string) {
    resetTransientUi();
    workspace.selectTab(id);
  }

  function applyLink(href: string) {
    if (execute(setLink(href))) setLinkOpen(false);
  }

  function removeCurrentLink() {
    if (execute(removeLink())) setLinkOpen(false);
  }

  useEffect(() => {
    if (mode === 'rich') editorView?.focus();
  }, [editorView, mode, workspace.activeTabId]);

  function handleShortcut(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();

    if (key === 'k' && richMode && !linkOpen) {
      event.preventDefault();
      setLinkOpen(true);
      return;
    }
    if (event.key === '=' || event.key === '+') {
      event.preventDefault();
      workspace.zoomIn();
      return;
    }
    if (event.key === '-') {
      event.preventDefault();
      workspace.zoomOut();
      return;
    }
    if (event.key === '0') {
      event.preventDefault();
      workspace.resetZoom();
    }
  }

  const menus = createMenuDefinitions({
    onNewTab: handleAddTab,
    onOpenAppearance: () => setAppearanceOpen(true),
    onUndo: () => execute(undo),
    onRedo: () => execute(redo),
    canUndo: richMode && editorState ? undoDepth(editorState) > 0 : false,
    canRedo: richMode && editorState ? redoDepth(editorState) > 0 : false,
    onZoomIn: workspace.zoomIn,
    onZoomOut: workspace.zoomOut,
    onZoomReset: workspace.resetZoom,
    zoom: session?.zoom ?? 100,
  });

  return (
    <div className="app-shell" data-testid="app-shell" onKeyDownCapture={handleShortcut}>
      <header className="app-chrome">
        <TabBar
          tabs={displayTabs}
          activeTabId={workspace.activeTabId}
          onSelect={handleSelectTab}
          onClose={handleCloseTab}
          onNewTab={handleAddTab}
        />
        <MenuBar
          menus={menus}
          appearanceOpen={appearanceOpen}
          onAppearanceOpenChange={setAppearanceOpen}
        />
        <FormattingToolbar
          state={editorState ?? null}
          mode={mode}
          onDispatch={(transaction) => editorView?.dispatch(transaction)}
          onFocusEditor={() => editorView?.focus()}
          onOpenLink={() => {
            if (richMode) setLinkOpen(true);
          }}
          onModeChange={handleModeChange}
        />
      </header>
      <EditorWorkspace
        tab={activeTab}
        session={session}
        onNewTab={handleAddTab}
        onStateChange={workspace.updateEditorState}
        onViewReady={setEditorView}
        onDraftChange={workspace.setDraft}
        onPlainSelectionChange={workspace.setPlainSelection}
        error={editorError}
      />
      <StatusBar
        hasNote={session !== null}
        mode={mode}
        statistics={statistics}
        zoom={session?.zoom ?? 100}
        dirty={session?.dirty ?? false}
      />
      <LinkDialog
        open={linkOpen}
        initialHref={session ? currentLinkHref(session.state) : null}
        onApply={applyLink}
        onRemove={removeCurrentLink}
        onClose={() => {
          setLinkOpen(false);
          editorView?.focus();
        }}
      />
    </div>
  );
}
