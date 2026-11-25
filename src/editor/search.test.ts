import { describe, expect, it } from 'vitest';
import { documentFromBlocks } from './model/document';
import {
  applyReplacements,
  collectSpellText,
  extractSpellWords,
  findMatches,
  findRichMatches,
  wordRangeAt,
} from './search';

const insensitive = { caseSensitive: false, wholeWord: false };
const sensitive = { caseSensitive: true, wholeWord: false };

describe('text search', () => {
  it('finds all matches case-insensitively by default', () => {
    expect(findMatches('Note note NOTE', 'note', insensitive)).toEqual([
      { start: 0, end: 4 },
      { start: 5, end: 9 },
      { start: 10, end: 14 },
    ]);
    expect(findMatches('Note note NOTE', 'note', sensitive)).toEqual([{ start: 5, end: 9 }]);
  });

  it('supports whole-word matching with Unicode word boundaries', () => {
    expect(
      findMatches('cat scatter cat.', 'cat', { caseSensitive: false, wholeWord: true }),
    ).toEqual([
      { start: 0, end: 3 },
      { start: 12, end: 15 },
    ]);
    expect(
      findMatches('naïve naïve', 'naïve', { caseSensitive: false, wholeWord: true }),
    ).toHaveLength(2);
    expect(
      findMatches('日本 日本語 日本', '日本', { caseSensitive: false, wholeWord: true }),
    ).toHaveLength(2);
  });

  it('treats punctuation and regular-expression characters literally', () => {
    expect(findMatches('a.b a.b axb', 'a.b', insensitive)).toEqual([
      { start: 0, end: 3 },
      { start: 4, end: 7 },
    ]);
    expect(findMatches('price $5 (net) [x]', '$5 (net)', insensitive)).toEqual([
      { start: 6, end: 14 },
    ]);
  });

  it('handles empty and repeated searches without looping', () => {
    expect(findMatches('abc', '', insensitive)).toEqual([]);
    expect(findMatches('aaaa', 'aa', insensitive)).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 4 },
    ]);
  });

  it('searches across line breaks in plain text', () => {
    expect(findMatches('one\ntwo\nthree', 'one\ntwo', insensitive)).toEqual([{ start: 0, end: 7 }]);
  });

  it('maps rich block matches to ProseMirror positions', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [{ text: 'alpha beta', marks: [] }],
      },
      {
        descriptor: { kind: 'heading', level: 2, align: 'left' },
        runs: [{ text: 'beta', marks: [] }],
      },
    ]);
    const matches = findRichMatches(document, 'beta', insensitive);
    expect(matches).toHaveLength(2);
    expect(document.textBetween(matches[0]?.from ?? 0, matches[0]?.to ?? 0)).toBe('beta');
    expect(document.textBetween(matches[1]?.from ?? 0, matches[1]?.to ?? 0)).toBe('beta');
  });

  it('applies replacements without disturbing text outside matches', () => {
    const text = 'one two one three';
    const matches = findMatches(text, 'one', insensitive);
    expect(applyReplacements(text, matches, '1')).toBe('1 two 1 three');
    expect(applyReplacements(text, [], 'x')).toBe(text);
  });

  it('extracts spell candidates while ignoring URLs, emails, and acronyms', () => {
    const words = extractSpellWords(
      'Hello wrld https://example.com/path user@example.com NASA naïve 123',
    );
    expect(words).toContain('Hello');
    expect(words).toContain('wrld');
    expect(words).toContain('naïve');
    expect(words).not.toContain('example');
    expect(words).not.toContain('NASA');
  });

  it('keeps words split by formatting in spell text but skips links', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [
          { text: 'hel', marks: [{ type: 'bold', attrs: {} }] },
          { text: 'lo ', marks: [] },
          {
            text: 'linked',
            marks: [{ type: 'link', attrs: { href: 'https://example.com/' } }],
          },
          { text: ' wrld', marks: [] },
        ],
      },
    ]);
    const text = collectSpellText(document);
    expect(text).toContain('hello');
    expect(text).not.toContain('linked');
    expect(text).toContain('wrld');
  });

  it('finds word bounds around a context-menu offset', () => {
    expect(wordRangeAt('hello wrld!', 7)).toEqual({ start: 6, end: 10 });
    expect(wordRangeAt('hello wrld!', 11)).toBeNull();
    expect(wordRangeAt('  ', 1)).toBeNull();
  });
});
