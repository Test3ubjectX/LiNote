import { backend } from '../backend';
import type { WorkspaceRepository } from './repository';

/** Tauri-backed repository: the native application's authoritative persistence path. */
export const tauriRepository: WorkspaceRepository = {
  loadWorkspace: () => backend.loadWorkspace(),
  createNoteTab: (title, documentJson, mode) => backend.createNoteTab(title, documentJson, mode),
  createFileNoteTab: (title, documentJson, mode, file) =>
    backend.createFileNoteTab(title, documentJson, mode, file),
  associateNoteFile: (noteId, title, file) => backend.associateNoteFile(noteId, title, file),
  recordExternalSave: (noteId, savedRevision, file) =>
    backend.recordExternalSave(noteId, savedRevision, file),
  saveNote: (noteId, expectedRevision, documentJson, mode, view) =>
    backend.saveNote(noteId, expectedRevision, documentJson, mode, view),
  renameNote: (noteId, title, expectedRevision) =>
    backend.renameNote(noteId, title, expectedRevision),
  saveTabView: (noteId, view) => backend.saveTabView(noteId, view),
  setActiveTab: (noteId) => backend.setActiveTab(noteId),
  reorderTabs: (noteIds, activeNoteId) => backend.reorderTabs(noteIds, activeNoteId),
  closeTabs: (noteIds, activeAfter) => backend.closeTabs(noteIds, activeAfter),
  undoClose: (pendingId) => backend.undoClose(pendingId),
  cleanupExpiredCloses: () => backend.cleanupExpiredCloses(),
  repairWorkspace: (validNoteIds, activeNoteId) =>
    backend.repairWorkspace(validNoteIds, activeNoteId),
  loadSettings: () => backend.loadSettings(),
  saveSetting: (key, value) => backend.saveSetting(key, value),
};
