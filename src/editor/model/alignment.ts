/**
 * Character alignment used by plain-mode reconciliation.
 *
 * The result maps every UTF-16 code unit of `next` to its source index in
 * `previous`, or -1 when the character is new. Distances are measured in UTF-16
 * code units because that is what JavaScript strings and ProseMirror positions use;
 * surrogate pairs therefore stay aligned atomically in practice (a lone surrogate
 * can only be produced by extremely unusual edits).
 */

/** Above this many LCS cells the middle section is treated as a replacement. */
export const MAX_ALIGNMENT_CELLS = 1_000_000;

export interface CharacterAlignment {
  /** Source index for each new character, or -1 for inserted text. */
  readonly sourceIndex: Int32Array;
  /** True when the middle section exceeded the LCS budget and was not aligned. */
  readonly degraded: boolean;
}

export interface LinePair {
  readonly oldIndex: number;
  readonly newIndex: number;
}

/** Above this many LCS cells unchanged sequences are anchored only by prefix/suffix. */
export const MAX_SEQUENCE_ALIGNMENT_CELLS = 250_000;

/**
 * Anchors sequences (lines, or tokens inside a changed line region) that are
 * byte-for-byte unchanged.
 *
 * Anchoring before character alignment is what keeps reconciliation predictable:
 * inserting text cannot make its characters match unrelated characters elsewhere,
 * which would otherwise scatter the inserted run and attach the wrong marks.
 */
export function alignSequences(previous: readonly string[], next: readonly string[]): LinePair[] {
  const pairs: LinePair[] = [];
  const limit = Math.min(previous.length, next.length);

  let prefix = 0;
  while (prefix < limit && previous[prefix] === next[prefix]) {
    pairs.push({ oldIndex: prefix, newIndex: prefix });
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < limit - prefix &&
    previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const suffixPairs: LinePair[] = [];
  for (let offset = 0; offset < suffix; offset += 1) {
    suffixPairs.push({
      oldIndex: previous.length - suffix + offset,
      newIndex: next.length - suffix + offset,
    });
  }

  const oldStart = prefix;
  const oldEnd = previous.length - suffix;
  const newStart = prefix;
  const newEnd = next.length - suffix;
  const oldLength = oldEnd - oldStart;
  const newLength = newEnd - newStart;

  if (oldLength > 0 && newLength > 0 && oldLength * newLength <= MAX_SEQUENCE_ALIGNMENT_CELLS) {
    const columns = newLength + 1;
    const table = new Int32Array((oldLength + 1) * columns);
    for (let oldOffset = oldLength - 1; oldOffset >= 0; oldOffset -= 1) {
      for (let newOffset = newLength - 1; newOffset >= 0; newOffset -= 1) {
        const cell = oldOffset * columns + newOffset;
        if (previous[oldStart + oldOffset] === next[newStart + newOffset]) {
          table[cell] = (table[(oldOffset + 1) * columns + newOffset + 1] ?? 0) + 1;
        } else {
          const skipOld = table[(oldOffset + 1) * columns + newOffset] ?? 0;
          const skipNew = table[oldOffset * columns + newOffset + 1] ?? 0;
          table[cell] = Math.max(skipOld, skipNew);
        }
      }
    }

    let oldOffset = 0;
    let newOffset = 0;
    while (oldOffset < oldLength && newOffset < newLength) {
      if (previous[oldStart + oldOffset] === next[newStart + newOffset]) {
        pairs.push({ oldIndex: oldStart + oldOffset, newIndex: newStart + newOffset });
        oldOffset += 1;
        newOffset += 1;
      } else {
        const skipOld = table[(oldOffset + 1) * columns + newOffset] ?? 0;
        const skipNew = table[oldOffset * columns + newOffset + 1] ?? 0;
        if (skipOld >= skipNew) oldOffset += 1;
        else newOffset += 1;
      }
    }
  }

  pairs.push(...suffixPairs);
  return pairs;
}

export function alignCharacters(previous: string, next: string): CharacterAlignment {
  const sourceIndex = new Int32Array(next.length).fill(-1);

  let prefix = 0;
  const maxPrefix = Math.min(previous.length, next.length);
  while (prefix < maxPrefix && previous.charCodeAt(prefix) === next.charCodeAt(prefix)) {
    sourceIndex[prefix] = prefix;
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < maxPrefix - prefix &&
    previous.charCodeAt(previous.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
  ) {
    suffix += 1;
  }
  for (let offset = 0; offset < suffix; offset += 1) {
    const nextIndex = next.length - suffix + offset;
    sourceIndex[nextIndex] = previous.length - suffix + offset;
  }

  const oldMiddleLength = previous.length - prefix - suffix;
  const newMiddleLength = next.length - prefix - suffix;
  if (oldMiddleLength === 0 || newMiddleLength === 0) {
    return { sourceIndex, degraded: false };
  }

  // A full LCS table gives stable, explainable alignments but is quadratic. The
  // product cap keeps pathological documents from blocking the UI thread; past it
  // we keep only the common prefix/suffix and treat the middle as replaced.
  if (oldMiddleLength * newMiddleLength > MAX_ALIGNMENT_CELLS) {
    return { sourceIndex, degraded: true };
  }

  const columns = newMiddleLength + 1;
  const table = new Int32Array((oldMiddleLength + 1) * columns);
  for (let oldOffset = oldMiddleLength - 1; oldOffset >= 0; oldOffset -= 1) {
    for (let newOffset = newMiddleLength - 1; newOffset >= 0; newOffset -= 1) {
      const cell = oldOffset * columns + newOffset;
      if (previous.charCodeAt(prefix + oldOffset) === next.charCodeAt(prefix + newOffset)) {
        table[cell] = (table[(oldOffset + 1) * columns + newOffset + 1] ?? 0) + 1;
      } else {
        const skipOld = table[(oldOffset + 1) * columns + newOffset] ?? 0;
        const skipNew = table[oldOffset * columns + newOffset + 1] ?? 0;
        table[cell] = Math.max(skipOld, skipNew);
      }
    }
  }

  let oldOffset = 0;
  let newOffset = 0;
  while (oldOffset < oldMiddleLength && newOffset < newMiddleLength) {
    if (previous.charCodeAt(prefix + oldOffset) === next.charCodeAt(prefix + newOffset)) {
      sourceIndex[prefix + newOffset] = prefix + oldOffset;
      oldOffset += 1;
      newOffset += 1;
    } else {
      const skipOld = table[(oldOffset + 1) * columns + newOffset] ?? 0;
      const skipNew = table[oldOffset * columns + newOffset + 1] ?? 0;
      // Deterministic tie-break: consume the old character first.
      if (skipOld >= skipNew) oldOffset += 1;
      else newOffset += 1;
    }
  }

  return { sourceIndex, degraded: false };
}
