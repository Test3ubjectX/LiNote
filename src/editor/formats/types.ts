import type { Node as PMNode } from 'prosemirror-model';

/** External document formats. There is deliberately no proprietary format. */
export type FileFormat = 'txt' | 'md';

export const FILE_FORMATS: readonly FileFormat[] = ['txt', 'md'];

/** Human-readable formatting categories that an external format cannot carry. */
export interface FormattingLoss {
  readonly hasLoss: boolean;
  readonly features: readonly string[];
}

export const NO_FORMATTING_LOSS: FormattingLoss = { hasLoss: false, features: [] };

/** Result of decoding an external file into the canonical document model. */
export interface DecodedDocument {
  readonly document: PMNode;
  /**
   * Non-fatal import notes (for example an unsupported heading level kept as
   * text). They are shown after opening the file, never used to discard content.
   */
  readonly warnings: readonly string[];
}

/** Result of encoding the canonical document into an external format. */
export interface EncodedDocument {
  readonly text: string;
  readonly loss: FormattingLoss;
}

export interface DocumentCodec {
  decode(text: string): DecodedDocument;
  encode(document: PMNode): EncodedDocument;
}

export function isFileFormat(value: unknown): value is FileFormat {
  return value === 'txt' || value === 'md';
}
