import type { FileFormat } from '../../editor/formats';

export interface FileMetadata {
  readonly sizeBytes: number;
  readonly mtimeMs: number;
  /** Size + modification time + content hash. Detects accidental external edits. */
  readonly fingerprint: string;
}

export interface ReadFileResult {
  readonly path: string;
  readonly format: FileFormat;
  readonly text: string;
  readonly metadata: FileMetadata;
}

export type WriteExpectation =
  | { readonly kind: 'any' }
  | { readonly kind: 'missing' }
  | { readonly kind: 'fingerprint'; readonly fingerprint: string };

export type FileErrorCode =
  | 'invalid-path'
  | 'unsupported-format'
  | 'not-found'
  | 'not-a-file'
  | 'symlink'
  | 'too-large'
  | 'invalid-encoding'
  | 'permission-denied'
  | 'disk-full'
  | 'conflict'
  | 'write-failed'
  | 'unavailable'
  | 'dialog-failed';

/** Stable, user-safe file error. The backend never sends raw OS error text alone. */
export class FileOperationError extends Error {
  readonly code: FileErrorCode;
  readonly current: FileMetadata | null;

  constructor(code: FileErrorCode, message: string, current: FileMetadata | null = null) {
    super(message);
    this.name = 'FileOperationError';
    this.code = code;
    this.current = current;
  }
}

/** File dialogs and filesystem access, implemented only by the Tauri backend. */
export interface FileService {
  pickOpenFile(): Promise<string | null>;
  pickSaveFile(suggestedName: string, format: FileFormat): Promise<string | null>;
  readFile(path: string): Promise<ReadFileResult>;
  statFile(path: string): Promise<FileMetadata | null>;
  writeFile(path: string, contents: string, expectation: WriteExpectation): Promise<FileMetadata>;
}
