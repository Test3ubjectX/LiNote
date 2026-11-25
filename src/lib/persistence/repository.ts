import type {
  CleanupResult,
  CloseResult,
  CreatedTab,
  EditingMode,
  ExternalFileAssociation,
  NoteRecord,
  RestoredTab,
  ViewState,
  WorkspaceMeta,
  WorkspaceSnapshot,
} from './types';

/** The persistence surface the UI may use. No SQL or filesystem access exists here. */
export interface WorkspaceRepository {
  loadWorkspace(): Promise<WorkspaceSnapshot>;
  createNoteTab(title: string, documentJson: string, mode: EditingMode): Promise<CreatedTab>;
  createFileNoteTab(
    title: string,
    documentJson: string,
    mode: EditingMode,
    file: ExternalFileAssociation,
  ): Promise<CreatedTab>;
  associateNoteFile(
    noteId: string,
    title: string,
    file: ExternalFileAssociation,
  ): Promise<NoteRecord>;
  recordExternalSave(
    noteId: string,
    savedRevision: number,
    file: ExternalFileAssociation,
  ): Promise<NoteRecord>;
  saveNote(
    noteId: string,
    expectedRevision: number,
    documentJson: string,
    mode: EditingMode,
    view: ViewState,
  ): Promise<NoteRecord>;
  renameNote(noteId: string, title: string, expectedRevision: number): Promise<NoteRecord>;
  saveTabView(noteId: string, view: ViewState): Promise<boolean>;
  setActiveTab(noteId: string): Promise<WorkspaceMeta>;
  reorderTabs(noteIds: readonly string[], activeNoteId: string | null): Promise<WorkspaceMeta>;
  closeTabs(noteIds: readonly string[], activeAfter: string | null): Promise<CloseResult>;
  undoClose(pendingId: string): Promise<RestoredTab>;
  cleanupExpiredCloses(): Promise<CleanupResult>;
  repairWorkspace(
    validNoteIds: readonly string[],
    activeNoteId: string | null,
  ): Promise<WorkspaceMeta>;
  loadSettings(): Promise<Record<string, string>>;
  saveSetting(key: string, value: string): Promise<void>;
}

export const PREVIEW_STORAGE_KEY = 'linote.preview.workspace.v2';
