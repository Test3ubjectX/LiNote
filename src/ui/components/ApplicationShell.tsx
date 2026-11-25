import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { redo, redoDepth, undo, undoDepth } from 'prosemirror-history';
import type { Command } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { EditorWorkspace } from './EditorWorkspace';
import { useFileDialogs } from './FileDialogs';
import { FormattingToolbar } from './FormattingToolbar';
import { LinkDialog } from '../../editor/view/LinkDialog';
import { MenuBar } from './MenuBar';
import { StatusBar } from './StatusBar';
import { TabBar } from './TabBar';
import { UndoToast } from './UndoToast';
import { currentLinkHref, removeLink, setLink } from '../../editor/commands';
import { projectDocument } from '../../editor/model/document';
import {
  computeDocumentStatistics,
  lineColumnAtPosition,
  lineColumnToOffset,
} from '../../editor/statistics';
import { backend, isTauriRuntime } from '../../lib/backend';
import { createMenuDefinitions } from '../menus/menuDefinitions';
import { useWorkspace } from '../workspace/useWorkspace';
import type { EditingMode } from '../workspace/useWorkspace';
import '../styles/controls.css';
import '../styles/editor.css';
import '../styles/shell.css';

const SHUTDOWN_FLUSH_TIMEOUT_MS = 2_000;

export function ApplicationShell() {
  const fileDialogs = useFileDialogs();
  const workspace = useWorkspace(undefined, { interactions: fileDialogs.interactions });
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const flushAllRef = useRef(workspace.flushAll);

  const activeTab = workspace.activeTab;
  const session = activeTab?.session ?? null;
  const mode: EditingMode = session?.mode ?? 'rich';
  const richMode = mode === 'rich' && session !== null;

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
    // `draft`/`plainCaret` change in plain mode; the doc changes in rich mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorState, draft, plainCaret, session?.mode]);

  const visibleError =
    editorError ?? workspace.lastError ?? workspace.recoveryWarnings[0] ?? workspace.loadingError;

  useEffect(() => {
    flushAllRef.current = workspace.flushAll;
  }, [workspace.flushAll]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    let closing = false;

    void getCurrentWindow()
      .onCloseRequested(async (event) => {
        if (closing) return;
        closing = true;
        event.preventDefault();
        try {
          await Promise.race([
            flushAllRef.current(),
            new Promise<void>((resolve) => setTimeout(resolve, SHUTDOWN_FLUSH_TIMEOUT_MS)),
          ]);
        } finally {
          try {
            await backend.exitApp();
          } catch {
            // The window close is best-effort; committed autosaves remain recoverable.
          }
        }
      })
      .then((cleanup) => {
        unlisten = cleanup;
      })
      .catch(() => undefined);

    function flushBeforeUnload() {
      void flushAllRef.current();
    }
    window.addEventListener('beforeunload', flushBeforeUnload);

    return () => {
      unlisten?.();
      window.removeEventListener('beforeunload', flushBeforeUnload);
    };
  }, []);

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

  useEffect(() => {
    if (mode === 'rich') editorView?.focus();
  }, [editorView, mode, workspace.activeTabId]);

  function moveActiveTab(direction: -1 | 1) {
    const index = workspace.tabs.findIndex((tab) => tab.id === workspace.activeTabId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= workspace.tabs.length) return;
    const ids = workspace.tabs.map((tab) => tab.id);
    const current = ids[index];
    const swap = ids[target];
    if (!current || !swap) return;
    ids[index] = swap;
    ids[target] = current;
    void workspace.reorderTabs(ids);
  }

  function handleShortcut(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();

    if (event.ctrlKey && event.shiftKey && event.key === 'PageUp') {
      event.preventDefault();
      moveActiveTab(-1);
      return;
    }
    if (event.ctrlKey && event.shiftKey && event.key === 'PageDown') {
      event.preventDefault();
      moveActiveTab(1);
      return;
    }
    if (event.ctrlKey && !event.shiftKey && key === 'w' && workspace.activeTabId) {
      event.preventDefault();
      resetTransientUi();
      void workspace.closeTab(workspace.activeTabId);
      return;
    }
    if (event.ctrlKey && !event.shiftKey && key === 'n') {
      event.preventDefault();
      resetTransientUi();
      void workspace.addTab();
      return;
    }
    if (event.ctrlKey && event.shiftKey && key === 's') {
      event.preventDefault();
      resetTransientUi();
      void workspace.saveActiveTab(true);
      return;
    }
    if (event.ctrlKey && !event.shiftKey && key === 's') {
      event.preventDefault();
      resetTransientUi();
      void workspace.saveActiveTab(false);
      return;
    }
    if (event.ctrlKey && !event.shiftKey && key === 'o') {
      event.preventDefault();
      resetTransientUi();
      void workspace.openFile();
      return;
    }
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
    onNewTab: () => {
      resetTransientUi();
      void workspace.addTab();
    },
    onOpen: () => {
      resetTransientUi();
      void workspace.openFile();
    },
    onSave: () => {
      resetTransientUi();
      void workspace.saveActiveTab(false);
    },
    onSaveAs: () => {
      resetTransientUi();
      void workspace.saveActiveTab(true);
    },
    onImport: () => {
      resetTransientUi();
      void workspace.importFile();
    },
    hasActiveNote: workspace.activeTabId !== null,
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
          tabs={workspace.tabs}
          activeTabId={workspace.activeTabId}
          onSelect={(id) => {
            resetTransientUi();
            void workspace.selectTab(id);
          }}
          onClose={(id) => {
            resetTransientUi();
            void workspace.closeTab(id);
          }}
          onCloseOthers={(id) => {
            resetTransientUi();
            void workspace.closeOtherTabs(id);
          }}
          onCloseRight={(id) => {
            resetTransientUi();
            void workspace.closeTabsToRight(id);
          }}
          onRename={(id, title) => {
            void workspace.renameTab(id, title);
          }}
          onReorder={(ids) => {
            void workspace.reorderTabs(ids);
          }}
          onNewTab={() => {
            resetTransientUi();
            void workspace.addTab();
          }}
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
        loading={!workspace.ready}
        onNewTab={() => {
          resetTransientUi();
          void workspace.addTab();
        }}
        onStateChange={workspace.updateEditorState}
        onViewReady={setEditorView}
        onDraftChange={workspace.setDraft}
        onPlainSelectionChange={workspace.setPlainSelection}
        onScrollTopChange={workspace.setScrollTop}
        error={visibleError}
        onDismissError={() => {
          setEditorError(null);
          workspace.dismissWarnings();
          fileDialogs.clearNotice();
        }}
        notice={fileDialogs.notice ?? workspace.notice}
        onDismissNotice={() => {
          workspace.dismissWarnings();
          fileDialogs.clearNotice();
        }}
      />
      <StatusBar
        hasNote={session !== null}
        mode={mode}
        statistics={statistics}
        zoom={session?.zoom ?? 100}
        saveStatus={session?.saveStatus ?? 'saved'}
        saveError={session?.saveError}
      />
      {fileDialogs.element}
      <UndoToast
        pendingCloses={workspace.pendingCloses}
        onUndo={(pendingId) => {
          resetTransientUi();
          void workspace.undoClose(pendingId);
        }}
      />
      <LinkDialog
        open={linkOpen}
        initialHref={session ? currentLinkHref(session.state) : null}
        onApply={(href) => {
          if (execute(setLink(href))) setLinkOpen(false);
        }}
        onRemove={() => {
          if (execute(removeLink())) setLinkOpen(false);
        }}
        onClose={() => {
          setLinkOpen(false);
          editorView?.focus();
        }}
      />
    </div>
  );
}
