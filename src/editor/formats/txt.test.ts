import { describe, expect, it } from 'vitest';
import {
  createDocumentFromLines,
  documentFromBlocks,
  projectDocument,
  type FlatBlock,
} from '../model/document';
import { detectFormattingLoss } from './loss';
import { txtCodec } from './txt';

function paragraph(text: string): FlatBlock {
  return {
    descriptor: { kind: 'paragraph', align: 'left' },
    runs: text.length > 0 ? [{ text, marks: [] }] : [],
  };
}

function decode(text: string): string {
  return projectDocument(txtCodec.decode(text).document);
}

describe('TXT codec', () => {
  it('imports an empty file as one empty paragraph', () => {
    expect(decode('')).toBe('');
    expect(txtCodec.decode('').document.childCount).toBe(1);
  });

  it('strips a UTF-8 BOM and normalizes CRLF/CR line endings', () => {
    expect(decode('\uFEFFone\r\ntwo\rthree\nfour')).toBe('one\ntwo\nthree\nfour');
  });

  it('preserves interior blank lines and ignores the final newline', () => {
    expect(decode('one\n\nthree\n')).toBe('one\n\nthree');
    expect(decode('\n')).toBe('');
    expect(decode('\n\n')).toBe('\n');
  });

  it('preserves Unicode text exactly', () => {
    const text = 'Grüße, 日本語, 🚀 — café';
    expect(decode(text)).toBe(text);
  });

  it('exports the plain projection with LF line endings and no markers', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'heading', level: 1, align: 'left' },
        runs: [{ text: 'My Notes', marks: [] }],
      },
      paragraph('Important information'),
      {
        descriptor: { kind: 'list_item', listType: 'bullet', align: 'left' },
        runs: [{ text: 'First item', marks: [{ type: 'bold', attrs: {} }] }],
      },
      {
        descriptor: { kind: 'list_item', listType: 'bullet', align: 'left' },
        runs: [{ text: 'Second item', marks: [] }],
      },
    ]);

    const encoded = txtCodec.encode(document);
    expect(encoded.text).toBe('My Notes\nImportant information\nFirst item\nSecond item\n');
    expect(encoded.text).not.toContain('**');
    expect(encoded.text).not.toContain('#');
  });

  it('reports formatting loss for rich structure but not for plain text', () => {
    const formatted = documentFromBlocks([
      {
        descriptor: { kind: 'heading', level: 2, align: 'left' },
        runs: [{ text: 'Title', marks: [] }],
      },
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [{ text: 'Bold', marks: [{ type: 'bold', attrs: {} }] }],
      },
    ]);
    const loss = detectFormattingLoss(formatted, 'txt');
    expect(loss.hasLoss).toBe(true);
    expect(loss.features).toEqual(['Bold', 'Headings']);

    const plain = createDocumentFromLines(['Just text']);
    expect(detectFormattingLoss(plain, 'txt').hasLoss).toBe(false);
    expect(txtCodec.encode(plain).loss.hasLoss).toBe(false);
  });

  it('rejects control characters instead of corrupting them silently', () => {
    expect(() => txtCodec.decode('bad\u0000text')).toThrow(/control characters/);
    expect(() => txtCodec.decode('bad\u0001text')).toThrow(/control characters/);
  });

  it('round-trips large text without alteration', () => {
    const lines = Array.from({ length: 2_000 }, (_, index) => `Line ${index + 1}`);
    const document = createDocumentFromLines(lines);
    const encoded = txtCodec.encode(document);
    expect(decode(encoded.text)).toBe(lines.join('\n'));
  });

  it('keeps rich canonical content unchanged when exporting TXT', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [
          { text: 'bold', marks: [{ type: 'bold', attrs: {} }] },
          {
            text: ' coloured',
            marks: [{ type: 'text_color', attrs: { color: '#123456' } }],
          },
        ],
      },
    ]);
    const before = projectDocument(document);
    txtCodec.encode(document);
    expect(projectDocument(document)).toBe(before);
  });
});
