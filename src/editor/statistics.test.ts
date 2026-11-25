import { describe, expect, it } from 'vitest';
import { linoteSchema } from './model/schema';
import {
  computeDocumentStatistics,
  countCharacters,
  countWords,
  lineColumnAtPosition,
  lineColumnToOffset,
  offsetToLineColumn,
  positionAtLineColumn,
  textBlockRanges,
} from './statistics';

function paragraph(text: string) {
  const type = linoteSchema.nodes['paragraph'];
  if (!type) throw new Error('schema');
  return type.create(null, text ? linoteSchema.text(text) : undefined);
}

function documentOf(...blocks: ReturnType<typeof paragraph>[]) {
  const type = linoteSchema.nodes['doc'];
  if (!type) throw new Error('schema');
  return type.create(null, blocks);
}

describe('document statistics', () => {
  it('counts words predictably across punctuation and Unicode', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('Hello, world!')).toBe(2);
    expect(countWords("Don't stop")).toBe(2);
    expect(countWords('well-known fact')).toBe(3);
    expect(countWords('one  two\nthree')).toBe(3);
    expect(countWords('123 456')).toBe(2);
    expect(countWords('😀 ✅')).toBe(0);
    expect(countWords('café naïve')).toBe(2);
  });

  it('counts Unicode code points including spaces and newlines', () => {
    expect(countCharacters('a😀b')).toBe(3);
    expect(countCharacters('a b\nc')).toBe(5);
    expect(countCharacters('')).toBe(0);
  });

  it('maps offsets to 1-based line and column', () => {
    const text = 'alpha\nbéta\n😀x';
    expect(offsetToLineColumn(text, 0)).toEqual({ line: 1, column: 1 });
    expect(offsetToLineColumn(text, 5)).toEqual({ line: 1, column: 6 });
    expect(offsetToLineColumn(text, 6)).toEqual({ line: 2, column: 1 });
    expect(offsetToLineColumn(text, 11)).toEqual({ line: 3, column: 1 });
    expect(offsetToLineColumn(text, 13)).toEqual({ line: 3, column: 2 });
    expect(offsetToLineColumn(text, 14)).toEqual({ line: 3, column: 3 });
  });

  it('round-trips line/column to offsets', () => {
    const text = 'one\ntwo\nthree';
    for (let offset = 0; offset <= text.length; offset += 1) {
      const { line, column } = offsetToLineColumn(text, offset);
      expect(lineColumnToOffset(text, line, column)).toBe(offset);
    }
  });

  it('maps ProseMirror positions to text-block lines', () => {
    const document = documentOf(paragraph('first'), paragraph('second'), paragraph('a😀b'));
    const ranges = textBlockRanges(document);
    expect(ranges).toHaveLength(3);

    const first = ranges[0];
    const second = ranges[1];
    const third = ranges[2];
    expect(first && lineColumnAtPosition(document, first.start)).toEqual({ line: 1, column: 1 });
    expect(first && lineColumnAtPosition(document, first.start + 5)).toEqual({
      line: 1,
      column: 6,
    });
    expect(second && lineColumnAtPosition(document, second.start)).toEqual({
      line: 2,
      column: 1,
    });
    expect(third && lineColumnAtPosition(document, third.start + 3)).toEqual({
      line: 3,
      column: 3,
    });
  });

  it('maps line/column back to ProseMirror positions', () => {
    const document = documentOf(paragraph('first'), paragraph('second'), paragraph('a😀b'));
    const ranges = textBlockRanges(document);

    expect(positionAtLineColumn(document, 1, 1)).toBe(ranges[0]?.start);
    expect(positionAtLineColumn(document, 2, 3)).toBe((ranges[1]?.start ?? 0) + 2);
    expect(positionAtLineColumn(document, 3, 3)).toBe((ranges[2]?.start ?? 0) + 3);
    expect(positionAtLineColumn(document, 99, 99)).toBe(ranges[2]?.end);
  });

  it('computes the complete statistics payload', () => {
    const text = 'Hello world\nSecond line';
    expect(computeDocumentStatistics(text, 6)).toEqual({
      line: 1,
      column: 7,
      words: 4,
      characters: 23,
    });
  });

  it('handles an empty document', () => {
    const document = documentOf(paragraph(''));
    expect(lineColumnAtPosition(document, 1)).toEqual({ line: 1, column: 1 });
    expect(positionAtLineColumn(document, 1, 1)).toBe(1);
    expect(computeDocumentStatistics('', 0)).toEqual({
      line: 1,
      column: 1,
      words: 0,
      characters: 0,
    });
  });
});
