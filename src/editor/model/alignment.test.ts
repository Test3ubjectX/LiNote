import { describe, expect, it } from 'vitest';
import { alignCharacters, alignSequences, MAX_ALIGNMENT_CELLS } from './alignment';

describe('character alignment', () => {
  it('maps identical text one-to-one', () => {
    const alignment = alignCharacters('hello', 'hello');
    expect(Array.from(alignment.sourceIndex)).toEqual([0, 1, 2, 3, 4]);
    expect(alignment.degraded).toBe(false);
  });

  it('maps an insertion to -1 without disturbing later characters', () => {
    const alignment = alignCharacters('abcd', 'abXcd');
    expect(Array.from(alignment.sourceIndex)).toEqual([0, 1, -1, 2, 3]);
  });

  it('maps a deletion by skipping the removed source character', () => {
    const alignment = alignCharacters('abXcd', 'abcd');
    expect(Array.from(alignment.sourceIndex)).toEqual([0, 1, 3, 4]);
  });

  it('maps a replacement deterministically', () => {
    const alignment = alignCharacters('cat', 'cut');
    // The tie-break consumes old characters first, so the common trailing "t" wins.
    expect(Array.from(alignment.sourceIndex)).toEqual([0, -1, 2]);
  });

  it('reports degraded alignment past the quadratic budget', () => {
    const size = Math.ceil(Math.sqrt(MAX_ALIGNMENT_CELLS)) + 50;
    const previous = 'a'.repeat(size);
    const next = 'b'.repeat(size);
    const alignment = alignCharacters(previous, next);

    expect(alignment.degraded).toBe(true);
    expect(Array.from(alignment.sourceIndex).every((value) => value === -1)).toBe(true);
  });
});

describe('sequence alignment', () => {
  it('anchors unchanged lines around an inserted line', () => {
    const pairs = alignSequences(['a', 'b', 'c'], ['a', 'x', 'b', 'c']);
    expect(pairs).toEqual([
      { oldIndex: 0, newIndex: 0 },
      { oldIndex: 1, newIndex: 2 },
      { oldIndex: 2, newIndex: 3 },
    ]);
  });

  it('anchors unchanged tokens around a changed token', () => {
    const pairs = alignSequences(['The', ' ', 'note'], ['The', ' ', 'long', ' ', 'note']);
    expect(pairs).toEqual([
      { oldIndex: 0, newIndex: 0 },
      { oldIndex: 1, newIndex: 1 },
      { oldIndex: 2, newIndex: 4 },
    ]);
  });

  it('returns no anchors for completely different sequences', () => {
    expect(alignSequences(['a'], ['b'])).toEqual([]);
  });
});
