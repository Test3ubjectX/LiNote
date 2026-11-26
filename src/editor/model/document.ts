import { Mark, Node as PMNode } from 'prosemirror-model';
import { alignCharacters, alignSequences } from './alignment';
import { isSafeLinkHref } from './links';
import { linoteSchema } from './schema';
import {
  fontFamilyStack,
  isAlignment,
  isFontFamilyId,
  normalizeFontSize,
  normalizeHexColour,
  readableTextColour,
} from './textStyle';
import type { Alignment } from './textStyle';

/** JSON shape of a ProseMirror mark, kept as data so it can be persisted and compared. */
export interface MarkJson {
  readonly type: string;
  readonly attrs: Readonly<Record<string, unknown>>;
}

export type BlockDescriptor =
  | { readonly kind: 'paragraph'; readonly align: Alignment }
  | { readonly kind: 'heading'; readonly level: number; readonly align: Alignment }
  | {
      readonly kind: 'list_item';
      readonly listType: 'bullet' | 'ordered';
      readonly align: Alignment;
    };

export interface InlineRun {
  readonly text: string;
  readonly marks: readonly MarkJson[];
}

export interface FlatBlock {
  readonly descriptor: BlockDescriptor;
  readonly runs: readonly InlineRun[];
}

export interface PlainProjection {
  readonly text: string;
  readonly blocks: readonly FlatBlock[];
}

/**
 * Internal SQLite envelope identity. This is not a user-facing file format and
 * must not be offered as one; the value is kept for database compatibility.
 */
export const INTERNAL_DOCUMENT_FORMAT = 'linote-document';
export const INTERNAL_DOCUMENT_FORMAT_VERSION = 1;
export const DOCUMENT_SCHEMA_VERSION = 2;
/** Version 1 documents load with schema defaults for the added formatting attributes. */
export const SUPPORTED_SCHEMA_VERSIONS: readonly number[] = [1, 2];

export class DocumentFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocumentFormatError';
  }
}

function requireNodeType(name: string) {
  const type = linoteSchema.nodes[name];
  if (!type) throw new Error(`LiNote document schema is missing the "${name}" node`);
  return type;
}

const docType = requireNodeType('doc');
const paragraphType = requireNodeType('paragraph');
const headingType = requireNodeType('heading');
const bulletListType = requireNodeType('bullet_list');
const orderedListType = requireNodeType('ordered_list');
const listItemType = requireNodeType('list_item');

function blockAlignment(node: PMNode): Alignment {
  return isAlignment(node.attrs['align']) ? node.attrs['align'] : 'left';
}

function inlineRuns(node: PMNode): InlineRun[] {
  const runs: InlineRun[] = [];
  for (let index = 0; index < node.childCount; index += 1) {
    const child = node.child(index);
    if (!child.isText || child.text === undefined) {
      throw new DocumentFormatError(
        `Block "${node.type.name}" contains an unsupported inline node "${child.type.name}"`,
      );
    }
    if (child.text.includes('\n')) {
      throw new DocumentFormatError('Inline text must not contain literal newlines');
    }
    runs.push({
      text: child.text,
      // Mark.toJSON() omits `attrs` when the mark has none, while the projection
      // needs a consistent shape for comparison, so build the JSON explicitly.
      marks: child.marks.map((mark) => ({
        type: mark.type.name,
        attrs: mark.attrs as Readonly<Record<string, unknown>>,
      })),
    });
  }
  return runs;
}

/**
 * Flattens a canonical document into a sequence of leaf blocks.
 *
 * The order is document order. A list item's paragraphs become individual blocks,
 * which is what makes one plain-text line map to one editable block.
 */
export function flattenDocument(document: PMNode): FlatBlock[] {
  if (document.type !== docType) {
    throw new DocumentFormatError(
      `Expected a "${docType.name}" document, got "${document.type.name}"`,
    );
  }

  const blocks: FlatBlock[] = [];
  for (let index = 0; index < document.childCount; index += 1) {
    const node = document.child(index);
    const name = node.type.name;

    if (name === 'paragraph') {
      blocks.push({
        descriptor: { kind: 'paragraph', align: blockAlignment(node) },
        runs: inlineRuns(node),
      });
      continue;
    }

    if (name === 'heading') {
      const level = Number(node.attrs.level);
      if (!Number.isInteger(level) || level < 1 || level > 3) {
        throw new DocumentFormatError(`Unsupported heading level: ${String(node.attrs.level)}`);
      }
      blocks.push({
        descriptor: { kind: 'heading', level, align: blockAlignment(node) },
        runs: inlineRuns(node),
      });
      continue;
    }

    if (name === 'bullet_list' || name === 'ordered_list') {
      const listType = name === 'bullet_list' ? 'bullet' : 'ordered';
      for (let itemIndex = 0; itemIndex < node.childCount; itemIndex += 1) {
        const item = node.child(itemIndex);
        if (item.type !== listItemType) {
          throw new DocumentFormatError(`List "${name}" contains an unsupported child`);
        }
        for (let childIndex = 0; childIndex < item.childCount; childIndex += 1) {
          const paragraph = item.child(childIndex);
          if (paragraph.type !== paragraphType) {
            throw new DocumentFormatError(
              'Nested list content is not supported in the document schema',
            );
          }
          blocks.push({
            descriptor: { kind: 'list_item', listType, align: blockAlignment(paragraph) },
            runs: inlineRuns(paragraph),
          });
        }
      }
      continue;
    }

    throw new DocumentFormatError(`Unsupported top-level block "${name}"`);
  }

  return blocks;
}

/**
 * Builds the plain-text projection. Blocks are separated by a single "\n";
 * separators are not part of any block, so deleting one merges blocks and
 * inserting one splits a block.
 */
export function buildProjection(document: PMNode): PlainProjection {
  const blocks = flattenDocument(document);
  const characters: string[] = [];

  blocks.forEach((block, blockIndex) => {
    if (blockIndex > 0) characters.push('\n');
    for (const run of block.runs) {
      for (let offset = 0; offset < run.text.length; offset += 1) {
        characters.push(run.text.charAt(offset));
      }
    }
  });

  return { text: characters.join(''), blocks };
}

/** Read-only plain-text view. Never mutates or replaces the canonical document. */
export function projectDocument(document: PMNode): string {
  return buildProjection(document).text;
}

function markKey(mark: MarkJson): string {
  const attrs = mark.attrs ?? {};
  const serialized = Object.keys(attrs)
    .sort()
    .map((key) => `${key}=${JSON.stringify(attrs[key])}`)
    .join(',');
  return `${mark.type}(${serialized})`;
}

function sameMarks(left: readonly MarkJson[], right: readonly MarkJson[]): boolean {
  if (left.length !== right.length) return false;
  const leftKeys = left.map(markKey).sort();
  const rightKeys = right.map(markKey).sort();
  return leftKeys.every((key, index) => key === rightKeys[index]);
}

function toMarks(markJson: readonly MarkJson[]): Mark[] {
  return markJson.map((json) => Mark.fromJSON(linoteSchema, json));
}

function inlineNodes(runs: readonly InlineRun[]): PMNode[] {
  return runs
    .filter((run) => run.text.length > 0)
    .map((run) => linoteSchema.text(run.text, toMarks(run.marks)));
}

function buildDocument(blocks: readonly FlatBlock[]): PMNode {
  if (blocks.length === 0) {
    throw new DocumentFormatError('A document must contain at least one block');
  }

  const topLevel: PMNode[] = [];
  let index = 0;
  while (index < blocks.length) {
    const block = blocks[index];
    if (!block) throw new Error('Unexpected missing block while rebuilding the document');

    if (block.descriptor.kind === 'list_item') {
      const { listType } = block.descriptor;
      const items: PMNode[] = [];
      while (index < blocks.length) {
        const candidate = blocks[index];
        if (
          !candidate ||
          candidate.descriptor.kind !== 'list_item' ||
          candidate.descriptor.listType !== listType
        ) {
          break;
        }
        items.push(
          listItemType.create(
            null,
            paragraphType.create(
              { align: candidate.descriptor.align },
              inlineNodes(candidate.runs),
            ),
          ),
        );
        index += 1;
      }
      const listTypeNode = listType === 'bullet' ? bulletListType : orderedListType;
      topLevel.push(listTypeNode.create(listType === 'ordered' ? { order: 1 } : null, items));
      continue;
    }

    const content = inlineNodes(block.runs);
    if (block.descriptor.kind === 'heading') {
      topLevel.push(
        headingType.create(
          { level: block.descriptor.level, align: block.descriptor.align },
          content,
        ),
      );
    } else {
      topLevel.push(paragraphType.create({ align: block.descriptor.align }, content));
    }
    index += 1;
  }

  return docType.create(null, topLevel);
}

interface LineRange {
  readonly start: number;
  readonly end: number;
}

function splitLines(text: string): LineRange[] {
  const lines: LineRange[] = [];
  let start = 0;
  for (let index = 0; index <= text.length; index += 1) {
    if (index === text.length || text.charAt(index) === '\n') {
      lines.push({ start, end: index });
      start = index + 1;
    }
  }
  return lines;
}

function blockText(block: FlatBlock): string {
  return block.runs.map((run) => run.text).join('');
}

interface RegionSource {
  readonly blockIndex: number;
  readonly marks: readonly MarkJson[];
}

interface TokenSpan {
  readonly text: string;
  readonly start: number;
}

/** Tokens are runs of whitespace, word characters, or punctuation. */
function tokenize(text: string): TokenSpan[] {
  const tokens: TokenSpan[] = [];
  const pattern = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]+/gu;
  let match: RegExpExecArray | null = pattern.exec(text);
  while (match !== null) {
    const value = match[0];
    if (value.length > 0) tokens.push({ text: value, start: match.index });
    match = pattern.exec(text);
  }
  return tokens;
}

/**
 * Reconciles one changed region: old lines [oldStart, oldEnd) against new lines
 * [newStart, newEnd). Lines outside the region are copied unchanged by the caller.
 *
 * Inside the region, unchanged tokens are anchored first and character alignment
 * only runs between anchors. Anchoring at two levels is what keeps an inserted
 * word contiguous instead of matching letters from a later word.
 */
function reconcileRegion(
  projection: PlainProjection,
  oldStart: number,
  oldEnd: number,
  newLines: readonly string[],
  newStart: number,
  newEnd: number,
): FlatBlock[] {
  if (newStart >= newEnd) return [];

  const oldCharacters: string[] = [];
  const oldSources: (RegionSource | null)[] = [];
  for (let lineIndex = oldStart; lineIndex < oldEnd; lineIndex += 1) {
    if (lineIndex > oldStart) {
      oldCharacters.push('\n');
      oldSources.push(null);
    }
    const block = projection.blocks[lineIndex];
    if (!block) continue;
    for (const run of block.runs) {
      for (let offset = 0; offset < run.text.length; offset += 1) {
        oldCharacters.push(run.text.charAt(offset));
        oldSources.push({ blockIndex: lineIndex, marks: run.marks });
      }
    }
  }

  const oldText = oldCharacters.join('');
  const newText = newLines.slice(newStart, newEnd).join('\n');

  const sourceBlock = new Int32Array(newText.length).fill(-1);
  const charMarks: (readonly MarkJson[] | null)[] = new Array<readonly MarkJson[] | null>(
    newText.length,
  ).fill(null);

  const copySourceSlice = (oldOffset: number, newOffset: number, length: number) => {
    for (let offset = 0; offset < length; offset += 1) {
      const source = oldSources[oldOffset + offset];
      if (!source) continue;
      sourceBlock[newOffset + offset] = source.blockIndex;
      charMarks[newOffset + offset] = source.marks;
    }
  };

  const alignCharacterSlice = (
    oldOffset: number,
    newOffset: number,
    oldSlice: string,
    newSlice: string,
  ) => {
    const alignment = alignCharacters(oldSlice, newSlice);
    for (let offset = 0; offset < newSlice.length; offset += 1) {
      const sourceIndex = alignment.sourceIndex[offset] ?? -1;
      if (sourceIndex < 0) continue;
      const source = oldSources[oldOffset + sourceIndex];
      if (!source) continue;
      sourceBlock[newOffset + offset] = source.blockIndex;
      charMarks[newOffset + offset] = source.marks;
    }
  };

  const oldTokens = tokenize(oldText);
  const newTokens = tokenize(newText);
  const tokenAnchors = alignSequences(
    oldTokens.map((token) => token.text),
    newTokens.map((token) => token.text),
  );

  const oldTokenStart = (index: number): number =>
    index < oldTokens.length ? (oldTokens[index]?.start ?? oldText.length) : oldText.length;
  const newTokenStart = (index: number): number =>
    index < newTokens.length ? (newTokens[index]?.start ?? newText.length) : newText.length;

  let oldTokenPosition = 0;
  let newTokenPosition = 0;
  for (const anchor of tokenAnchors) {
    if (anchor.oldIndex < oldTokenPosition || anchor.newIndex < newTokenPosition) continue;

    const oldRegionStart = oldTokenStart(oldTokenPosition);
    const newRegionStart = newTokenStart(newTokenPosition);
    const oldRegionEnd = oldTokenStart(anchor.oldIndex);
    const newRegionEnd = newTokenStart(anchor.newIndex);
    alignCharacterSlice(
      oldRegionStart,
      newRegionStart,
      oldText.slice(oldRegionStart, oldRegionEnd),
      newText.slice(newRegionStart, newRegionEnd),
    );

    const oldToken = oldTokens[anchor.oldIndex];
    const newToken = newTokens[anchor.newIndex];
    if (oldToken && newToken) {
      copySourceSlice(
        oldToken.start,
        newToken.start,
        Math.min(oldToken.text.length, newToken.text.length),
      );
    }

    oldTokenPosition = anchor.oldIndex + 1;
    newTokenPosition = anchor.newIndex + 1;
  }

  const oldTailStart = oldTokenStart(oldTokenPosition);
  const newTailStart = newTokenStart(newTokenPosition);
  alignCharacterSlice(
    oldTailStart,
    newTailStart,
    oldText.slice(oldTailStart),
    newText.slice(newTailStart),
  );

  const blocks: FlatBlock[] = [];
  for (const line of splitLines(newText)) {
    // Resolve inserted characters left to right so each one sees the final mark of
    // its predecessor rather than an unresolved placeholder. The nearest following
    // character supplies marks when the edit begins the line.
    for (let index = line.start; index < line.end; index += 1) {
      if (charMarks[index] !== null) continue;
      let inherited: readonly MarkJson[] | null = null;
      for (let previous = index - 1; previous >= line.start; previous -= 1) {
        const marks = charMarks[previous];
        if (marks !== undefined && marks !== null) {
          inherited = marks;
          break;
        }
      }
      if (inherited === null) {
        for (let following = index + 1; following < line.end; following += 1) {
          const marks = charMarks[following];
          if (marks !== undefined && marks !== null) {
            inherited = marks;
            break;
          }
        }
      }
      charMarks[index] = inherited ?? [];
    }

    let descriptor: BlockDescriptor = { kind: 'paragraph', align: 'left' };
    for (let index = line.start; index < line.end; index += 1) {
      const blockIndex = sourceBlock[index] ?? -1;
      if (blockIndex >= 0) {
        const source = projection.blocks[blockIndex];
        if (source) {
          descriptor = source.descriptor;
          break;
        }
      }
    }

    const runs: InlineRun[] = [];
    let currentMarks: readonly MarkJson[] | null = null;
    let runText = '';
    const flush = () => {
      if (currentMarks !== null && runText.length > 0) {
        runs.push({ text: runText, marks: currentMarks });
      }
      runText = '';
    };

    for (let index = line.start; index < line.end; index += 1) {
      const marks = charMarks[index] ?? [];
      if (currentMarks === null || !sameMarks(currentMarks, marks)) {
        flush();
        currentMarks = marks;
      }
      runText += newText.charAt(index);
    }
    flush();

    blocks.push({ descriptor, runs });
  }

  return blocks;
}

/**
 * Applies an edited plain-text projection back to the canonical document.
 *
 * Deterministic policy (see docs/ARCHITECTURE.md and docs/DECISIONS.md D-013):
 * - unchanged lines are copied exactly, including marks and block style;
 * - inside a changed region, unchanged characters keep their original marks and
 *   block; inserted characters inherit the nearest preceding marks in the line,
 *   else the nearest following, else no marks;
 * - a line takes the block descriptor of its first surviving character; a fully new
 *   line is a paragraph;
 * - deleting a separator merges lines and the first line's descriptor wins;
 * - splitting a line by a newline duplicates the line's descriptor.
 */
export function applyPlainTextEdit(document: PMNode, nextText: string): PMNode {
  if (typeof nextText !== 'string') {
    throw new TypeError('Plain-text edits must be strings');
  }

  const projection = buildProjection(document);
  const oldLines = projection.blocks.map((block) => blockText(block));
  const newLines = splitLines(nextText).map((line) => nextText.slice(line.start, line.end));
  const anchors = alignSequences(oldLines, newLines);

  const blocks: FlatBlock[] = [];
  let oldPosition = 0;
  let newPosition = 0;

  for (const anchor of anchors) {
    if (anchor.oldIndex < oldPosition || anchor.newIndex < newPosition) continue;
    blocks.push(
      ...reconcileRegion(
        projection,
        oldPosition,
        anchor.oldIndex,
        newLines,
        newPosition,
        anchor.newIndex,
      ),
    );
    const unchanged = projection.blocks[anchor.oldIndex];
    if (unchanged) blocks.push(unchanged);
    oldPosition = anchor.oldIndex + 1;
    newPosition = anchor.newIndex + 1;
  }

  blocks.push(
    ...reconcileRegion(
      projection,
      oldPosition,
      projection.blocks.length,
      newLines,
      newPosition,
      newLines.length,
    ),
  );

  const nextDocument = buildDocument(blocks);
  // Defensive self-check: the rebuilt document must project back to exactly the
  // text the user edited. A mismatch means reconciliation would silently alter input.
  if (projectDocument(nextDocument) !== nextText) {
    throw new Error('Plain-text reconciliation failed to reproduce the edited text');
  }
  return nextDocument;
}

export function createEmptyDocument(): PMNode {
  return docType.create(null, paragraphType.create(null));
}

/**
 * Rebuilds a canonical document from flattened blocks. External format codecs
 * use this so parsing stays independent from the editor and persistence layers.
 * Empty input is rejected: callers must supply at least one paragraph.
 */
export function documentFromBlocks(blocks: readonly FlatBlock[]): PMNode {
  return buildDocument(blocks);
}

/**
 * Builds a document whose lines are plain paragraphs. Used by the TXT importer;
 * formatting is deliberately not inferred from characters such as "-" or "#".
 */
export function createDocumentFromLines(lines: readonly string[]): PMNode {
  const safeLines = lines.length === 0 ? [''] : [...lines];
  return buildDocument(
    safeLines.map((line) => ({
      descriptor: { kind: 'paragraph', align: 'left' } as const,
      runs: line.length > 0 ? [{ text: line, marks: [] }] : [],
    })),
  );
}

function mark(name: string, attrs?: Record<string, unknown>): Mark {
  const type = linoteSchema.marks[name];
  if (!type) throw new Error(`LiNote document schema is missing the "${name}" mark`);
  return type.create(attrs);
}

/** Sample document used by the technical prototype and tests. */
export function createSampleDocument(): PMNode {
  const bold = mark('bold');
  const italic = mark('italic');
  const underline = mark('underline');
  const link = mark('link', { href: 'https://example.com/linote' });
  const color = mark('text_color', { color: '#1d4ed8' });
  const fontSize = mark('font_size', { size: '18px' });

  const text = (value: string, marks: Mark[] = []) => linoteSchema.text(value, marks);
  const paragraph = (...children: PMNode[]) => paragraphType.create(null, children);
  const listItem = (...children: PMNode[]) => listItemType.create(null, paragraph(...children));

  return docType.create(null, [
    headingType.create({ level: 2 }, [text('LiNote document model')]),
    paragraph(
      text('The '),
      text('canonical document', [bold]),
      text(' keeps '),
      text('formatting', [italic]),
      text(' while '),
      text('links and underlines', [underline, link]),
      text(' stay attached to their text.'),
    ),
    bulletListType.create(null, [
      listItem(text('Rich text is the source of truth')),
      listItem(text('Plain text is a projection', [bold])),
      listItem(text('Colour survives reconciliation', [color])),
    ]),
    paragraph(text('Resizable text', [fontSize]), text(' is part of the same canonical model.')),
  ]);
}

interface LinoteEnvelope {
  readonly format: string;
  readonly formatVersion: number;
  readonly schemaVersion: number;
  readonly document: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function serializeDocument(document: PMNode): string {
  const envelope: LinoteEnvelope = {
    format: INTERNAL_DOCUMENT_FORMAT,
    formatVersion: INTERNAL_DOCUMENT_FORMAT_VERSION,
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    document: document.toJSON(),
  };
  return JSON.stringify(envelope);
}

/**
 * Parses the internal canonical document envelope stored in SQLite and validates
 * it against the current schema. This envelope is never written as a user file.
 * Version mismatches fail loudly.
 */
export function parseDocument(serialized: string): PMNode {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new DocumentFormatError('Document is not valid JSON');
  }
  if (!isRecord(parsed)) {
    throw new DocumentFormatError('Document must be a JSON object');
  }
  if (parsed['format'] !== INTERNAL_DOCUMENT_FORMAT) {
    throw new DocumentFormatError(`Unsupported document format: ${String(parsed['format'])}`);
  }
  if (parsed['formatVersion'] !== INTERNAL_DOCUMENT_FORMAT_VERSION) {
    throw new DocumentFormatError(
      `Unsupported internal document format version: ${String(parsed['formatVersion'])}`,
    );
  }
  const schemaVersion = parsed['schemaVersion'];
  if (typeof schemaVersion !== 'number' || !SUPPORTED_SCHEMA_VERSIONS.includes(schemaVersion)) {
    throw new DocumentFormatError(
      `Unsupported document schema version: ${String(parsed['schemaVersion'])}`,
    );
  }

  let document: PMNode;
  try {
    document = PMNode.fromJSON(linoteSchema, parsed['document']);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown error';
    throw new DocumentFormatError(`Document does not match the LiNote schema: ${detail}`);
  }

  assertDocumentSafe(document);
  return document;
}

/**
 * Rejects documents that would be unsafe to render inside the editor, even if the
 * JSON shape matched the schema. Links are the only executable surface today.
 */
export function assertDocumentSafe(document: PMNode): void {
  document.descendants((node) => {
    if (node.type.name === 'paragraph' || node.type.name === 'heading') {
      if (!isAlignment(node.attrs['align'])) {
        throw new DocumentFormatError('Document contains an invalid text alignment');
      }
    }
    if (node.type.name === 'heading') {
      const level = node.attrs['level'];
      if (level !== 1 && level !== 2 && level !== 3) {
        throw new DocumentFormatError('Document contains an invalid heading level');
      }
    }

    for (const mark of node.marks) {
      if (mark.type.name === 'link' && !isSafeLinkHref(mark.attrs['href'])) {
        throw new DocumentFormatError('Document contains an unsafe or malformed link');
      }
      if (
        (mark.type.name === 'text_color' || mark.type.name === 'highlight') &&
        normalizeHexColour(mark.attrs['color']) === null
      ) {
        throw new DocumentFormatError('Document contains an invalid colour');
      }
      if (mark.type.name === 'font_size' && normalizeFontSize(mark.attrs['size']) === null) {
        throw new DocumentFormatError('Document contains an invalid font size');
      }
      if (mark.type.name === 'font_family' && !isFontFamilyId(mark.attrs['family'])) {
        throw new DocumentFormatError('Document contains an invalid font family');
      }
    }
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

const MARK_ORDER = [
  'bold',
  'italic',
  'underline',
  'strike',
  'text_color',
  'highlight',
  'font_family',
  'font_size',
  'link',
];

function markRank(mark: MarkJson): number {
  const rank = MARK_ORDER.indexOf(mark.type);
  return rank === -1 ? MARK_ORDER.length : rank;
}

function renderRun(run: InlineRun): string {
  let html = escapeHtml(run.text);
  const ordered = [...run.marks].sort((left, right) => markRank(left) - markRank(right));
  for (const mark of ordered) {
    switch (mark.type) {
      case 'bold':
        html = `<strong>${html}</strong>`;
        break;
      case 'italic':
        html = `<em>${html}</em>`;
        break;
      case 'underline':
        html = `<u>${html}</u>`;
        break;
      case 'strike':
        html = `<s>${html}</s>`;
        break;
      case 'text_color': {
        const colour = normalizeHexColour(mark.attrs['color']);
        if (colour) html = `<span style="color: ${colour}">${html}</span>`;
        break;
      }
      case 'highlight': {
        const colour = normalizeHexColour(mark.attrs['color']);
        if (colour) {
          html = `<span style="background-color: ${colour}; color: ${readableTextColour(
            colour,
          )}" class="linote-highlight">${html}</span>`;
        }
        break;
      }
      case 'font_family':
        html = `<span style="font-family: ${escapeHtml(fontFamilyStack(mark.attrs['family']))}">${html}</span>`;
        break;
      case 'font_size': {
        const size = normalizeFontSize(mark.attrs['size']);
        if (size) html = `<span style="font-size: ${size}">${html}</span>`;
        break;
      }
      case 'link': {
        const href = isSafeLinkHref(mark.attrs['href']) ? new URL(mark.attrs['href']).href : null;
        if (href) {
          html = `<a href="${escapeHtml(href)}" rel="noopener noreferrer" target="_blank">${html}</a>`;
        }
        break;
      }
      default:
        break;
    }
  }
  return html;
}

function renderInline(node: PMNode): string {
  return inlineRuns(node)
    .map((run) => renderRun(run))
    .join('');
}

/**
 * Minimal, escaping renderer for the validation harness. It only emits the tags in
 * the document schema and drops unsafe link protocols, so note content can never be
 * injected as raw HTML.
 */
export function renderDocumentToHtml(document: PMNode): string {
  const parts: string[] = [];
  for (let index = 0; index < document.childCount; index += 1) {
    const node = document.child(index);
    const name = node.type.name;
    if (name === 'paragraph') {
      const align = blockAlignment(node);
      const style = align === 'left' ? '' : ` style="text-align: ${align}"`;
      parts.push(`<p${style}>${renderInline(node)}</p>`);
      continue;
    }
    if (name === 'heading') {
      const level = Math.min(3, Math.max(1, Number(node.attrs.level) || 1));
      const align = blockAlignment(node);
      const style = align === 'left' ? '' : ` style="text-align: ${align}"`;
      parts.push(`<h${level}${style}>${renderInline(node)}</h${level}>`);
      continue;
    }
    if (name === 'bullet_list' || name === 'ordered_list') {
      const tag = name === 'bullet_list' ? 'ul' : 'ol';
      const items: string[] = [];
      for (let itemIndex = 0; itemIndex < node.childCount; itemIndex += 1) {
        const item = node.child(itemIndex);
        const paragraphs: string[] = [];
        for (let childIndex = 0; childIndex < item.childCount; childIndex += 1) {
          paragraphs.push(`<p>${renderInline(item.child(childIndex))}</p>`);
        }
        items.push(`<li>${paragraphs.join('')}</li>`);
      }
      parts.push(`<${tag}>${items.join('')}</${tag}>`);
    }
  }
  return parts.join('');
}
