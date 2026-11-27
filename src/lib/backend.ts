import { invoke } from '@tauri-apps/api/core';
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
} from './persistence/types';

export interface AppInfo {
  readonly name: string;
  readonly version: string;
  readonly schemaVersion: number;
  readonly databasePath: string;
  readonly backend: string;
  readonly closeRetentionMs: number;
}

export interface ValidationRecord {
  readonly id: number;
  readonly label: string;
  readonly value: string;
  readonly updatedAt: string;
}

export interface ValidationStep {
  readonly action: string;
  readonly detail: string;
}

/** Which text types currently open in LiNote. */
export interface DefaultAppStatus {
  readonly plainText: boolean;
  readonly markdown: boolean;
  /** False when LiNote cannot be chosen on this system at all. */
  readonly available: boolean;
  readonly unavailableReason: string | null;
}

export interface MakeDefaultOutcome {
  readonly status: DefaultAppStatus;
  /** What still opens elsewhere after the attempt; null when both types are set. */
  readonly problem: string | null;
}

/**
 * The result of a notify-only update check. `state` is the only field the UI
 * branches on; every other field is optional detail for the chosen state.
 */
export type UpdateState =
  'available' | 'current' | 'disabled' | 'unconfigured' | 'throttled' | 'unavailable';

export interface UpdateStatus {
  readonly state: UpdateState;
  readonly currentVersion: string;
  readonly latestVersion: string | null;
  readonly releaseUrl: string | null;
  readonly releasedAt: string | null;
  readonly notes: string | null;
  readonly message: string | null;
  readonly newlyNotified: boolean;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Converts unknown thrown values from IPC into a readable message for the UI.
 * Tauri rejects with plain strings, so an `Error`-only check would discard every
 * backend message and leave the user with a generic fallback.
 */
export function describeError(
  cause: unknown,
  fallback = 'The backend returned an unexpected error.',
): string {
  if (cause instanceof Error) return cause.message.trim() || fallback;
  if (typeof cause === 'string') return cause.trim() || fallback;
  if (typeof cause === 'object' && cause !== null) {
    const message = (cause as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message.trim();
  }
  return fallback;
}

/**
 * Typed wrapper around the narrow Tauri command surface. Components never call
 * `invoke` directly, and no command accepts SQL or filesystem paths.
 */
export const backend = {
  getAppInfo(): Promise<AppInfo> {
    return invoke<AppInfo>('app_info');
  },

  createValidationRecord(label: string, value: string): Promise<ValidationRecord> {
    return invoke<ValidationRecord>('create_validation_record', { label, value });
  },

  getValidationRecord(id: number): Promise<ValidationRecord | null> {
    return invoke<ValidationRecord | null>('get_validation_record', { id });
  },

  updateValidationRecord(
    id: number,
    label: string,
    value: string,
  ): Promise<ValidationRecord | null> {
    return invoke<ValidationRecord | null>('update_validation_record', { id, label, value });
  },

  deleteValidationRecord(id: number): Promise<boolean> {
    return invoke<boolean>('delete_validation_record', { id });
  },

  countValidationRecords(): Promise<number> {
    return invoke<number>('count_validation_records');
  },

  loadWorkspace(): Promise<WorkspaceSnapshot> {
    return invoke<WorkspaceSnapshot>('workspace_load');
  },

  createNoteTab(title: string, documentJson: string, mode: EditingMode): Promise<CreatedTab> {
    return invoke<CreatedTab>('create_note_tab', { title, documentJson, mode });
  },

  createFileNoteTab(
    title: string,
    documentJson: string,
    mode: EditingMode,
    file: ExternalFileAssociation,
  ): Promise<CreatedTab> {
    return invoke<CreatedTab>('create_file_note_tab', { title, documentJson, mode, file });
  },

  associateNoteFile(
    noteId: string,
    title: string,
    file: ExternalFileAssociation,
  ): Promise<NoteRecord> {
    return invoke<NoteRecord>('associate_note_file', { noteId, title, file });
  },

  recordExternalSave(
    noteId: string,
    savedRevision: number,
    file: ExternalFileAssociation,
  ): Promise<NoteRecord> {
    return invoke<NoteRecord>('record_external_save', { noteId, savedRevision, file });
  },

  saveNote(
    noteId: string,
    expectedRevision: number,
    documentJson: string,
    mode: EditingMode,
    view: ViewState,
  ): Promise<NoteRecord> {
    return invoke<NoteRecord>('save_note', {
      request: {
        noteId,
        expectedRevision,
        documentJson,
        mode,
        cursorAnchor: view.cursorAnchor,
        cursorHead: view.cursorHead,
        scrollTop: view.scrollTop,
      },
    });
  },

  renameNote(noteId: string, title: string, expectedRevision: number): Promise<NoteRecord> {
    return invoke<NoteRecord>('rename_note', { noteId, title, expectedRevision });
  },

  saveTabView(noteId: string, view: ViewState): Promise<boolean> {
    return invoke<boolean>('save_tab_view', {
      noteId,
      cursorAnchor: view.cursorAnchor,
      cursorHead: view.cursorHead,
      scrollTop: view.scrollTop,
    });
  },

  setActiveTab(noteId: string): Promise<WorkspaceMeta> {
    return invoke<WorkspaceMeta>('set_active_tab', { noteId });
  },

  reorderTabs(noteIds: readonly string[], activeNoteId: string | null): Promise<WorkspaceMeta> {
    return invoke<WorkspaceMeta>('reorder_tabs', { noteIds, activeNoteId });
  },

  closeTabs(noteIds: readonly string[], activeAfter: string | null): Promise<CloseResult> {
    return invoke<CloseResult>('close_tabs', { noteIds, activeAfter });
  },

  undoClose(pendingId: string): Promise<RestoredTab> {
    return invoke<RestoredTab>('undo_close', { pendingId });
  },

  cleanupExpiredCloses(): Promise<CleanupResult> {
    return invoke<CleanupResult>('cleanup_expired_closes');
  },

  repairWorkspace(
    validNoteIds: readonly string[],
    activeNoteId: string | null,
  ): Promise<WorkspaceMeta> {
    return invoke<WorkspaceMeta>('repair_workspace', { validNoteIds, activeNoteId });
  },

  loadSettings(): Promise<Record<string, string>> {
    return invoke<Record<string, string>>('load_settings');
  },

  saveSetting(key: string, value: string): Promise<void> {
    return invoke<void>('save_setting', { key, value });
  },

  /** Reads the release manifest. Never downloads, installs or executes anything. */
  checkForUpdate(manual: boolean): Promise<UpdateStatus> {
    return invoke<UpdateStatus>('check_for_update', { manual });
  },

  /** Opens an allowlisted release page in the system browser. */
  openReleaseUrl(url: string): Promise<void> {
    return invoke<void>('open_release_url', { url });
  },

  /** Reads the desktop's current handler for text and Markdown documents. */
  defaultAppStatus(): Promise<DefaultAppStatus> {
    return invoke<DefaultAppStatus>('default_app_status');
  },

  /**
   * Makes LiNote the handler for both text types. The user asks for this from
   * Settings; installation never takes the default.
   */
  makeDefaultApp(): Promise<MakeDefaultOutcome> {
    return invoke<MakeDefaultOutcome>('default_app_make_default');
  },

  /** Files named on the command line, drained once per launch and once per event. */
  takePendingOpens(): Promise<string[]> {
    return invoke<string[]>('take_pending_opens');
  },

  exitApp(): Promise<void> {
    return invoke<void>('exit_app');
  },
};

/**
 * End-to-end proof of the SQLite boundary: create, read, update, delete, and verify
 * the row is gone. It runs against the real application database, so it also proves
 * the frontend/backend/database path together.
 */
export async function runValidationCheck(): Promise<ValidationStep[]> {
  const steps: ValidationStep[] = [];
  const label = `validation-check-${Date.now()}`;

  const created = await backend.createValidationRecord(label, 'first value');
  steps.push({ action: 'Create', detail: `row ${created.id} written` });

  const read = await backend.getValidationRecord(created.id);
  if (!read || read.value !== 'first value') {
    throw new Error('Created row could not be read back with its original value');
  }
  steps.push({ action: 'Read', detail: `row ${read.id} returned "${read.value}"` });

  const updated = await backend.updateValidationRecord(created.id, label, 'updated value');
  if (!updated || updated.value !== 'updated value') {
    throw new Error('Updated row did not report the new value');
  }
  steps.push({ action: 'Update', detail: `row ${updated.id} now holds "${updated.value}"` });

  const deleted = await backend.deleteValidationRecord(created.id);
  if (!deleted) throw new Error('Delete reported that no row was removed');
  steps.push({ action: 'Delete', detail: `row ${created.id} removed` });

  const missing = await backend.getValidationRecord(created.id);
  if (missing !== null) throw new Error('Deleted row is still readable');
  steps.push({ action: 'Verify', detail: 'row absent after delete' });

  const remaining = await backend.countValidationRecords();
  steps.push({ action: 'Count', detail: `${remaining} validation rows remain` });

  return steps;
}
