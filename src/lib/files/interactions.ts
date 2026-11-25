import type { FileFormat, FormattingLoss } from '../../editor/formats';
import type { FileMetadata } from './types';

export type ConflictChoice = 'overwrite' | 'reload' | 'cancel';
export type CloseChoice = 'save' | 'discard' | 'cancel';

/**
 * User decisions required by the external-save workflow. The controller owns the
 * order of operations; the UI only renders questions and returns the answer.
 */
export interface FileInteractions {
  confirmFormattingLoss(format: FileFormat, loss: FormattingLoss): Promise<boolean>;
  confirmOverwrite(path: string): Promise<boolean>;
  chooseConflict(path: string, current: FileMetadata | null): Promise<ConflictChoice>;
  confirmReload(path: string): Promise<boolean>;
  chooseCloseUnsaved(path: string): Promise<CloseChoice>;
  notify(message: string): void;
}

/** Safe default: every destructive or lossy action is declined. */
export const declineFileInteractions: FileInteractions = {
  confirmFormattingLoss: async () => false,
  confirmOverwrite: async () => false,
  chooseConflict: async () => 'cancel',
  confirmReload: async () => false,
  chooseCloseUnsaved: async () => 'cancel',
  notify: () => undefined,
};
