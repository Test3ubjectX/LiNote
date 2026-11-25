import { invoke } from '@tauri-apps/api/core';

export interface AppInfo {
  readonly name: string;
  readonly version: string;
  readonly schemaVersion: number;
  readonly databasePath: string;
  readonly backend: string;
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

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Converts unknown thrown values from IPC into a readable message for the UI. */
export function describeError(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string') return cause;
  return 'The backend returned an unexpected error.';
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
};

/**
 * End-to-end proof of the SQLite boundary: create, read, update, delete, and verify
 * the row is gone. It runs against the real application database, so it also proves
 * the frontend/backend/database path together.
 */
export async function runValidationCheck(): Promise<ValidationStep[]> {
  const steps: ValidationStep[] = [];
  const label = `phase0-check-${Date.now()}`;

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
