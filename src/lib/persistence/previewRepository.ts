import { PREVIEW_STORAGE_KEY, type WorkspaceRepository } from './repository';
import type {
  CleanupResult,
  CloseResult,
  CreatedTab,
  EditingMode,
  ExternalFileAssociation,
  NoteRecord,
  PendingCloseRecord,
  RestoredTab,
  WorkspaceMeta,
  WorkspaceSnapshot,
} from './types';

export interface PreviewStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface PreviewTab {
  noteId: string;
  position: number;
  cursorAnchor: number;
  cursorHead: number;
  scrollTop: number;
}

interface PreviewState {
  notes: Record<string, NoteRecord>;
  tabs: PreviewTab[];
  activeNoteId: string | null;
  pending: PendingCloseRecord[];
  settings: Record<string, string>;
}

const RETENTION_MS = 5_000;
let fallbackId = 0;

function emptyState(): PreviewState {
  return { notes: {}, tabs: [], activeNoteId: null, pending: [], settings: {} };
}

function defaultStorage(): PreviewStorage {
  if (typeof window === 'undefined') return createMemoryStorage();
  try {
    const storage = window.localStorage;
    const probe = '__linote_preview_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return createMemoryStorage();
  }
}

export function createMemoryStorage(): PreviewStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  fallbackId += 1;
  return `preview-${Date.now()}-${fallbackId}`;
}

function normalizeTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) throw new Error('Title must not be empty');
  return trimmed;
}

/**
 * Development/E2E persistence fallback used when the Tauri backend is unavailable.
 * It deliberately mirrors the Rust repository semantics and is not shipped inside
 * the desktop app's authority: the native app always uses SQLite.
 */
export function createPreviewRepository(
  storage: PreviewStorage = defaultStorage(),
): WorkspaceRepository {
  function read(): PreviewState {
    const raw = storage.getItem(PREVIEW_STORAGE_KEY);
    if (!raw) return emptyState();
    try {
      const parsed = JSON.parse(raw) as Partial<PreviewState>;
      if (!parsed || typeof parsed !== 'object' || !parsed.notes || !Array.isArray(parsed.tabs)) {
        return emptyState();
      }
      const notes: Record<string, NoteRecord> = {};
      for (const [id, note] of Object.entries(parsed.notes)) {
        notes[id] = {
          ...note,
          externalPath: note.externalPath ?? null,
          externalFormat: note.externalFormat ?? null,
          externalFingerprint: note.externalFingerprint ?? null,
          externalMtimeMs: note.externalMtimeMs ?? null,
          externalSizeBytes: note.externalSizeBytes ?? null,
          externalSavedAtMs: note.externalSavedAtMs ?? null,
          externalSavedRevision: note.externalSavedRevision ?? null,
        };
      }
      return {
        notes,
        tabs: parsed.tabs,
        activeNoteId: parsed.activeNoteId ?? null,
        pending: Array.isArray(parsed.pending) ? parsed.pending : [],
        settings: parsed.settings ?? {},
      };
    } catch {
      return emptyState();
    }
  }

  function write(state: PreviewState): void {
    storage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(state));
  }

  function cleanup(state: PreviewState): CleanupResult {
    const now = Date.now();
    const expired = state.pending.filter((record) => record.expiresAtMs <= now);
    if (expired.length === 0) return { removedPending: 0, removedNotes: 0 };
    state.pending = state.pending.filter((record) => record.expiresAtMs > now);
    let removedNotes = 0;
    for (const record of expired) {
      if (!state.tabs.some((tab) => tab.noteId === record.noteId)) {
        delete state.notes[record.noteId];
        removedNotes += 1;
      }
    }
    return { removedPending: expired.length, removedNotes };
  }

  function snapshot(state: PreviewState): WorkspaceSnapshot {
    const tabs = [...state.tabs]
      .sort((left, right) => left.position - right.position)
      .map((tab) => {
        const note = state.notes[tab.noteId];
        if (!note) throw new Error('Workspace references a missing note');
        return {
          noteId: tab.noteId,
          position: tab.position,
          cursorAnchor: tab.cursorAnchor,
          cursorHead: tab.cursorHead,
          scrollTop: tab.scrollTop,
          note,
        };
      });
    return {
      activeNoteId: state.activeNoteId,
      tabs,
      pendingCloses: [...state.pending].sort((left, right) => right.closedAtMs - left.closedAtMs),
      closeRetentionMs: RETENTION_MS,
    };
  }

  function reindex(state: PreviewState): void {
    state.tabs
      .sort((left, right) => left.position - right.position)
      .forEach((tab, position) => {
        tab.position = position;
      });
  }

  function meta(state: PreviewState): WorkspaceMeta {
    return {
      activeNoteId: state.activeNoteId,
      tabIds: [...state.tabs]
        .sort((left, right) => left.position - right.position)
        .map((tab) => tab.noteId),
    };
  }

  const repository: WorkspaceRepository = {
    async loadWorkspace() {
      const state = read();
      cleanup(state);
      write(state);
      return snapshot(state);
    },

    async createNoteTab(title: string, documentJson: string, mode: EditingMode) {
      const state = read();
      const now = Date.now();
      const id = newId();
      const note: NoteRecord = {
        id,
        title: normalizeTitle(title),
        documentJson,
        documentSchemaVersion: 2,
        mode,
        revision: 0,
        createdAtMs: now,
        updatedAtMs: now,
        lastAccessedAtMs: now,
        isTemporary: true,
        externalPath: null,
        externalFormat: null,
        externalFingerprint: null,
        externalMtimeMs: null,
        externalSizeBytes: null,
        externalSavedAtMs: null,
        externalSavedRevision: null,
      };
      const position = state.tabs.reduce((maximum, tab) => Math.max(maximum, tab.position + 1), 0);
      state.notes[id] = note;
      state.tabs.push({
        noteId: id,
        position,
        cursorAnchor: 1,
        cursorHead: 1,
        scrollTop: 0,
      });
      state.activeNoteId = id;
      write(state);
      return { note, position, activeNoteId: id } satisfies CreatedTab;
    },

    async createFileNoteTab(
      title: string,
      documentJson: string,
      mode: EditingMode,
      file: ExternalFileAssociation,
    ) {
      const state = read();
      const now = Date.now();
      const id = newId();
      const note: NoteRecord = {
        id,
        title: normalizeTitle(title),
        documentJson,
        documentSchemaVersion: 2,
        mode,
        revision: 0,
        createdAtMs: now,
        updatedAtMs: now,
        lastAccessedAtMs: now,
        isTemporary: false,
        externalPath: file.path,
        externalFormat: file.format,
        externalFingerprint: file.fingerprint,
        externalMtimeMs: file.mtimeMs,
        externalSizeBytes: file.sizeBytes,
        externalSavedAtMs: now,
        externalSavedRevision: 0,
      };
      const position = state.tabs.reduce((maximum, tab) => Math.max(maximum, tab.position + 1), 0);
      state.notes[id] = note;
      state.tabs.push({
        noteId: id,
        position,
        cursorAnchor: 1,
        cursorHead: 1,
        scrollTop: 0,
      });
      state.activeNoteId = id;
      write(state);
      return { note, position, activeNoteId: id } satisfies CreatedTab;
    },

    async associateNoteFile(noteId, title, file) {
      const state = read();
      const note = state.notes[noteId];
      if (!note) throw new Error('Note not found');
      const updated: NoteRecord = {
        ...note,
        title: normalizeTitle(title),
        isTemporary: false,
        externalPath: file.path,
        externalFormat: file.format,
        externalFingerprint: file.fingerprint,
        externalMtimeMs: file.mtimeMs,
        externalSizeBytes: file.sizeBytes,
        externalSavedAtMs: Date.now(),
        externalSavedRevision: note.revision,
        updatedAtMs: Date.now(),
      };
      state.notes[noteId] = updated;
      write(state);
      return updated;
    },

    async recordExternalSave(noteId, savedRevision, file) {
      const state = read();
      const note = state.notes[noteId];
      if (!note) throw new Error('Note not found');
      if (note.externalPath !== file.path) throw new Error('Note has no matching file association');
      const updated: NoteRecord = {
        ...note,
        externalFingerprint: file.fingerprint,
        externalMtimeMs: file.mtimeMs,
        externalSizeBytes: file.sizeBytes,
        externalSavedAtMs: Date.now(),
        externalSavedRevision: savedRevision,
        updatedAtMs: Date.now(),
      };
      state.notes[noteId] = updated;
      write(state);
      return updated;
    },

    async saveNote(noteId, expectedRevision, documentJson, mode, view) {
      const state = read();
      const note = state.notes[noteId];
      if (!note) throw new Error('Note not found');
      if (note.revision !== expectedRevision) throw new Error('Revision conflict');
      const updated: NoteRecord = {
        ...note,
        documentJson,
        mode,
        revision: note.revision + 1,
        updatedAtMs: Date.now(),
        lastAccessedAtMs: Date.now(),
      };
      state.notes[noteId] = updated;
      const tab = state.tabs.find((candidate) => candidate.noteId === noteId);
      if (tab) {
        tab.cursorAnchor = Math.max(0, view.cursorAnchor);
        tab.cursorHead = Math.max(0, view.cursorHead);
        tab.scrollTop = Number.isFinite(view.scrollTop) ? Math.max(0, view.scrollTop) : 0;
      }
      write(state);
      return updated;
    },

    async renameNote(noteId, title, expectedRevision) {
      const state = read();
      const note = state.notes[noteId];
      if (!note) throw new Error('Note not found');
      if (note.revision !== expectedRevision) throw new Error('Revision conflict');
      const updated: NoteRecord = {
        ...note,
        title: normalizeTitle(title),
        revision: note.revision + 1,
        updatedAtMs: Date.now(),
      };
      state.notes[noteId] = updated;
      write(state);
      return updated;
    },

    async saveTabView(noteId, view) {
      const state = read();
      const tab = state.tabs.find((candidate) => candidate.noteId === noteId);
      if (!tab) return false;
      tab.cursorAnchor = Math.max(0, view.cursorAnchor);
      tab.cursorHead = Math.max(0, view.cursorHead);
      tab.scrollTop = Number.isFinite(view.scrollTop) ? Math.max(0, view.scrollTop) : 0;
      write(state);
      return true;
    },

    async setActiveTab(noteId) {
      const state = read();
      if (!state.tabs.some((tab) => tab.noteId === noteId)) {
        throw new Error('Tab is not open');
      }
      state.activeNoteId = noteId;
      write(state);
      return meta(state);
    },

    async reorderTabs(noteIds, activeNoteId) {
      const state = read();
      const existing = state.tabs.map((tab) => tab.noteId).sort();
      const proposed = [...noteIds].sort();
      if (
        existing.length !== proposed.length ||
        existing.some((id, index) => id !== proposed[index])
      ) {
        throw new Error('Tab set changed while reordering');
      }
      state.tabs.forEach((tab) => {
        tab.position = noteIds.indexOf(tab.noteId);
      });
      if (activeNoteId && state.tabs.some((tab) => tab.noteId === activeNoteId)) {
        state.activeNoteId = activeNoteId;
      }
      write(state);
      return meta(state);
    },

    async closeTabs(noteIds, activeAfter) {
      const state = read();
      if (noteIds.length === 0) {
        return {
          activeNoteId: state.activeNoteId,
          tabIds: meta(state).tabIds,
          pendingCloses: [],
        };
      }
      const ids = new Set(noteIds);
      const closing = state.tabs.filter((tab) => ids.has(tab.noteId));
      if (closing.length !== noteIds.length) throw new Error('A tab to close is not open');
      const now = Date.now();
      const pending: PendingCloseRecord[] = closing.map((tab) => {
        const note = state.notes[tab.noteId];
        if (!note) throw new Error('Note not found');
        return {
          id: newId(),
          noteId: tab.noteId,
          title: note.title,
          position: tab.position,
          cursorAnchor: tab.cursorAnchor,
          cursorHead: tab.cursorHead,
          scrollTop: tab.scrollTop,
          closedAtMs: now,
          expiresAtMs: now + RETENTION_MS,
        };
      });
      state.tabs = state.tabs.filter((tab) => !ids.has(tab.noteId));
      reindex(state);
      state.pending.push(...pending);
      const remainingIds = meta(state).tabIds;
      const nextActive =
        activeAfter && remainingIds.includes(activeAfter)
          ? activeAfter
          : state.activeNoteId && remainingIds.includes(state.activeNoteId)
            ? state.activeNoteId
            : (remainingIds[0] ?? null);
      state.activeNoteId = nextActive;
      write(state);
      return {
        activeNoteId: nextActive,
        tabIds: remainingIds,
        pendingCloses: pending,
      } satisfies CloseResult;
    },

    async undoClose(pendingId) {
      const state = read();
      const record = state.pending.find((candidate) => candidate.id === pendingId);
      if (!record || record.expiresAtMs <= Date.now()) {
        throw new Error('Pending close not found or expired');
      }
      const note = state.notes[record.noteId];
      if (!note) throw new Error('Note not found');
      const position = Math.min(record.position, state.tabs.length);
      state.tabs.forEach((tab) => {
        if (tab.position >= position) tab.position += 1;
      });
      state.tabs.push({
        noteId: record.noteId,
        position,
        cursorAnchor: record.cursorAnchor,
        cursorHead: record.cursorHead,
        scrollTop: record.scrollTop,
      });
      state.pending = state.pending.filter((candidate) => candidate.id !== pendingId);
      state.activeNoteId = record.noteId;
      reindex(state);
      write(state);
      return {
        note,
        position,
        cursorAnchor: record.cursorAnchor,
        cursorHead: record.cursorHead,
        scrollTop: record.scrollTop,
        activeNoteId: record.noteId,
      } satisfies RestoredTab;
    },

    async cleanupExpiredCloses() {
      const state = read();
      const result = cleanup(state);
      write(state);
      return result;
    },

    async repairWorkspace(validNoteIds, activeNoteId) {
      const state = read();
      const valid = new Set(validNoteIds);
      state.tabs = state.tabs.filter((tab) => valid.has(tab.noteId));
      reindex(state);
      const ids = state.tabs.map((tab) => tab.noteId);
      state.activeNoteId =
        activeNoteId && ids.includes(activeNoteId) ? activeNoteId : (ids[0] ?? null);
      write(state);
      return meta(state);
    },

    async loadSettings() {
      return { ...read().settings };
    },

    async saveSetting(key, value) {
      const state = read();
      state.settings[key] = value;
      write(state);
    },
  };

  return repository;
}
