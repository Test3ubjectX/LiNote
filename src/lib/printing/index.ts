import { isTauriRuntime } from '../backend';
import { tauriPrintService } from './tauriPrintService';
import { PrintOperationError } from './types';
import type { PrintService } from './types';

function unavailable(): never {
  throw new PrintOperationError(
    'unavailable',
    'Printing and PDF export are available in the LiNote desktop application.',
  );
}

function createPreviewPrintService(): PrintService {
  return {
    printDocument: async () => unavailable(),
    pickPdf: async () => unavailable(),
    exportPdf: async () => unavailable(),
  };
}

let service: PrintService | null = null;

export function getPrintService(): PrintService {
  if (!service) service = isTauriRuntime() ? tauriPrintService : createPreviewPrintService();
  return service;
}

export function setPrintServiceForTests(next: PrintService | null): void {
  service = next;
}

export { PrintOperationError } from './types';
export type { PrintService } from './types';
