import { invoke } from '@tauri-apps/api/core';
import { BackupOperationError } from './types';
import type { BackupService, BackupSummary } from './types';

function toBackupError(cause: unknown): BackupOperationError {
  if (cause instanceof BackupOperationError) return cause;
  if (typeof cause === 'object' && cause !== null) {
    const value = cause as { code?: unknown; message?: unknown };
    if (typeof value.code === 'string' && typeof value.message === 'string') {
      return new BackupOperationError(value.code, value.message);
    }
  }
  return new BackupOperationError(
    'backup-failed',
    typeof cause === 'string' ? cause : 'The backup operation could not be completed.',
  );
}

async function invokeBackup<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (cause) {
    throw toBackupError(cause);
  }
}

export const tauriBackupService: BackupService = {
  pickSave: (suggestedName) => invokeBackup<string | null>('backup_pick_save', { suggestedName }),
  pickRestore: () => invokeBackup<string | null>('backup_pick_restore'),
  create: (path) => invokeBackup<BackupSummary>('backup_create', { path }),
  validate: (path) => invokeBackup<BackupSummary>('backup_validate', { path }),
  restore: (path) => invokeBackup<BackupSummary>('backup_restore', { path }),
};
