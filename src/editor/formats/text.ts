import { DocumentFormatError } from '../model/document';

export const UTF8_BOM = '\uFEFF';

/**
 * Shared external-text normalisation: optional UTF-8 BOM, CRLF/CR to LF, and
 * rejection of control characters that would make the canonical JSON grow
 * unpredictably or hide content. Tabs and newlines remain valid.
 */
export function normalizeExternalText(text: string, label: string): string {
  if (typeof text !== 'string') {
    throw new DocumentFormatError(`${label} must be decoded as text`);
  }
  const withoutBom = text.startsWith(UTF8_BOM) ? text.slice(UTF8_BOM.length) : text;
  const normalized = withoutBom.replace(/\r\n?/g, '\n');
  for (const character of normalized) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20 && character !== '\n' && character !== '\t') {
      throw new DocumentFormatError(`${label} contains unsupported control characters`);
    }
  }
  return normalized;
}
