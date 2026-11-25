import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyReplacements, extractSpellWords, findMatches, wordRangeAt } from './search';
import type { SearchOptions } from './search';

/**
 * Search is the one place where user text is turned into regular expressions, so
 * it gets property coverage: arbitrary text and queries must never produce an
 * out-of-range, overlapping, or inexact match.
 */

const textArb = fc.string({ maxLength: 200 });
const queryArb = fc.string({ minLength: 1, maxLength: 8 });
const optionsArb: fc.Arbitrary<SearchOptions> = fc.record({
  caseSensitive: fc.boolean(),
  wholeWord: fc.boolean(),
});

const WORD_CHARACTER = /[\p{L}\p{N}\p{M}_]/u;

describe('search properties', () => {
  it('returns ordered, non-overlapping matches that reproduce the query', () => {
    fc.assert(
      fc.property(textArb, queryArb, optionsArb, (text, query, options) => {
        const matches = findMatches(text, query, options);
        let previousEnd = 0;
        for (const match of matches) {
          expect(match.start).toBeGreaterThanOrEqual(previousEnd);
          expect(match.end).toBeGreaterThan(match.start);
          expect(match.end).toBeLessThanOrEqual(text.length);
          const slice = text.slice(match.start, match.end);
          if (options.caseSensitive) {
            expect(slice).toBe(query);
          } else {
            expect(slice.toLocaleLowerCase()).toBe(query.toLocaleLowerCase());
          }
          previousEnd = match.end;
        }
      }),
      { numRuns: 250 },
    );
  });

  it('honours whole-word boundaries on both sides', () => {
    fc.assert(
      fc.property(textArb, queryArb, (text, query) => {
        const matches = findMatches(text, query, { caseSensitive: false, wholeWord: true });
        for (const match of matches) {
          const before = text.slice(Math.max(0, match.start - 1), match.start);
          const after = text.slice(match.end, match.end + 1);
          expect(WORD_CHARACTER.test(before)).toBe(false);
          expect(WORD_CHARACTER.test(after)).toBe(false);
        }
      }),
      { numRuns: 250 },
    );
  });

  it('leaves no match behind when every match is replaced with a sentinel', () => {
    const queryArb = fc
      .string({ minLength: 1, maxLength: 6 })
      .filter((query) => !query.includes('§') && query.trim().length > 0);
    fc.assert(
      fc.property(textArb, queryArb, (text, query) => {
        const options: SearchOptions = { caseSensitive: false, wholeWord: false };
        const matches = findMatches(text, query, options);
        const replaced = applyReplacements(text, matches, '§');
        expect(findMatches(replaced, query, options)).toHaveLength(0);
      }),
      { numRuns: 250 },
    );
  });

  it('rejects offsets outside a word without throwing', () => {
    fc.assert(
      fc.property(textArb, fc.nat(400), (text, offset) => {
        const range = wordRangeAt(text, offset);
        if (range) {
          expect(range.start).toBeGreaterThanOrEqual(0);
          expect(range.end).toBeLessThanOrEqual(text.length);
          expect(range.end).toBeGreaterThan(range.start);
        } else {
          expect(range).toBeNull();
        }
      }),
      { numRuns: 200 },
    );
  });

  it('extracts unique spell words and never a URL or email fragment', () => {
    const words = extractSpellWords(
      'Visit https://example.com/path or mail user@example.com and see naïve wrld 123 NASA',
    );
    expect(new Set(words).size).toBe(words.length);
    for (const word of words) {
      expect(word.length).toBeGreaterThanOrEqual(2);
      expect(word.toLowerCase()).not.toContain('http');
      expect(word).not.toContain('@');
      expect(word).not.toContain('/');
    }
    expect(words).toContain('naïve');
    expect(words).toContain('wrld');
    expect(words).not.toContain('NASA');
  });
});
