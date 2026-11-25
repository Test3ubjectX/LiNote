import { useRef, useState } from 'react';
import type { Node as PMNode } from 'prosemirror-model';
import { TextSelection } from 'prosemirror-state';
import type { EditorState } from 'prosemirror-state';
import {
  applyPlainTextEdit,
  createEmptyDocument,
  projectDocument,
} from '../../editor/model/document';
import { createDocumentEditorState } from '../../editor/editorState';
import {
  lineColumnAtPosition,
  lineColumnToOffset,
  offsetToLineColumn,
  positionAtLineColumn,
} from '../../editor/statistics';

export type EditingMode = 'rich' | 'plain';

export interface EditorSession {
  readonly state: EditorState;
  readonly baseline: PMNode;
  readonly mode: EditingMode;
  readonly draft: string;
  readonly projection: string;
  readonly dirty: boolean;
  readonly zoom: number;
  readonly plainAnchor: number;
  readonly plainCaret: number;
}

export interface WorkspaceTab {
  readonly id: string;
  readonly title: string;
  readonly session: EditorSession;
}

export const ZOOM_MIN = 50;
export const ZOOM_MAX = 200;
export const ZOOM_STEP = 10;

const INITIAL_TABS: ReadonlyArray<{ id: string; title: string }> = [
  { id: 'welcome', title: 'Welcome to LiNote' },
  { id: 'meeting-notes', title: 'Meeting notes' },
  { id: 'ideas', title: 'Ideas for later' },
];

function createSession(): EditorSession {
  const document = createEmptyDocument();
  return {
    state: createDocumentEditorState(document),
    baseline: document,
    mode: 'rich',
    draft: '',
    projection: '',
    dirty: false,
    zoom: 100,
    plainAnchor: 0,
    plainCaret: 0,
  };
}

function clampZoom(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value / ZOOM_STEP) * ZOOM_STEP));
}

export interface ModeSwitchResult {
  readonly ok: boolean;
  readonly error?: string;
}

export interface WorkspaceState {
  readonly tabs: readonly WorkspaceTab[];
  readonly activeTabId: string | null;
  readonly activeTab: WorkspaceTab | null;
  readonly addTab: () => void;
  readonly closeTab: (id: string) => void;
  readonly selectTab: (id: string) => void;
  readonly updateEditorState: (state: EditorState, documentChanged: boolean) => void;
  readonly setDraft: (draft: string) => void;
  readonly setPlainSelection: (anchor: number, head: number) => void;
  readonly switchMode: (target: EditingMode) => ModeSwitchResult;
  readonly setZoom: (value: number) => void;
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly resetZoom: () => void;
}

/**
 * Phase 2's temporary session store. Tabs and their editor states live in memory
 * only: nothing is written to disk or restored. Phase 3 replaces this with the
 * persistent session repository while keeping the same editor-session shape.
 */
export function useWorkspace(): WorkspaceState {
  const [tabs, setTabs] = useState<WorkspaceTab[]>(() =>
    INITIAL_TABS.map((tab) => ({ ...tab, session: createSession() })),
  );
  const [activeTabId, setActiveTabId] = useState<string | null>('meeting-notes');
  const untitledCount = useRef(0);

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null;

  function updateSession(id: string, updater: (session: EditorSession) => EditorSession) {
    setTabs((current) =>
      current.map((tab) => (tab.id === id ? { ...tab, session: updater(tab.session) } : tab)),
    );
  }

  function addTab() {
    untitledCount.current += 1;
    const count = untitledCount.current;
    const tab: WorkspaceTab = {
      id: `untitled-${count}`,
      title: count === 1 ? 'Untitled note' : `Untitled note ${count}`,
      session: createSession(),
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
      setActiveTabId(next[Math.min(index, next.length - 1)]?.id ?? null);
    }
  }

  function selectTab(id: string) {
    if (tabs.some((tab) => tab.id === id)) setActiveTabId(id);
  }

  function updateEditorState(state: EditorState, documentChanged: boolean) {
    if (!activeTabId) return;
    updateSession(activeTabId, (session) => ({
      ...session,
      state,
      dirty: documentChanged ? !state.doc.eq(session.baseline) : session.dirty,
    }));
  }

  function setDraft(draft: string) {
    if (!activeTabId) return;
    updateSession(activeTabId, (session) => ({
      ...session,
      draft,
      dirty: !session.state.doc.eq(session.baseline) || draft !== session.projection,
    }));
  }

  function setPlainSelection(anchor: number, head: number) {
    if (!activeTabId) return;
    updateSession(activeTabId, (session) => ({
      ...session,
      plainAnchor: Math.max(0, anchor),
      plainCaret: Math.max(0, head),
    }));
  }

  function switchMode(target: EditingMode): ModeSwitchResult {
    if (!activeTabId) return { ok: false, error: 'No note is open.' };
    const tab = tabs.find((candidate) => candidate.id === activeTabId);
    if (!tab || tab.session.mode === target) return { ok: true };

    if (target === 'plain') {
      const projection = projectDocument(tab.session.state.doc);
      const toProjectionOffset = (position: number) => {
        const { line, column } = lineColumnAtPosition(tab.session.state.doc, position);
        return lineColumnToOffset(projection, line, column);
      };
      const nextSession: EditorSession = {
        ...tab.session,
        mode: 'plain',
        draft: projection,
        projection,
        plainAnchor: toProjectionOffset(tab.session.state.selection.from),
        plainCaret: toProjectionOffset(tab.session.state.selection.head),
      };
      updateSession(tab.id, () => nextSession);
      return { ok: true };
    }

    try {
      const nextDocument = applyPlainTextEdit(tab.session.state.doc, tab.session.draft);
      const anchorLineColumn = offsetToLineColumn(tab.session.draft, tab.session.plainAnchor);
      const headLineColumn = offsetToLineColumn(tab.session.draft, tab.session.plainCaret);
      const documentChanged = !nextDocument.eq(tab.session.state.doc);

      let transaction = tab.session.state.tr;
      if (documentChanged) {
        transaction = transaction.replaceWith(
          0,
          tab.session.state.doc.content.size,
          nextDocument.content,
        );
      }
      const anchor = positionAtLineColumn(
        transaction.doc,
        anchorLineColumn.line,
        anchorLineColumn.column,
      );
      const head = positionAtLineColumn(
        transaction.doc,
        headLineColumn.line,
        headLineColumn.column,
      );
      transaction = transaction.setSelection(TextSelection.create(transaction.doc, anchor, head));
      const nextState = tab.session.state.apply(transaction);

      const nextSession: EditorSession = {
        ...tab.session,
        state: nextState,
        mode: 'rich',
        projection: '',
        plainAnchor: 0,
        plainCaret: 0,
        dirty: documentChanged ? !nextDocument.eq(tab.session.baseline) : tab.session.dirty,
      };
      updateSession(tab.id, () => nextSession);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? `Plain-text edits could not be applied: ${error.message}`
            : 'Plain-text edits could not be applied.',
      };
    }
  }

  function setZoom(value: number) {
    if (!activeTabId) return;
    updateSession(activeTabId, (session) => ({ ...session, zoom: clampZoom(value) }));
  }

  function zoomIn() {
    if (activeTab) setZoom(activeTab.session.zoom + ZOOM_STEP);
  }

  function zoomOut() {
    if (activeTab) setZoom(activeTab.session.zoom - ZOOM_STEP);
  }

  function resetZoom() {
    if (activeTab) setZoom(100);
  }

  return {
    tabs,
    activeTabId,
    activeTab,
    addTab,
    closeTab,
    selectTab,
    updateEditorState,
    setDraft,
    setPlainSelection,
    switchMode,
    setZoom,
    zoomIn,
    zoomOut,
    resetZoom,
  };
}
