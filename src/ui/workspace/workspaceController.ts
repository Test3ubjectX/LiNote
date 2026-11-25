import type { Node as PMNode } from 'prosemirror-model';
import { TextSelection } from 'prosemirror-state';
import type { EditorState } from 'prosemirror-state';
import {
  applyPlainTextEdit,
  createEmptyDocument,
  parseDocument,
  projectDocument,
  serializeDocument,
} from '../../editor/model/document';
import { createDocumentEditorState } from '../../editor/editorState';
import {
  lineColumnAtPosition,
  lineColumnToOffset,
  offsetToLineColumn,
  positionAtLineColumn,
} from '../../editor/statistics';
import type { WorkspaceRepository } from '../../lib/persistence/repository';
import type {
  EditingMode,
  PendingCloseRecord,
  ViewState,
  WorkspaceTabRecord,
} from '../../lib/persistence/types';
import {
  AUTOSAVE_DEBOUNCE_MS,
  DEFAULT_NOTE_TITLE,
  FALLBACK_CLOSE_RETENTION_MS,
  VIEW_SAVE_DEBOUNCE_MS,
} from './config';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

export interface EditorSession {
  readonly state: EditorState;
  readonly baseline: PMNode;
  readonly revision: number;
  readonly mode: EditingMode;
  readonly draft: string;
  readonly projection: string;
  readonly dirty: boolean;
  readonly zoom: number;
  readonly plainAnchor: number;
  readonly plainCaret: number;
  readonly scrollTop: number;
  readonly viewDirty: boolean;
  readonly saveStatus: SaveStatus;
  readonly saveError?: string;
}

export interface WorkspaceTab {
  readonly id: string;
  readonly title: string;
  readonly session: EditorSession;
}

export interface ControllerSnapshot {
  readonly ready: boolean;
  readonly loadingError: string | null;
  readonly tabs: readonly WorkspaceTab[];
  readonly activeTabId: string | null;
  readonly activeTab: WorkspaceTab | null;
  readonly pendingCloses: readonly PendingCloseRecord[];
  readonly closeRetentionMs: number;
  readonly recoveryWarnings: readonly string[];
  readonly lastError: string | null;
}

export interface ModeSwitchResult {
  readonly ok: boolean;
  readonly error?: string;
}

const ZOOM_MIN = 50;
const ZOOM_MAX = 200;
const ZOOM_STEP = 10;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function clampZoom(value: number): number {
  return clamp(Math.round(value / ZOOM_STEP) * ZOOM_STEP, ZOOM_MIN, ZOOM_MAX);
}

function emptySnapshot(): ControllerSnapshot {
  return {
    ready: false,
    loadingError: null,
    tabs: [],
    activeTabId: null,
    activeTab: null,
    pendingCloses: [],
    closeRetentionMs: FALLBACK_CLOSE_RETENTION_MS,
    recoveryWarnings: [],
    lastError: null,
  };
}

function viewForSession(session: EditorSession): ViewState {
  if (session.mode === 'plain') {
    return {
      cursorAnchor: session.plainAnchor,
      cursorHead: session.plainCaret,
      scrollTop: session.scrollTop,
    };
  }
  return {
    cursorAnchor: session.state.selection.from,
    cursorHead: session.state.selection.head,
    scrollTop: session.scrollTop,
  };
}

function createSessionFromRecord(record: WorkspaceTabRecord, zoom = 100): EditorSession {
  const document = parseDocument(record.note.documentJson);
  let state = createDocumentEditorState(document);
  let mode = record.note.mode;
  let draft = '';
  let projection = '';
  let plainAnchor = 0;
  let plainCaret = 0;

  if (mode === 'plain') {
    projection = projectDocument(document);
    draft = projection;
    plainAnchor = clamp(record.cursorAnchor, 0, projection.length);
    plainCaret = clamp(record.cursorHead, 0, projection.length);
  } else {
    const maximum = Math.max(1, document.content.size - 1);
    try {
      const selection = TextSelection.create(
        document,
        clamp(record.cursorAnchor, 1, maximum),
        clamp(record.cursorHead, 1, maximum),
      );
      state = state.apply(state.tr.setSelection(selection));
    } catch {
      // Corrupt/stale positions are ignored; the caret starts at the document start.
      state = state.apply(state.tr.setSelection(TextSelection.near(state.doc.resolve(1))));
      mode = 'rich';
    }
  }

  return {
    state,
    baseline: document,
    revision: record.note.revision,
    mode,
    draft,
    projection,
    dirty: false,
    zoom,
    plainAnchor,
    plainCaret,
    scrollTop: Number.isFinite(record.scrollTop) ? Math.max(0, record.scrollTop) : 0,
    viewDirty: false,
    saveStatus: 'saved',
  };
}

/**
 * Owns the persistent workspace and the in-memory editor sessions. React only
 * subscribes to snapshots; all repository, autosave, retention, and reconciliation
 * transitions happen here so lifecycle paths share one flush implementation.
 */
export class WorkspaceController {
  private tabs: WorkspaceTab[] = [];
  private activeTabId: string | null = null;
  private pendingCloses: PendingCloseRecord[] = [];
  private closeRetentionMs = FALLBACK_CLOSE_RETENTION_MS;
  private ready = false;
  private loadingError: string | null = null;
  private recoveryWarnings: string[] = [];
  private lastError: string | null = null;
  private snapshot: ControllerSnapshot = emptySnapshot();
  private readonly listeners = new Set<() => void>();
  private readonly saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly viewTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly saveChains = new Map<string, Promise<boolean>>();
  private mutationChain: Promise<void> = Promise.resolve();
  private started = false;
  private disposed = false;

  constructor(private readonly repository: WorkspaceRepository) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ControllerSnapshot => this.snapshot;

  start = (): void => {
    this.disposed = false;
    if (this.started) {
      this.resumeTimers();
      return;
    }
    this.started = true;
    void this.load();
  };

  dispose = (): void => {
    this.disposed = true;
    for (const timer of this.saveTimers.values()) clearTimeout(timer);
    for (const timer of this.viewTimers.values()) clearTimeout(timer);
    for (const timer of this.expiryTimers.values()) clearTimeout(timer);
    this.saveTimers.clear();
    this.viewTimers.clear();
    this.expiryTimers.clear();
  };

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.mutationChain.then(operation, operation);
    this.mutationChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private emit(): void {
    const active = this.tabs.find((tab) => tab.id === this.activeTabId) ?? null;
    this.snapshot = {
      ready: this.ready,
      loadingError: this.loadingError,
      tabs: this.tabs,
      activeTabId: this.activeTabId,
      activeTab: active,
      pendingCloses: this.pendingCloses,
      closeRetentionMs: this.closeRetentionMs,
      recoveryWarnings: this.recoveryWarnings,
      lastError: this.lastError,
    };
    for (const listener of this.listeners) listener();
  }

  private setError(message: string | null): void {
    this.lastError = message;
  }

  private updateSession(
    noteId: string,
    updater: (session: EditorSession) => EditorSession,
    notify = true,
  ): EditorSession | null {
    const index = this.tabs.findIndex((tab) => tab.id === noteId);
    if (index < 0) return null;
    const tab = this.tabs[index];
    if (!tab) return null;
    const next = updater(tab.session);
    if (next === tab.session) return tab.session;
    const nextTabs = [...this.tabs];
    nextTabs[index] = { ...tab, session: next };
    this.tabs = nextTabs;
    if (notify) this.emit();
    return next;
  }

  private findTab(noteId: string): WorkspaceTab | null {
    return this.tabs.find((tab) => tab.id === noteId) ?? null;
  }

  private get activeTab(): WorkspaceTab | null {
    return this.tabs.find((tab) => tab.id === this.activeTabId) ?? null;
  }

  private async load(): Promise<void> {
    try {
      await this.repository.cleanupExpiredCloses();
      const snapshot = await this.repository.loadWorkspace();
      this.closeRetentionMs = snapshot.closeRetentionMs;
      const tabs: WorkspaceTab[] = [];
      const warnings: string[] = [];
      const validIds: string[] = [];
      for (const record of snapshot.tabs) {
        try {
          tabs.push({
            id: record.noteId,
            title: record.note.title,
            session: createSessionFromRecord(record),
          });
          validIds.push(record.noteId);
        } catch (error) {
          warnings.push(
            `Could not restore “${record.note.title}”: ${
              error instanceof Error ? error.message : 'invalid document'
            }`,
          );
        }
      }

      let activeId = snapshot.activeNoteId;
      if (warnings.length > 0) {
        const repaired = await this.repository.repairWorkspace(
          validIds,
          validIds.includes(activeId ?? '') ? activeId : null,
        );
        activeId = repaired.activeNoteId;
      }
      if (!activeId || !tabs.some((tab) => tab.id === activeId)) {
        activeId = tabs[0]?.id ?? null;
      }

      this.tabs = tabs;
      this.activeTabId = activeId;
      this.pendingCloses = [...snapshot.pendingCloses]
        .reverse()
        .filter((record) => record.expiresAtMs > Date.now());
      this.recoveryWarnings = warnings;
      this.ready = true;
      this.loadingError = null;
      this.schedulePendingExpiries();
      this.emit();
    } catch (error) {
      this.ready = true;
      this.loadingError =
        error instanceof Error ? error.message : 'The workspace could not be loaded.';
      this.emit();
    }
  }

  private resumeTimers(): void {
    for (const tab of this.tabs) {
      if (tab.session.dirty) this.scheduleSave(tab.id);
      if (tab.session.viewDirty) this.scheduleViewSave(tab.id);
    }
    this.schedulePendingExpiries();
  }

  private scheduleSave(noteId: string): void {
    const existing = this.saveTimers.get(noteId);
    if (existing) clearTimeout(existing);
    this.saveTimers.set(
      noteId,
      setTimeout(() => {
        this.saveTimers.delete(noteId);
        void this.flushNote(noteId, 'autosave');
      }, AUTOSAVE_DEBOUNCE_MS),
    );
  }

  private scheduleViewSave(noteId: string): void {
    const existing = this.viewTimers.get(noteId);
    if (existing) clearTimeout(existing);
    this.viewTimers.set(
      noteId,
      setTimeout(() => {
        this.viewTimers.delete(noteId);
        void this.flushView(noteId);
      }, VIEW_SAVE_DEBOUNCE_MS),
    );
  }

  private schedulePendingExpiries(): void {
    for (const timer of this.expiryTimers.values()) clearTimeout(timer);
    this.expiryTimers.clear();
    for (const record of this.pendingCloses) {
      const delay = Math.max(0, record.expiresAtMs - Date.now());
      this.expiryTimers.set(
        record.id,
        setTimeout(() => {
          this.expiryTimers.delete(record.id);
          void this.cleanupExpiredCloses();
        }, delay + 50),
      );
    }
  }

  createTab = (): Promise<boolean> => this.enqueue(() => this.createTabNow());

  private async createTabNow(): Promise<boolean> {
    if (this.activeTabId && !(await this.flushNote(this.activeTabId, 'new-tab'))) {
      this.setError('The current note could not be saved, so a new tab was not created.');
      this.emit();
      return false;
    }
    try {
      const document = createEmptyDocument();
      const created = await this.repository.createNoteTab(
        DEFAULT_NOTE_TITLE,
        serializeDocument(document),
        'rich',
      );
      const session: EditorSession = {
        state: createDocumentEditorState(document),
        baseline: document,
        revision: created.note.revision,
        mode: 'rich',
        draft: '',
        projection: '',
        dirty: false,
        zoom: 100,
        plainAnchor: 0,
        plainCaret: 0,
        scrollTop: 0,
        viewDirty: false,
        saveStatus: 'saved',
      };
      const tab: WorkspaceTab = {
        id: created.note.id,
        title: created.note.title,
        session,
      };
      this.tabs = [...this.tabs, tab];
      this.activeTabId = created.activeNoteId;
      this.setError(null);
      this.emit();
      return true;
    } catch (error) {
      this.setError(error instanceof Error ? error.message : 'Could not create a note.');
      this.emit();
      return false;
    }
  }

  selectTab = (noteId: string): Promise<void> => this.enqueue(() => this.selectTabNow(noteId));

  private async selectTabNow(noteId: string): Promise<void> {
    if (noteId === this.activeTabId || !this.findTab(noteId)) return;
    const current = this.activeTabId;
    if (current) await this.flushNote(current, 'tab-switch');
    if (this.disposed) return;
    this.activeTabId = noteId;
    this.clearTransientUi();
    this.emit();
    try {
      await this.repository.setActiveTab(noteId);
    } catch (error) {
      this.setError(error instanceof Error ? error.message : 'Could not activate the tab.');
      this.emit();
    }
  }

  async closeTab(noteId: string): Promise<void> {
    const index = this.tabs.findIndex((tab) => tab.id === noteId);
    if (index < 0) return;
    const fallback = this.tabs[index + 1]?.id ?? this.tabs[index - 1]?.id ?? null;
    await this.closeTabs([noteId], this.activeTabId === noteId ? fallback : this.activeTabId);
  }

  async closeOtherTabs(noteId: string): Promise<void> {
    if (!this.findTab(noteId)) return;
    await this.closeTabs(
      this.tabs.filter((tab) => tab.id !== noteId).map((tab) => tab.id),
      noteId,
    );
  }

  async closeTabsToRight(noteId: string): Promise<void> {
    const index = this.tabs.findIndex((tab) => tab.id === noteId);
    if (index < 0) return;
    const closing = this.tabs.slice(index + 1).map((tab) => tab.id);
    if (closing.length === 0) return;
    const activeAfter = closing.includes(this.activeTabId ?? '') ? noteId : this.activeTabId;
    await this.closeTabs(closing, activeAfter);
  }

  private async closeTabs(noteIds: string[], activeAfter: string | null): Promise<void> {
    if (noteIds.length === 0) return;
    for (const id of noteIds) {
      if (!this.findTab(id)) return;
    }
    const flushes = await Promise.all(noteIds.map((id) => this.flushNote(id, 'close')));
    if (flushes.some((saved) => !saved)) {
      this.setError('The note could not be saved, so it was not closed.');
      this.emit();
      return;
    }

    try {
      const result = await this.repository.closeTabs(noteIds, activeAfter);
      const closing = new Set(noteIds);
      this.tabs = this.tabs.filter((tab) => !closing.has(tab.id));
      this.activeTabId = result.activeNoteId;
      this.pendingCloses = [...this.pendingCloses, ...result.pendingCloses];
      this.clearTransientUi();
      this.schedulePendingExpiries();
      this.emit();
    } catch (error) {
      this.setError(error instanceof Error ? error.message : 'The tab could not be closed.');
      this.emit();
    }
  }

  renameTab = (noteId: string, title: string): Promise<boolean> =>
    this.enqueue(() => this.renameTabNow(noteId, title));

  private async renameTabNow(noteId: string, title: string): Promise<boolean> {
    const tab = this.findTab(noteId);
    if (!tab) return false;
    const trimmed = title.trim();
    if (!trimmed) return false;
    if (trimmed === tab.title) return true;

    if (!(await this.flushNote(noteId, 'rename'))) {
      this.setError('The note could not be saved, so it was not renamed.');
      this.emit();
      return false;
    }

    const latest = this.findTab(noteId);
    if (!latest) return false;
    try {
      const renamed = await this.repository.renameNote(noteId, trimmed, latest.session.revision);
      this.updateSession(noteId, (session) => ({
        ...session,
        revision: renamed.revision,
      }));
      this.tabs = this.tabs.map((candidate) =>
        candidate.id === noteId ? { ...candidate, title: renamed.title } : candidate,
      );
      this.setError(null);
      this.emit();
      return true;
    } catch (error) {
      this.setError(error instanceof Error ? error.message : 'The note could not be renamed.');
      this.emit();
      return false;
    }
  }

  reorderTabs = (orderedIds: string[]): Promise<void> =>
    this.enqueue(() => this.reorderTabsNow(orderedIds));

  private async reorderTabsNow(orderedIds: string[]): Promise<void> {
    const previous = this.tabs;
    const byId = new Map(this.tabs.map((tab) => [tab.id, tab]));
    const next = orderedIds
      .map((id) => byId.get(id))
      .filter((tab): tab is WorkspaceTab => tab !== undefined);
    if (next.length !== this.tabs.length) return;

    this.tabs = next;
    this.emit();
    try {
      await this.repository.reorderTabs(orderedIds, this.activeTabId);
    } catch (error) {
      this.tabs = previous;
      this.setError(error instanceof Error ? error.message : 'Tabs could not be reordered.');
      this.emit();
    }
  }

  undoClose = (pendingId: string): Promise<void> =>
    this.enqueue(() => this.undoCloseNow(pendingId));

  private async undoCloseNow(pendingId: string): Promise<void> {
    try {
      const restored = await this.repository.undoClose(pendingId);
      const record = this.pendingCloses.find((candidate) => candidate.id === pendingId);
      const tab: WorkspaceTab = {
        id: restored.note.id,
        title: restored.note.title,
        session: createSessionFromRecord(
          {
            note: restored.note,
            noteId: restored.note.id,
            position: restored.position,
            cursorAnchor: restored.cursorAnchor,
            cursorHead: restored.cursorHead,
            scrollTop: restored.scrollTop,
          },
          100,
        ),
      };
      const next = [...this.tabs];
      next.splice(Math.min(restored.position, next.length), 0, tab);
      this.tabs = next;
      this.activeTabId = restored.activeNoteId;
      this.pendingCloses = this.pendingCloses.filter((candidate) => candidate.id !== pendingId);
      if (record) {
        const timer = this.expiryTimers.get(record.id);
        if (timer) clearTimeout(timer);
        this.expiryTimers.delete(record.id);
      }
      this.setError(null);
      this.emit();
    } catch (error) {
      this.setError(
        error instanceof Error ? error.message : 'The closed note could not be restored.',
      );
      this.emit();
    }
  }

  async cleanupExpiredCloses(): Promise<void> {
    try {
      await this.repository.cleanupExpiredCloses();
      this.pendingCloses = this.pendingCloses.filter((record) => record.expiresAtMs > Date.now());
      this.schedulePendingExpiries();
      this.emit();
    } catch (error) {
      this.setError(error instanceof Error ? error.message : 'Cleanup failed.');
      this.emit();
    }
  }

  updateEditorState(state: EditorState, documentChanged: boolean): void {
    const noteId = this.activeTabId;
    if (!noteId) return;
    const session = this.findTab(noteId)?.session;
    if (!session) return;
    const selectionChanged = !state.selection.eq(session.state.selection);
    const dirty = documentChanged ? !state.doc.eq(session.baseline) : session.dirty;
    const saveStatus: SaveStatus = documentChanged
      ? dirty
        ? 'unsaved'
        : 'saved'
      : session.saveStatus;
    this.updateSession(noteId, (current) => ({
      ...current,
      state,
      dirty,
      saveStatus,
      viewDirty: current.viewDirty || selectionChanged,
    }));
    if (documentChanged && dirty) this.scheduleSave(noteId);
    if (selectionChanged && (!documentChanged || !dirty)) this.scheduleViewSave(noteId);
  }

  setDraft(draft: string): void {
    const noteId = this.activeTabId;
    if (!noteId) return;
    const session = this.findTab(noteId)?.session;
    if (!session) return;
    const dirty = !session.state.doc.eq(session.baseline) || draft !== session.projection;
    this.updateSession(noteId, (current) => ({
      ...current,
      draft,
      dirty,
      saveStatus: dirty ? 'unsaved' : 'saved',
    }));
    if (dirty) this.scheduleSave(noteId);
  }

  setPlainSelection(anchor: number, head: number): void {
    const noteId = this.activeTabId;
    if (!noteId) return;
    this.updateSession(noteId, (session) => ({
      ...session,
      plainAnchor: Math.max(0, anchor),
      plainCaret: Math.max(0, head),
      viewDirty: true,
    }));
    this.scheduleViewSave(noteId);
  }

  setScrollTop(scrollTop: number): void {
    const noteId = this.activeTabId;
    if (!noteId) return;
    this.updateSession(
      noteId,
      (session) => ({
        ...session,
        scrollTop: Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0,
        viewDirty: true,
      }),
      false,
    );
    this.scheduleViewSave(noteId);
  }

  switchMode(target: EditingMode): ModeSwitchResult {
    const noteId = this.activeTabId;
    if (!noteId) return { ok: false, error: 'No note is open.' };
    const tab = this.findTab(noteId);
    if (!tab || tab.session.mode === target) return { ok: true };

    if (target === 'plain') {
      const projection = projectDocument(tab.session.state.doc);
      const toProjectionOffset = (position: number) => {
        const { line, column } = lineColumnAtPosition(tab.session.state.doc, position);
        return lineColumnToOffset(projection, line, column);
      };
      this.updateSession(noteId, (session) => ({
        ...session,
        mode: 'plain',
        draft: projection,
        projection,
        plainAnchor: toProjectionOffset(session.state.selection.from),
        plainCaret: toProjectionOffset(session.state.selection.head),
        viewDirty: true,
      }));
      void this.flushNote(noteId, 'mode-switch');
      return { ok: true };
    }

    let failure: string | null = null;
    this.updateSession(noteId, (session) => {
      try {
        const nextDocument = applyPlainTextEdit(session.state.doc, session.draft);
        const anchorLineColumn = offsetToLineColumn(session.draft, session.plainAnchor);
        const headLineColumn = offsetToLineColumn(session.draft, session.plainCaret);
        const documentChanged = !nextDocument.eq(session.state.doc);

        let transaction = session.state.tr;
        if (documentChanged) {
          transaction = transaction.replaceWith(
            0,
            session.state.doc.content.size,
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
        const nextState = session.state.apply(transaction);
        const dirty = !nextDocument.eq(session.baseline);

        return {
          ...session,
          state: nextState,
          mode: 'rich',
          projection: '',
          plainAnchor: 0,
          plainCaret: 0,
          dirty,
          saveStatus: dirty ? 'unsaved' : 'saved',
          viewDirty: true,
        };
      } catch (error) {
        failure =
          error instanceof Error
            ? `Plain-text edits could not be applied: ${error.message}`
            : 'Plain-text edits could not be applied.';
        return session;
      }
    });

    if (failure) {
      this.setError(failure);
      this.emit();
      return { ok: false, error: failure };
    }
    void this.flushNote(noteId, 'mode-switch');
    return { ok: true };
  }

  setZoom(value: number): void {
    if (!this.activeTabId) return;
    this.updateSession(this.activeTabId, (session) => ({
      ...session,
      zoom: clampZoom(value),
    }));
  }

  zoomIn(): void {
    if (this.activeTab) this.setZoom(this.activeTab.session.zoom + ZOOM_STEP);
  }

  zoomOut(): void {
    if (this.activeTab) this.setZoom(this.activeTab.session.zoom - ZOOM_STEP);
  }

  resetZoom(): void {
    if (this.activeTab) this.setZoom(100);
  }

  dismissWarnings(): void {
    this.recoveryWarnings = [];
    this.setError(null);
    this.emit();
  }

  private clearTransientUi(): void {
    this.lastError = null;
  }

  private async flushView(noteId: string): Promise<boolean> {
    const tab = this.findTab(noteId);
    if (!tab) return true;
    const view = viewForSession(tab.session);
    try {
      await this.repository.saveTabView(noteId, view);
      this.updateSession(
        noteId,
        (session) => {
          const current = viewForSession(session);
          const unchanged =
            current.cursorAnchor === view.cursorAnchor &&
            current.cursorHead === view.cursorHead &&
            current.scrollTop === view.scrollTop;
          return unchanged ? { ...session, viewDirty: false } : session;
        },
        false,
      );
      return true;
    } catch (error) {
      this.updateSession(
        noteId,
        (session) => ({
          ...session,
          saveStatus: 'error',
          saveError:
            error instanceof Error ? error.message : 'The editor position could not be saved.',
        }),
        true,
      );
      return false;
    }
  }

  flushNote = async (noteId: string, reason = 'manual'): Promise<boolean> => {
    const previous = this.saveChains.get(noteId) ?? Promise.resolve(true);
    const next = previous.catch(() => false).then(() => this.performFlush(noteId, reason));
    this.saveChains.set(noteId, next);
    const result = await next;
    if (this.saveChains.get(noteId) === next) this.saveChains.delete(noteId);
    return result;
  };

  private async performFlush(noteId: string, reason: string): Promise<boolean> {
    const tab = this.findTab(noteId);
    if (!tab) return true;
    if (this.disposed) return false;

    let session = tab.session;
    if (session.mode === 'plain' && session.draft !== session.projection) {
      try {
        const nextDocument = applyPlainTextEdit(session.state.doc, session.draft);
        const transaction = session.state.tr
          .replaceWith(0, session.state.doc.content.size, nextDocument.content)
          .setMeta('addToHistory', reason === 'mode-switch');
        const nextState = session.state.apply(transaction);
        const updated =
          this.updateSession(noteId, (current) => ({
            ...current,
            state: nextState,
            projection: session.draft,
            dirty: !nextDocument.eq(current.baseline),
            saveStatus: 'unsaved',
          })) ?? session;
        session = updated;
      } catch (error) {
        const message =
          error instanceof Error
            ? `Plain-text edits could not be saved: ${error.message}`
            : 'Plain-text edits could not be saved.';
        this.updateSession(noteId, (current) => ({
          ...current,
          saveStatus: 'error',
          saveError: message,
        }));
        this.setError(message);
        this.emit();
        return false;
      }
    }

    const view = viewForSession(session);
    const documentDirty = !session.state.doc.eq(session.baseline);
    if (!documentDirty && !session.viewDirty) {
      this.updateSession(
        noteId,
        (current) => ({ ...current, saveStatus: 'saved', saveError: undefined }),
        false,
      );
      return true;
    }

    const viewTimer = this.viewTimers.get(noteId);
    if (viewTimer) clearTimeout(viewTimer);
    this.viewTimers.delete(noteId);

    this.updateSession(noteId, (current) => ({
      ...current,
      saveStatus: 'saving',
      saveError: undefined,
    }));

    try {
      if (documentDirty) {
        const savedDocument = session.state.doc;
        const savedDraft = session.draft;
        const savedView = view;
        const result = await this.repository.saveNote(
          noteId,
          session.revision,
          serializeDocument(savedDocument),
          session.mode,
          savedView,
        );
        let needsAnotherSave = false;
        this.updateSession(noteId, (current) => {
          const documentUnchanged = current.state.doc.eq(savedDocument);
          const draftUnchanged = current.mode !== 'plain' || current.draft === savedDraft;
          const viewUnchanged =
            viewForSession(current).cursorAnchor === savedView.cursorAnchor &&
            viewForSession(current).cursorHead === savedView.cursorHead &&
            viewForSession(current).scrollTop === savedView.scrollTop;
          const dirty = !documentUnchanged || !draftUnchanged;
          needsAnotherSave = dirty;
          return {
            ...current,
            revision: result.revision,
            baseline: savedDocument,
            projection: current.mode === 'plain' ? savedDraft : current.projection,
            dirty,
            viewDirty: !viewUnchanged,
            saveStatus: dirty ? 'unsaved' : 'saved',
            saveError: undefined,
          };
        });
        if (needsAnotherSave) this.scheduleSave(noteId);
      } else {
        const savedView = view;
        await this.repository.saveTabView(noteId, savedView);
        this.updateSession(
          noteId,
          (current) => {
            const currentView = viewForSession(current);
            const viewUnchanged =
              currentView.cursorAnchor === savedView.cursorAnchor &&
              currentView.cursorHead === savedView.cursorHead &&
              currentView.scrollTop === savedView.scrollTop;
            return {
              ...current,
              viewDirty: !viewUnchanged,
              saveStatus: 'saved',
              saveError: undefined,
            };
          },
          false,
        );
        const current = this.findTab(noteId);
        if (current?.session.viewDirty) this.scheduleViewSave(noteId);
      }
      this.setError(null);
      this.emit();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The note could not be saved.';
      this.updateSession(noteId, (current) => ({
        ...current,
        saveStatus: 'error',
        saveError: message,
      }));
      this.setError(message);
      this.emit();
      return false;
    }
  }

  async flushAll(reason = 'shutdown'): Promise<boolean> {
    // Let queued tab operations finish before taking the final snapshot/saves.
    await this.mutationChain.catch(() => undefined);
    const results = await Promise.all(this.tabs.map((tab) => this.flushNote(tab.id, reason)));
    if (this.activeTabId) {
      try {
        await this.repository.setActiveTab(this.activeTabId);
      } catch {
        return false;
      }
    }
    return results.every(Boolean);
  }
}
