export type EditingMode = 'rich' | 'plain';

export interface NoteRecord {
  readonly id: string;
  readonly title: string;
  readonly documentJson: string;
  readonly documentSchemaVersion: number;
  readonly mode: EditingMode;
  readonly revision: number;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly lastAccessedAtMs: number;
  readonly isTemporary: boolean;
}

export interface ViewState {
  readonly cursorAnchor: number;
  readonly cursorHead: number;
  readonly scrollTop: number;
}

export interface WorkspaceTabRecord extends ViewState {
  readonly noteId: string;
  readonly position: number;
  readonly note: NoteRecord;
}

export interface PendingCloseRecord {
  readonly id: string;
  readonly noteId: string;
  readonly title: string;
  readonly position: number;
  readonly cursorAnchor: number;
  readonly cursorHead: number;
  readonly scrollTop: number;
  readonly closedAtMs: number;
  readonly expiresAtMs: number;
}

export interface WorkspaceSnapshot {
  readonly activeNoteId: string | null;
  readonly tabs: readonly WorkspaceTabRecord[];
  readonly pendingCloses: readonly PendingCloseRecord[];
  readonly closeRetentionMs: number;
}

export interface CreatedTab {
  readonly note: NoteRecord;
  readonly position: number;
  readonly activeNoteId: string;
}

export interface WorkspaceMeta {
  readonly activeNoteId: string | null;
  readonly tabIds: readonly string[];
}

export interface CloseResult {
  readonly activeNoteId: string | null;
  readonly tabIds: readonly string[];
  readonly pendingCloses: readonly PendingCloseRecord[];
}

export interface RestoredTab extends ViewState {
  readonly note: NoteRecord;
  readonly position: number;
  readonly activeNoteId: string;
}

export interface CleanupResult {
  readonly removedPending: number;
  readonly removedNotes: number;
}
