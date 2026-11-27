import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { redo, redoDepth, undo, undoDepth } from 'prosemirror-history';
import type { Command } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { AboutDialog } from './AboutDialog';
import { BackupRestoreDialog } from './BackupRestoreDialog';
import { EditorWorkspace } from './EditorWorkspace';
import { useFileDialogs } from './FileDialogs';
import { FindBar } from './FindBar';
import { FormattingToolbar } from './FormattingToolbar';
import { LinkDialog } from '../../editor/view/LinkDialog';
import { MenuBar } from './MenuBar';
import { PrintDocument, printHtmlForSession } from './PrintDocument';
import { SpellContextMenu } from './SpellContextMenu';
import { StatusBar } from './StatusBar';
import { TabBar } from './TabBar';
import { UndoToast } from './UndoToast';
import { UpdateDialog } from './UpdateDialog';
import { currentLinkHref, removeLink, setLink } from '../../editor/commands';
import { suggestedPdfFileName } from '../../editor/formats';
import { displayFileName } from '../../editor/formats';
import { projectDocument } from '../../editor/model/document';
import { collectSpellText, spellRangesForWords } from '../../editor/search';
import type { RichSearchMatch, TextMatch } from '../../editor/search';
import {
  computeDocumentStatistics,
  lineColumnAtPosition,
  lineColumnToOffset,
} from '../../editor/statistics';
import type { PlainTextEditorHandle } from '../../editor/view/PlainTextEditor';
import { getBackupService } from '../../lib/backup';
import type { BackupSummary } from '../../lib/backup';
import { backend, describeError, isTauriRuntime } from '../../lib/backend';
import { getPrintService } from '../../lib/printing';
import { createMenuDefinitions } from '../menus/menuDefinitions';
import { useFindReplace } from '../find/useFindReplace';
import { useDefaultApp } from '../settings/useDefaultApp';
import { useWritingPreferences } from '../settings/useWritingPreferences';
import { useSpellPreferences } from '../spell/useSpellPreferences';
import { useSpellcheck } from '../spell/useSpellcheck';
import { useUpdateCheck } from '../updates/useUpdateCheck';
import { useWorkspace } from '../workspace/useWorkspace';
import type { EditingMode } from '../workspace/useWorkspace';
import '../styles/controls.css';
import '../styles/editor.css';
import '../styles/shell.css';

const SHUTDOWN_FLUSH_TIMEOUT_MS = 2_000;

interface SpellMenuState {
  readonly x: number;
  readonly y: number;
  readonly word: string;
  readonly from: number;
  readonly to: number;
  readonly suggestions: readonly string[];
}

type PrintJob = { readonly kind: 'print' } | { readonly kind: 'pdf'; readonly path: string };

function messageFromError(error: unknown, fallback: string): string {
  return describeError(error, fallback);
}

export function ApplicationShell() {
  const fileDialogs = useFileDialogs();
  const workspace = useWorkspace(undefined, { interactions: fileDialogs.interactions });
  const spellPrefs = useSpellPreferences();
  const writingPrefs = useWritingPreferences();
  const defaultApp = useDefaultApp();
  const updates = useUpdateCheck();
  const backupService = useMemo(() => getBackupService(), []);
  const printService = useMemo(() => getPrintService(), []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [taskNotice, setTaskNotice] = useState<string | null>(null);
  const [spellMenu, setSpellMenu] = useState<SpellMenuState | null>(null);
  const [restoreCandidate, setRestoreCandidate] = useState<{
    readonly summary: BackupSummary;
    readonly path: string;
  } | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
  const plainEditorRef = useRef<PlainTextEditorHandle | null>(null);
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

  const find = useFindReplace({
    session,
    editorView,
    plainEditorRef,
    tabId: workspace.activeTabId,
  });

  const spellDocument = mode === 'rich' ? (editorState?.doc ?? null) : null;
  const spellDraft = mode === 'plain' ? (draft ?? '') : '';
  const spellText = useMemo(
    () => (!spellPrefs.enabled ? '' : spellDocument ? collectSpellText(spellDocument) : spellDraft),
    [spellPrefs.enabled, spellDocument, spellDraft],
  );

  const spell = useSpellcheck({
    text: spellText,
    enabled: spellPrefs.enabled,
    language: spellPrefs.language,
    personalWords: spellPrefs.personalWords,
  });

  const richSearchMatches = useMemo(
    () =>
      mode === 'rich'
        ? (find.matches as readonly RichSearchMatch[]).map(({ from, to }) => ({ from, to }))
        : [],
    [find.matches, mode],
  );
  const plainSearchMatches = useMemo(
    () => (mode === 'plain' ? (find.matches as readonly TextMatch[]) : []),
    [find.matches, mode],
  );
  const plainDraft = mode === 'plain' ? (draft ?? '') : '';
  const plainSpellRanges = useMemo(
    () => (mode === 'plain' ? spellRangesForWords(plainDraft, spell.misspelled) : []),
    [mode, plainDraft, spell.misspelled],
  );

  const visibleError =
    editorError ?? workspace.lastError ?? workspace.recoveryWarnings[0] ?? workspace.loadingError;
  const visibleNotice = fileDialogs.notice ?? taskNotice ?? workspace.notice;
  const effectiveSpellLanguage = spell.language ?? spellPrefs.language;

  // A native select keeps DOM focus after its popup closes, and WebKitGTK can
  // leave the focus ring painted until focus moves. Clicking elsewhere should
  // release it immediately, including when the user dismisses the popup without
  // choosing a value.
  useEffect(() => {
    function releaseSelectFocus(event: PointerEvent) {
      const active = document.activeElement;
      if (active instanceof HTMLSelectElement && event.target !== active) active.blur();
    }
    document.addEventListener('pointerdown', releaseSelectFocus);
    return () => document.removeEventListener('pointerdown', releaseSelectFocus);
  }, []);

  useEffect(() => {
    flushAllRef.current = workspace.flushAll;
  }, [workspace.flushAll]);

  // Files named on the command line (first launch) and by a second launch are
  // queued in Rust. Draining the queue once the workspace is ready, and again on
  // each `open-paths` event, avoids losing a path that arrives before the webview
  // is listening.
  const openPendingRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    openPendingRef.current = () => {
      if (!isTauriRuntime() || !workspace.ready) return;
      void backend
        .takePendingOpens()
        .then((paths) => (paths.length > 0 ? workspace.openPaths(paths) : undefined))
        .catch(() => undefined);
    };
  }, [workspace]);

  useEffect(() => {
    openPendingRef.current();
  }, [workspace.ready]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    void listen('open-paths', () => openPendingRef.current())
      .then((cleanup) => {
        unlisten = cleanup;
      })
      .catch(() => undefined);
    return () => unlisten?.();
  }, []);

  // Only future tabs change mode; the note in front of the writer never does.
  useEffect(() => {
    if (writingPrefs.loaded) workspace.setDefaultEditingMode(writingPrefs.defaultMode);
  }, [writingPrefs.loaded, writingPrefs.defaultMode, workspace]);

  useEffect(() => {
    if (!printJob) return;
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      void (async () => {
        try {
          if (printJob.kind === 'print') {
            await printService.printDocument();
          } else {
            await printService.exportPdf(printJob.path);
            if (!cancelled) {
              setTaskNotice(`PDF exported: “${displayFileName(printJob.path)}”.`);
            }
          }
        } catch (error) {
          if (!cancelled) setEditorError(messageFromError(error, 'The print operation failed.'));
        } finally {
          if (!cancelled) setPrintJob(null);
        }
      })();
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, [printJob, printService]);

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
    setSpellMenu(null);
    const result = workspace.switchMode(target);
    setEditorError(result.ok ? null : (result.error ?? 'Could not switch editing mode.'));
  }

  function resetTransientUi() {
    setLinkOpen(false);
    setEditorError(null);
    setSpellMenu(null);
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

  function cycleTab(direction: -1 | 1) {
    const { tabs, activeTabId } = workspace;
    if (tabs.length < 2) return;
    const index = tabs.findIndex((tab) => tab.id === activeTabId);
    if (index < 0) return;
    const target = tabs[(index + direction + tabs.length) % tabs.length];
    if (!target) return;
    resetTransientUi();
    void workspace.selectTab(target.id);
  }

  function handleFindNext() {
    if (find.open && find.query) find.next();
    else find.openFind();
  }

  function handleFindPrevious() {
    if (find.open && find.query) find.previous();
    else find.openFind();
  }

  async function handleSpellContextMenu(details: {
    x: number;
    y: number;
    word: string;
    from: number;
    to: number;
  }) {
    if (!spell.available) return;
    if (!spell.misspelled.has(details.word.toLocaleLowerCase())) return;
    const suggestions = await spell.suggest(details.word);
    setSpellMenu({ ...details, suggestions });
  }

  function applySpellSuggestion(suggestion: string) {
    const menu = spellMenu;
    if (!menu || !session) return;
    if (session.mode === 'rich' && editorView) {
      const marks = editorView.state.doc.resolve(menu.from).marks();
      editorView.dispatch(
        editorView.state.tr
          .replaceWith(menu.from, menu.to, editorView.state.schema.text(suggestion, marks))
          .scrollIntoView(),
      );
      editorView.focus();
    } else {
      plainEditorRef.current?.replaceRange(menu.from, menu.to, suggestion);
      plainEditorRef.current?.focus();
    }
    setSpellMenu(null);
  }

  async function handleBackup() {
    if (busyMessage) return;
    resetTransientUi();
    setTaskNotice(null);
    if (!(await workspace.flushAll())) {
      setEditorError('The current notes could not be saved, so the backup was not created.');
      return;
    }
    try {
      const date = new Date().toISOString().slice(0, 10);
      const path = await backupService.pickSave(`LiNote backup ${date}`);
      if (!path) return;
      setBusyMessage('Creating backup…');
      const summary = await backupService.create(path);
      setTaskNotice(
        `Backup created: “${displayFileName(path)}” (${Math.max(
          1,
          Math.round(summary.manifest.databaseBytes / 1024),
        )} KiB database).`,
      );
      setEditorError(null);
    } catch (error) {
      setEditorError(messageFromError(error, 'The backup could not be created.'));
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleRestorePick() {
    if (busyMessage) return;
    resetTransientUi();
    setTaskNotice(null);
    try {
      const path = await backupService.pickRestore();
      if (!path) return;
      setBusyMessage('Validating backup…');
      const summary = await backupService.validate(path);
      setRestoreCandidate({ summary, path });
      setEditorError(null);
    } catch (error) {
      setEditorError(messageFromError(error, 'The backup could not be validated.'));
    } finally {
      setBusyMessage(null);
    }
  }

  async function confirmRestore() {
    const candidate = restoreCandidate;
    if (!candidate) return;
    setRestoreCandidate(null);
    resetTransientUi();
    if (!(await workspace.flushAll())) {
      setEditorError('The current notes could not be saved, so the restore was not started.');
      return;
    }
    workspace.suspendPersistence();
    setBusyMessage('Restoring workspace…');
    try {
      await backupService.restore(candidate.path);
      window.location.reload();
    } catch (error) {
      if (!/rollback/i.test(messageFromError(error, ''))) {
        workspace.resumePersistence();
      }
      setEditorError(messageFromError(error, 'The workspace could not be restored.'));
    } finally {
      setBusyMessage(null);
    }
  }

  async function handlePrint() {
    if (!session || printJob) return;
    resetTransientUi();
    if (!(await workspace.flushAll())) {
      setEditorError('The current note could not be saved, so printing was not started.');
      return;
    }
    setPrintJob({ kind: 'print' });
  }

  async function handleExportPdf() {
    if (!session || printJob) return;
    resetTransientUi();
    if (!(await workspace.flushAll())) {
      setEditorError('The current note could not be saved, so PDF export was not started.');
      return;
    }
    try {
      const path = await printService.pickPdf(
        suggestedPdfFileName(activeTab?.title ?? 'LiNote document'),
      );
      if (!path) return;
      if (!(await workspace.flushAll())) {
        setEditorError('The current note could not be saved, so PDF export was not started.');
        return;
      }
      setPrintJob({ kind: 'pdf', path });
    } catch (error) {
      setEditorError(messageFromError(error, 'The PDF export could not be started.'));
    }
  }

  function handleShortcut(event: KeyboardEvent<HTMLDivElement>) {
    const key = event.key.toLowerCase();
    if (event.key === 'Escape' && find.open) {
      event.preventDefault();
      find.close();
      return;
    }
    if (event.key === 'F3' && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      resetTransientUi();
      if (event.shiftKey) handleFindPrevious();
      else handleFindNext();
      return;
    }
    if (!(event.ctrlKey || event.metaKey)) return;

    if (event.ctrlKey && event.key === ',') {
      event.preventDefault();
      resetTransientUi();
      setSettingsOpen(true);
      return;
    }
    if (event.ctrlKey && event.key === 'Tab') {
      event.preventDefault();
      cycleTab(event.shiftKey ? -1 : 1);
      return;
    }
    if (event.ctrlKey && event.key === 'PageDown') {
      event.preventDefault();
      cycleTab(1);
      return;
    }
    if (event.ctrlKey && event.key === 'PageUp') {
      event.preventDefault();
      cycleTab(-1);
      return;
    }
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
    if (event.ctrlKey && !event.shiftKey && key === 'f') {
      event.preventDefault();
      resetTransientUi();
      if (workspace.activeTabId) find.openFind();
      return;
    }
    if (event.ctrlKey && !event.shiftKey && key === 'h') {
      event.preventDefault();
      resetTransientUi();
      if (workspace.activeTabId) find.openReplace();
      return;
    }
    if (event.ctrlKey && !event.shiftKey && key === 'p') {
      event.preventDefault();
      void handlePrint();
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
    onFind: () => {
      resetTransientUi();
      find.openFind();
    },
    onReplace: () => {
      resetTransientUi();
      find.openReplace();
    },
    onFindNext: () => {
      resetTransientUi();
      handleFindNext();
    },
    onFindPrevious: () => {
      resetTransientUi();
      handleFindPrevious();
    },
    onPrint: () => {
      void handlePrint();
    },
    onExportPdf: () => {
      void handleExportPdf();
    },
    onBackup: () => {
      void handleBackup();
    },
    onRestore: () => {
      void handleRestorePick();
    },
    onUndo: () => execute(undo),
    onRedo: () => execute(redo),
    canUndo: richMode && editorState ? undoDepth(editorState) > 0 : false,
    canRedo: richMode && editorState ? redoDepth(editorState) > 0 : false,
    onZoomIn: workspace.zoomIn,
    onZoomOut: workspace.zoomOut,
    onZoomReset: workspace.resetZoom,
    zoom: session?.zoom ?? 100,
    onOpenAbout: () => setAboutOpen(true),
    onCheckForUpdates: updates.openDialog,
  });

  const findBar = (
    <FindBar
      open={find.open}
      replaceMode={find.replaceMode}
      query={find.query}
      replacement={find.replacement}
      focusNonce={find.focusNonce}
      caseSensitive={find.caseSensitive}
      wholeWord={find.wholeWord}
      currentIndex={find.currentIndex}
      total={find.matches.length}
      message={find.message}
      onQueryChange={find.setQuery}
      onReplacementChange={find.setReplacement}
      onToggleCaseSensitive={find.toggleCaseSensitive}
      onToggleWholeWord={find.toggleWholeWord}
      onNext={find.next}
      onPrevious={find.previous}
      onToggleReplaceMode={find.toggleReplaceMode}
      onReplaceCurrent={find.replaceCurrent}
      onReplaceAll={find.replaceAll}
      onClose={find.close}
    />
  );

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
          settingsOpen={settingsOpen}
          onSettingsOpenChange={setSettingsOpen}
          settings={{
            defaultMode: writingPrefs.defaultMode,
            onDefaultModeChange: writingPrefs.setDefaultMode,
            lineNumbers: writingPrefs.lineNumbers,
            onLineNumbersChange: writingPrefs.setLineNumbers,
            cursorPosition: writingPrefs.cursorPosition,
            onCursorPositionChange: writingPrefs.setCursorPosition,
            wordCount: writingPrefs.wordCount,
            onWordCountChange: writingPrefs.setWordCount,
            defaultApp,
            spellEnabled: spellPrefs.enabled,
            spellAvailable: spell.available,
            spellLanguage: effectiveSpellLanguage,
            spellLanguages: spell.languages,
            spellGuidance: spell.guidance,
            onToggleSpell: spellPrefs.setEnabled,
            onSpellLanguageChange: spellPrefs.setLanguage,
            updatesEnabled: updates.enabled,
            onUpdatesEnabledChange: updates.setEnabled,
          }}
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
          setTaskNotice(null);
          workspace.dismissWarnings();
          fileDialogs.clearNotice();
        }}
        notice={visibleNotice}
        onDismissNotice={() => {
          setTaskNotice(null);
          workspace.dismissWarnings();
          fileDialogs.clearNotice();
        }}
        findBar={findBar}
        richSearchMatches={richSearchMatches}
        plainSearchMatches={plainSearchMatches}
        activeMatchIndex={find.currentIndex}
        spellWords={spell.misspelled}
        plainSpellRanges={plainSpellRanges}
        plainEditorRef={plainEditorRef}
        lineNumbers={writingPrefs.lineNumbers}
        editorView={editorView}
        onZoomIn={workspace.zoomIn}
        onZoomOut={workspace.zoomOut}
        onSpellContextMenu={(details) => {
          void handleSpellContextMenu(details);
        }}
      />
      <StatusBar
        hasNote={session !== null}
        mode={mode}
        statistics={statistics}
        zoom={session?.zoom ?? 100}
        saveStatus={session?.saveStatus ?? 'saved'}
        saveError={session?.saveError}
        cursorPosition={writingPrefs.cursorPosition}
        wordCount={writingPrefs.wordCount}
      />
      {fileDialogs.element}
      {spellMenu && (
        <SpellContextMenu
          x={spellMenu.x}
          y={spellMenu.y}
          word={spellMenu.word}
          suggestions={spellMenu.suggestions}
          onReplace={applySpellSuggestion}
          onIgnore={() => {
            spell.ignoreWord(spellMenu.word);
            setSpellMenu(null);
          }}
          onAddToDictionary={() => {
            spellPrefs.addWord(spellMenu.word);
            setSpellMenu(null);
          }}
          onClose={() => setSpellMenu(null)}
        />
      )}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
      {updates.open && (
        <UpdateDialog
          status={updates.status}
          checking={updates.checking}
          error={updates.error}
          onCheckNow={updates.checkNow}
          onOpenRelease={updates.openRelease}
          onClose={updates.close}
        />
      )}
      {restoreCandidate && (
        <BackupRestoreDialog
          summary={restoreCandidate.summary}
          onConfirm={() => {
            void confirmRestore();
          }}
          onCancel={() => setRestoreCandidate(null)}
        />
      )}
      {busyMessage && (
        <div
          className="dialog-backdrop"
          role="alertdialog"
          aria-label="LiNote operation in progress"
        >
          <div className="file-dialog busy-dialog" role="status">
            {busyMessage}
          </div>
        </div>
      )}
      {printJob && <PrintDocument html={session ? printHtmlForSession(session) : ''} />}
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
