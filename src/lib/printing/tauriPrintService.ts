import { invoke } from '@tauri-apps/api/core';
import { PrintOperationError } from './types';
import type { PrintService } from './types';

function toPrintError(cause: unknown): PrintOperationError {
  if (cause instanceof PrintOperationError) return cause;
  if (typeof cause === 'object' && cause !== null) {
    const value = cause as { code?: unknown; message?: unknown };
    if (typeof value.code === 'string' && typeof value.message === 'string') {
      return new PrintOperationError(value.code, value.message);
    }
  }
  return new PrintOperationError(
    'print-failed',
    typeof cause === 'string' ? cause : 'The print operation could not be completed.',
  );
}

async function invokePrint<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (cause) {
    throw toPrintError(cause);
  }
}

export const tauriPrintService: PrintService = {
  printDocument: () => invokePrint<void>('print_document'),
  pickPdf: (suggestedName) => invokePrint<string | null>('pdf_pick_save', { suggestedName }),
  exportPdf: (path) => invokePrint<void>('pdf_export', { path }),
};
