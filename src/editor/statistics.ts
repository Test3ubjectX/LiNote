import type { Node as PMNode } from 'prosemirror-model';

/** 1-based line/column in Unicode code points. */
export interface LineColumn {
  readonly line: number;
  readonly column: number;
}

export interface DocumentStatistics extends LineColumn {
  readonly words: number;
  readonly characters: number;
}

const WORD_PATTERN = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

function codePointLength(value: string): number {
  return Array.from(value).length;
}

/** Counts words as runs containing at least one Unicode letter or number. */
export function countWords(text: string): number {
  return Array.from(text.matchAll(WORD_PATTERN)).length;
}

/** Counts user-perceived characters (Unicode code points), including spaces and newlines. */
export function countCharacters(text: string): number {
  return codePointLength(text);
}

export function offsetToLineColumn(text: string, offset: number): LineColumn {
  const bounded = Math.min(Math.max(offset, 0), text.length);
  let line = 1;
  let lineStart = 0;
  for (let index = 0; index < bounded; index += 1) {
    if (text.charAt(index) === '\n') {
      line += 1;
      lineStart = index + 1;
    }
  }
  return { line, column: codePointLength(text.slice(lineStart, bounded)) + 1 };
}

export function lineColumnToOffset(text: string, line: number, column: number): number {
  const targetLine = Math.max(1, Math.trunc(line));
  const targetColumn = Math.max(1, Math.trunc(column));

  let currentLine = 1;
  let lineStart = 0;
  for (let index = 0; index <= text.length; index += 1) {
    if (index === text.length || text.charAt(index) === '\n') {
      if (currentLine === targetLine) {
        const lineText = text.slice(lineStart, index);
        const characters = Array.from(lineText);
        const prefix = characters.slice(0, targetColumn - 1).join('');
        return lineStart + prefix.length;
      }
      currentLine += 1;
      lineStart = index + 1;
    }
  }

  return text.length;
}

interface TextBlockRange {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** ProseMirror positions of every editable text block, in document order. */
export function textBlockRanges(document: PMNode): TextBlockRange[] {
  const ranges: TextBlockRange[] = [];
  document.descendants((node, position) => {
    if (!node.isTextblock) return;
    ranges.push({
      start: position + 1,
      end: position + node.nodeSize - 1,
      text: node.textContent,
    });
  });
  return ranges;
}

/**
 * Maps a ProseMirror position to a 1-based line/column. A line corresponds to a
 * text block (paragraph, heading, or list-item paragraph), not a soft-wrapped row.
 */
export function lineColumnAtPosition(document: PMNode, position: number): LineColumn {
  const ranges = textBlockRanges(document);
  if (ranges.length === 0) return { line: 1, column: 1 };

  const bounded = Math.min(Math.max(position, 0), document.content.size);
  for (let index = 0; index < ranges.length; index += 1) {
    const range = ranges[index];
    if (!range) continue;
    if (bounded <= range.end || index === ranges.length - 1) {
      const within = Math.min(Math.max(bounded - range.start, 0), range.text.length);
      return {
        line: index + 1,
        column: codePointLength(range.text.slice(0, within)) + 1,
      };
    }
  }

  const last = ranges[ranges.length - 1];
  return {
    line: ranges.length,
    column: codePointLength(last?.text ?? '') + 1,
  };
}

/** Converts a projection line/column back to a ProseMirror position. */
export function positionAtLineColumn(document: PMNode, line: number, column: number): number {
  const ranges = textBlockRanges(document);
  if (ranges.length === 0) return 0;

  const index = Math.min(Math.max(Math.trunc(line) - 1, 0), ranges.length - 1);
  const range = ranges[index];
  if (!range) return 0;

  const characters = Array.from(range.text);
  const prefix = characters.slice(0, Math.max(0, Math.trunc(column) - 1)).join('');
  return Math.min(range.start + prefix.length, range.end);
}

export function computeDocumentStatistics(text: string, caretOffset: number): DocumentStatistics {
  const { line, column } = offsetToLineColumn(text, caretOffset);
  return {
    line,
    column,
    words: countWords(text),
    characters: countCharacters(text),
  };
}
