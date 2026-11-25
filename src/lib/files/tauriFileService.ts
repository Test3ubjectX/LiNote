import { invoke } from '@tauri-apps/api/core';
import type { FileFormat } from '../../editor/formats';
import { FileOperationError } from './types';
import type { FileMetadata, FileService, ReadFileResult, WriteExpectation } from './types';

interface BackendFileError {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly current?: FileMetadata | null;
}

function toFileError(cause: unknown): FileOperationError {
  if (cause instanceof FileOperationError) return cause;
  if (typeof cause === 'object' && cause !== null) {
    const payload = cause as BackendFileError;
    if (typeof payload.code === 'string' && typeof payload.message === 'string') {
      return new FileOperationError(
        payload.code as FileOperationError['code'],
        payload.message,
        payload.current ?? null,
      );
    }
  }
  if (typeof cause === 'string') {
    return new FileOperationError('write-failed', cause);
  }
  return new FileOperationError('write-failed', 'The file operation could not be completed.');
}

async function invokeFile<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (cause) {
    throw toFileError(cause);
  }
}

/**
 * Native file access. Every path, extension, size, symlink, and conflict check
 * happens in Rust; the frontend only receives validated text and metadata.
 */
export const tauriFileService: FileService = {
  pickOpenFile(): Promise<string | null> {
    return invokeFile<string | null>('file_pick_open');
  },

  pickSaveFile(suggestedName: string, format: FileFormat): Promise<string | null> {
    return invokeFile<string | null>('file_pick_save', { suggestedName, format });
  },

  readFile(path: string): Promise<ReadFileResult> {
    return invokeFile<ReadFileResult>('file_read', { path });
  },

  statFile(path: string): Promise<FileMetadata | null> {
    return invokeFile<FileMetadata | null>('file_stat', { path });
  },

  writeFile(path: string, contents: string, expectation: WriteExpectation): Promise<FileMetadata> {
    return invokeFile<FileMetadata>('file_write', { path, contents, expectation });
  },
};
