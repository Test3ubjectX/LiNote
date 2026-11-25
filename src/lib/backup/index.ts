import { isTauriRuntime } from '../backend';
import { tauriBackupService } from './tauriBackupService';
import { BackupOperationError } from './types';
import type { BackupService } from './types';

function unavailable(): never {
  throw new BackupOperationError(
    'unavailable',
    'Backups are available in the LiNote desktop application.',
  );
}

function createPreviewBackupService(): BackupService {
  return {
    pickSave: async () => unavailable(),
    pickRestore: async () => unavailable(),
    create: async () => unavailable(),
    validate: async () => unavailable(),
    restore: async () => unavailable(),
  };
}

let service: BackupService | null = null;

export function getBackupService(): BackupService {
  if (!service) service = isTauriRuntime() ? tauriBackupService : createPreviewBackupService();
  return service;
}

export function setBackupServiceForTests(next: BackupService | null): void {
  service = next;
}

export { BackupOperationError } from './types';
export type { BackupManifest, BackupService, BackupSummary } from './types';
