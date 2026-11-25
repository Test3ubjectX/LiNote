export interface BackupManifest {
  readonly format: string;
  readonly formatVersion: number;
  readonly createdAtMs: number;
  readonly appVersion: string;
  readonly schemaVersion: number;
  readonly databaseSha256: string;
  readonly databaseBytes: number;
}

export interface BackupSummary {
  readonly manifest: BackupManifest;
  readonly validated: boolean;
}

export class BackupOperationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'BackupOperationError';
    this.code = code;
  }
}

export interface BackupService {
  pickSave(suggestedName: string): Promise<string | null>;
  pickRestore(): Promise<string | null>;
  create(path: string): Promise<BackupSummary>;
  validate(path: string): Promise<BackupSummary>;
  restore(path: string): Promise<BackupSummary>;
}
