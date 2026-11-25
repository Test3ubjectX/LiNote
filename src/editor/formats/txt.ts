import type { Node as PMNode } from 'prosemirror-model';
import { createDocumentFromLines, projectDocument } from '../model/document';
import { detectFormattingLoss } from './loss';
import { normalizeExternalText } from './text';
import type { DecodedDocument, DocumentCodec, EncodedDocument } from './types';

/**
 * Splits on LF using file semantics: a final newline terminates the last line
 * and does not add an extra empty paragraph. Interior blank lines are kept.
 */
function splitFileLines(text: string): string[] {
  if (text.length === 0) return [''];
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines.length === 0 ? [''] : lines;
}

/**
 * TXT codec.
 *
 * Import: UTF-8 text (the backend validates the encoding), optional UTF-8 BOM,
 * CRLF/CR/LF line endings, and every line becomes one paragraph. TXT carries no
 * formatting, so no Markdown or HTML syntax is interpreted.
 *
 * Export: the same plain-text projection used by plain editing mode, with LF
 * line endings and one trailing newline for non-empty documents. List markers
 * and other formatting syntax are deliberately not inserted.
 */
export const txtCodec: DocumentCodec = {
  decode(text: string): DecodedDocument {
    const lines = splitFileLines(normalizeExternalText(text, 'The text file'));
    return { document: createDocumentFromLines(lines), warnings: [] };
  },

  encode(document: PMNode): EncodedDocument {
    const text = projectDocument(document);
    return {
      text: text.length > 0 ? `${text}\n` : '',
      loss: detectFormattingLoss(document, 'txt'),
    };
  },
};
