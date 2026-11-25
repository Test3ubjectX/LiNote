import type { Node as PMNode } from 'prosemirror-model';

export interface SearchOptions {
  readonly caseSensitive: boolean;
  readonly wholeWord: boolean;
}

export interface TextMatch {
  readonly start: number;
  readonly end: number;
}

export interface RichSearchMatch extends TextMatch {
  readonly from: number;
  readonly to: number;
}

const WORD_CHARACTER = /[\p{L}\p{N}\p{M}_]/u;

function isWordCharacterAt(text: string, index: number): boolean {
  if (index < 0 || index >= text.length) return false;
  const codePoint = text.codePointAt(index);
  if (codePoint === undefined) return false;
  return WORD_CHARACTER.test(String.fromCodePoint(codePoint));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Literal text search. Case-insensitive is the default and uses a Unicode-aware
 * regular expression so original offsets are preserved. Whole-word matching
 * checks Unicode letters/numbers/underscore on both sides.
 */
export function findMatches(text: string, query: string, options: SearchOptions): TextMatch[] {
  if (!query) return [];
  const flags = options.caseSensitive ? 'gu' : 'giu';
  const pattern = new RegExp(escapeRegExp(query), flags);
  const matches: TextMatch[] = [];
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (options.wholeWord) {
      if (isWordCharacterAt(text, start - 1) || isWordCharacterAt(text, end)) continue;
    }
    matches.push({ start, end });
  }
  return matches;
}

/** Maps per-block text matches to absolute ProseMirror positions. */
export function findRichMatches(
  document: PMNode,
  query: string,
  options: SearchOptions,
): RichSearchMatch[] {
  if (!query) return [];
  const matches: RichSearchMatch[] = [];
  document.descendants((node, position) => {
    if (!node.isTextblock) return true;
    const blockText = node.textContent;
    for (const match of findMatches(blockText, query, options)) {
      matches.push({
        start: match.start,
        end: match.end,
        from: position + 1 + match.start,
        to: position + 1 + match.end,
      });
    }
    return false;
  });
  return matches;
}

/** Document text suitable for spell checking; linked text is not checked. */
export function collectSpellText(document: PMNode): string {
  const parts: string[] = [];
  document.descendants((node) => {
    if (node.isTextblock) {
      parts.push('\n');
      return true;
    }
    if (!node.isText || !node.text) return true;
    if (node.marks.some((mark) => mark.type.name === 'link')) return false;
    parts.push(node.text);
    return false;
  });
  return parts.join('');
}

/** Ranges in a plain-text draft that should show a spell error. */
export function spellRangesForWords(text: string, words: ReadonlySet<string>): TextMatch[] {
  if (words.size === 0) return [];
  return spellWordRanges(text).filter((range) =>
    words.has(text.slice(range.start, range.end).toLocaleLowerCase()),
  );
}

/** Word bounds around an offset, used by spell checking and its context menu. */
export function wordRangeAt(text: string, offset: number): TextMatch | null {
  if (offset < 0 || offset > text.length) return null;
  const isWord = (index: number) =>
    index >= 0 && index < text.length && /[\p{L}\p{M}'’]/u.test(text.charAt(index));
  let start = offset;
  while (start > 0 && isWord(start - 1)) start -= 1;
  let end = offset;
  while (end < text.length && isWord(end)) end += 1;
  return start < end ? { start, end } : null;
}

const URL_OR_EMAIL = /\b(?:https?:\/\/|www\.)\S+|\S+@\S+/giu;
const SPELL_WORD = /[\p{L}\p{M}][\p{L}\p{M}'’]*/gu;

/** Word ranges in one text segment, without URL/email pre-filtering. */
export function spellWordRanges(text: string): TextMatch[] {
  const ranges: TextMatch[] = [];
  for (const match of text.matchAll(SPELL_WORD)) {
    const start = match.index ?? 0;
    ranges.push({ start, end: start + match[0].length });
  }
  return ranges;
}

/**
 * Unique spell-check candidates. URLs, emails, link-only text, numbers, and
 * all-uppercase acronyms are excluded to reduce noise. The caller sends only
 * these words to the local dictionary.
 */
export function extractSpellWords(text: string): string[] {
  const withoutLinks = text.replace(URL_OR_EMAIL, ' ');
  const words = new Set<string>();
  for (const range of spellWordRanges(withoutLinks)) {
    const word = withoutLinks.slice(range.start, range.end);
    if (word.length < 2) continue;
    if (word === word.toUpperCase() && word.length > 3) continue;
    words.add(word);
  }
  return [...words];
}

export function applyReplacements(
  text: string,
  matches: readonly TextMatch[],
  replacement: string,
): string {
  if (matches.length === 0) return text;
  let result = '';
  let cursor = 0;
  for (const match of matches) {
    if (match.start < cursor) continue;
    result += text.slice(cursor, match.start);
    result += replacement;
    cursor = match.end;
  }
  result += text.slice(cursor);
  return result;
}
