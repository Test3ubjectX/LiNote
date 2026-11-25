import { isTauriRuntime } from '../backend';
import { tauriFileService } from './tauriFileService';
import { FileOperationError } from './types';
import type { FileService } from './types';

/**
 * Browser preview has no native file dialogs. Menu commands remain visible and
 * report a clear desktop-only error instead of pretending to read local files.
 */
function createPreviewFileService(): FileService {
  const unavailable = (): never => {
    throw new FileOperationError(
      'unavailable',
      'Opening and saving files is available in the LiNote desktop application.',
    );
  };
  return {
    pickOpenFile: async () => unavailable(),
    pickSaveFile: async () => unavailable(),
    readFile: async () => unavailable(),
    statFile: async () => unavailable(),
    writeFile: async () => unavailable(),
  };
}

let service: FileService | null = null;

export function getFileService(): FileService {
  if (!service) {
    service = isTauriRuntime() ? tauriFileService : createPreviewFileService();
  }
  return service;
}

export function setFileServiceForTests(next: FileService | null): void {
  service = next;
}

export { FileOperationError } from './types';
export type {
  FileErrorCode,
  FileMetadata,
  FileService,
  ReadFileResult,
  WriteExpectation,
} from './types';
