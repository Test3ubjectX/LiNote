import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { markdownCodec } from './markdown';
import { UTF8_BOM, normalizeExternalText } from './text';
import { DocumentFormatError, projectDocument } from '../model/document';

/**
 * Import is a trust boundary: arbitrary file content must either decode into a
 * canonical document or be rejected with `DocumentFormatError`. It must never
 * throw an unexpected error, hang on nesting, or change on re-encode.
 */
describe('external text normalisation properties', () => {
  it('is idempotent and removes BOM and carriage returns', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        let normalized: string;
        try {
          normalized = normalizeExternalText(text, 'The file');
        } catch (error) {
          expect(error).toBeInstanceOf(DocumentFormatError);
          return;
        }
        expect(normalized).not.toContain('\r');
        expect(normalized.startsWith(UTF8_BOM)).toBe(false);
        expect(normalizeExternalText(normalized, 'The file')).toBe(normalized);
      }),
      { numRuns: 200 },
    );
  });

  it('strips exactly one leading byte-order mark', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const safe = [...text]
          .filter((character) => {
            const code = character.codePointAt(0) ?? 0;
            return code >= 0x20 || character === '\n' || character === '\t';
          })
          .join('');
        expect(normalizeExternalText(`${UTF8_BOM}${safe}`, 'The file')).toBe(
          normalizeExternalText(safe, 'The file'),
        );
      }),
      { numRuns: 120 },
    );
  });
});

describe('markdown import properties', () => {
  const markdownArb = fc.oneof(
    fc.string({ maxLength: 400 }),
    fc.stringMatching(/^[#>*\- ]{0,40}[a-zA-Z0-9 \n#>*_`[\]()!-]{0,300}$/),
  );

  it('decodes arbitrary input or rejects it with a format error', () => {
    fc.assert(
      fc.property(markdownArb, (text) => {
        try {
          const decoded = markdownCodec.decode(text);
          expect(decoded.document.type.name).toBe('doc');
        } catch (error) {
          expect(error).toBeInstanceOf(DocumentFormatError);
        }
      }),
      { numRuns: 150 },
    );
  });

  it('produces a stable projection when re-encoded and decoded again', () => {
    fc.assert(
      fc.property(markdownArb, (text) => {
        let decoded;
        try {
          decoded = markdownCodec.decode(text);
        } catch {
          return;
        }
        const encoded = markdownCodec.encode(decoded.document);
        const redecoded = markdownCodec.decode(encoded.text);
        expect(projectDocument(redecoded.document)).toBe(projectDocument(decoded.document));
        expect(markdownCodec.encode(redecoded.document).text).toBe(encoded.text);
      }),
      { numRuns: 120 },
    );
  });

  it('never turns an unsafe link scheme into a link mark', () => {
    const unsafe = [
      '[x](javascript:alert(1))',
      '<javascript:alert(1)>',
      '[x](data:text/html,evil)',
      '[x](file:///etc/passwd)',
      '[a]: vbscript:msgbox(1)\n\n[a]',
    ];
    for (const text of unsafe) {
      expect(() => markdownCodec.decode(text)).toThrow(DocumentFormatError);
    }
  });
});
