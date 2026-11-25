export class PrintOperationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'PrintOperationError';
    this.code = code;
  }
}

export interface PrintService {
  printDocument(): Promise<void>;
  pickPdf(suggestedName: string): Promise<string | null>;
  exportPdf(path: string): Promise<void>;
}
