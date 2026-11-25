import MarkdownIt from 'markdown-it';
import type { Node as PMNode } from 'prosemirror-model';
import { isSafeLinkHref } from '../model/links';
import { DocumentFormatError, documentFromBlocks, flattenDocument } from '../model/document';
import type { FlatBlock, InlineRun, MarkJson } from '../model/document';
import { detectFormattingLoss } from './loss';
import { normalizeExternalText } from './text';
import type { DecodedDocument, DocumentCodec, EncodedDocument } from './types';

/**
 * Markdown dialect:
 * - CommonMark 0.30 block/inline structure as implemented by markdown-it 14;
 * - GFM strikethrough (`~~text~~`);
 * - raw HTML is not parsed or rendered (markdown-it `html: false`);
 * - LiNote's canonical schema caps headings at level 3 and lists at one level.
 *
 * Supported on export: paragraphs, headings 1–3, bold, italic, strikethrough,
 * flat bullet/ordered lists, and safe http/https/mailto links. Underline,
 * colour, highlight, font family/size, and alignment have no reliable Markdown
 * representation and are omitted with a disclosed formatting-loss report.
 */
const markdown = new MarkdownIt({
  html: false,
  linkify: false,
  typographer: false,
  breaks: false,
});
// markdown-it ships the option at runtime but its TypeScript options omit it.
(markdown.options as unknown as { maxNesting: number }).maxNesting = 50;

/** Bounds parser memory for hostile or accidental large inputs. */
const MAX_IMPORT_BLOCKS = 100_000;

interface MarkdownToken {
  readonly type: string;
  readonly tag: string;
  readonly content: string;
  readonly attrs: ReadonlyArray<readonly [string, string]> | null;
  readonly children: readonly MarkdownToken[] | null;
}

interface InlineState {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  href: string | null;
}

function marksForState(state: InlineState): MarkJson[] {
  const marks: MarkJson[] = [];
  if (state.bold) marks.push({ type: 'bold', attrs: {} });
  if (state.italic) marks.push({ type: 'italic', attrs: {} });
  if (state.strike) marks.push({ type: 'strike', attrs: {} });
  if (state.href !== null) marks.push({ type: 'link', attrs: { href: state.href } });
  return marks;
}

function sameMarks(left: readonly MarkJson[], right: readonly MarkJson[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((mark, index) => {
    const other = right[index];
    return (
      other !== undefined &&
      mark.type === other.type &&
      JSON.stringify(mark.attrs) === JSON.stringify(other.attrs)
    );
  });
}

function parseInline(tokens: readonly MarkdownToken[]): InlineRun[] {
  const runs: InlineRun[] = [];
  const state: InlineState = { bold: false, italic: false, strike: false, href: null };
  let text = '';

  const flush = () => {
    if (text.length === 0) return;
    const marks = marksForState(state);
    const previous = runs[runs.length - 1];
    if (previous && sameMarks(previous.marks, marks)) {
      runs[runs.length - 1] = { text: previous.text + text, marks };
    } else {
      runs.push({ text, marks });
    }
    text = '';
  };

  for (const token of tokens) {
    switch (token.type) {
      case 'text':
      case 'code_inline':
      case 'html_inline':
        text += token.content;
        break;
      case 'softbreak':
      case 'hardbreak':
        text += ' ';
        break;
      case 'strong_open':
        flush();
        state.bold = true;
        break;
      case 'strong_close':
        flush();
        state.bold = false;
        break;
      case 'em_open':
        flush();
        state.italic = true;
        break;
      case 'em_close':
        flush();
        state.italic = false;
        break;
      case 's_open':
        flush();
        state.strike = true;
        break;
      case 's_close':
        flush();
        state.strike = false;
        break;
      case 'link_open': {
        const href = token.attrs?.find(([name]) => name === 'href')?.[1] ?? null;
        if (href === null || !isSafeLinkHref(href)) {
          throw new DocumentFormatError('The Markdown document contains an unsafe link');
        }
        flush();
        state.href = href.trim();
        break;
      }
      case 'link_close':
        flush();
        state.href = null;
        break;
      case 'image':
        // Images are not part of the canonical schema; keep their alt text so no
        // readable content disappears, and never fetch the image.
        text += token.content;
        break;
      default:
        if (token.content) text += token.content;
        break;
    }
  }
  flush();

  return runs.length > 0 ? runs : [{ text: '', marks: [] }];
}

function headingLevel(tag: string): number {
  const level = Number.parseInt(tag.replace(/^h/i, ''), 10);
  return Number.isInteger(level) ? level : 0;
}

function pushLiteralLines(blocks: FlatBlock[], content: string): void {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  for (const line of lines) {
    blocks.push({
      descriptor: { kind: 'paragraph', align: 'left' },
      runs: line.length > 0 ? [{ text: line, marks: [] }] : [],
    });
  }
}

/**
 * Flattens nested list indentation before parsing. The canonical schema stores
 * one list level, and this also keeps deeply nested input from exhausting the
 * parser's nesting budget, which would otherwise discard trailing content.
 */
function flattenListIndentation(text: string): string {
  let inFence = false;
  return text
    .split('\n')
    .map((line) => {
      if (/^\s{0,3}(```|~~~)/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      // Blockquotes have no canonical representation; strip marker depth so the
      // text is preserved as paragraphs without consuming the nesting budget.
      const unquoted = line.replace(/^(?:[ \t]{0,3}>[ \t]?)+/, '');
      return unquoted.replace(/^[ \t]+(?=(?:[-+*]|\d{1,9}[.)])\s+)/, '');
    })
    .join('\n');
}

function parseMarkdown(text: string): DecodedDocument {
  const tokens = markdown.parse(flattenListIndentation(text), {}) as MarkdownToken[];
  const blocks: FlatBlock[] = [];
  const warnings = new Set<string>();
  const listStack: Array<'bullet' | 'ordered'> = [];
  let heading: number | null = null;

  for (const token of tokens) {
    switch (token.type) {
      case 'bullet_list_open':
        listStack.push('bullet');
        break;
      case 'ordered_list_open':
        listStack.push('ordered');
        break;
      case 'bullet_list_close':
      case 'ordered_list_close':
        listStack.pop();
        break;
      case 'heading_open':
        heading = headingLevel(token.tag);
        break;
      case 'heading_close':
        heading = null;
        break;
      case 'inline': {
        const runs = parseInline(token.children ?? []);
        if (heading !== null) {
          if (heading >= 1 && heading <= 3) {
            blocks.push({
              descriptor: { kind: 'heading', level: heading, align: 'left' },
              runs,
            });
          } else {
            warnings.add('Headings 4–6 were imported as paragraphs');
            blocks.push({ descriptor: { kind: 'paragraph', align: 'left' }, runs });
          }
        } else if (listStack.length > 0) {
          const listType = listStack[listStack.length - 1] ?? 'bullet';
          blocks.push({
            descriptor: { kind: 'list_item', listType, align: 'left' },
            runs,
          });
        } else {
          blocks.push({ descriptor: { kind: 'paragraph', align: 'left' }, runs });
        }
        break;
      }
      case 'fence':
      case 'code_block':
        warnings.add('Code blocks were imported as plain paragraphs');
        pushLiteralLines(blocks, token.content);
        break;
      case 'html_block':
        warnings.add('HTML was imported as literal text and is never rendered');
        pushLiteralLines(blocks, token.content);
        break;
      default:
        break;
    }

    if (blocks.length > MAX_IMPORT_BLOCKS) {
      throw new DocumentFormatError('The Markdown document is too large to import safely');
    }
  }

  // Markdown-it exposes nested list types through the stack; flattening is
  // deliberate because the canonical schema stores one list level only.
  if (listStack.length > 0) {
    throw new DocumentFormatError('The Markdown document has an unbalanced list structure');
  }

  if (blocks.length === 0) {
    blocks.push({ descriptor: { kind: 'paragraph', align: 'left' }, runs: [] });
  }

  return { document: documentFromBlocks(blocks), warnings: [...warnings] };
}

function escapeMarkdown(text: string): string {
  // Escape characters that could begin or terminate CommonMark syntax. Backslash
  // is included because it is the escape character itself.
  return text.replace(/[\\`*_[\]<>#|~+=-]/g, (character) => `\\${character}`);
}

function protectLineStart(text: string): string {
  const indentation = /^[ \t]+/.exec(text);
  if (indentation) {
    // Leading whitespace would be stripped or turn the line into an indented code
    // block. Numeric entities keep the spaces/tabs as visible text.
    const encoded = indentation[0].replace(/ /g, '&#32;').replace(/\t/g, '&#9;');
    return `${encoded}${text.slice(indentation[0].length)}`;
  }
  if (/^\d{1,9}[.)]\s/.test(text)) return text.replace(/^(\d{1,9})([.)])/, '$1\\$2');
  return text;
}

function serializeRun(run: InlineRun): string {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text);
  if (!match) return escapeMarkdown(run.text);
  const leading = match[1] ?? '';
  const core = match[2] ?? '';
  const trailing = match[3] ?? '';
  if (core.length === 0) return escapeMarkdown(run.text);

  let body = escapeMarkdown(core);
  const types = new Set(run.marks.map((mark) => mark.type));
  // Innermost to outermost: strike, italic, bold, then the link label.
  if (types.has('strike')) body = `~~${body}~~`;
  if (types.has('italic')) body = `*${body}*`;
  if (types.has('bold')) body = `**${body}**`;

  const link = run.marks.find((mark) => mark.type === 'link');
  const href = link?.attrs['href'];
  if (isSafeLinkHref(href)) {
    const normalized = new URL(href).href.replace(/[<>]/g, (character) =>
      character === '<' ? '%3C' : '%3E',
    );
    body = `[${body}](<${normalized}>)`;
  }

  return `${leading}${body}${trailing}`;
}

function serializeRuns(runs: readonly InlineRun[]): string {
  return runs.map((run) => serializeRun(run)).join('');
}

function serializeMarkdown(document: PMNode): string {
  const blocks = flattenDocument(document);
  const groups: string[] = [];
  let index = 0;

  while (index < blocks.length) {
    const block = blocks[index];
    if (!block) break;

    if (block.descriptor.kind === 'list_item') {
      const listType = block.descriptor.listType;
      const items: string[] = [];
      let number = 1;
      while (index < blocks.length) {
        const candidate = blocks[index];
        if (
          !candidate ||
          candidate.descriptor.kind !== 'list_item' ||
          candidate.descriptor.listType !== listType
        ) {
          break;
        }
        const marker = listType === 'bullet' ? '- ' : `${number}. `;
        items.push(`${marker}${serializeRuns(candidate.runs)}`);
        number += 1;
        index += 1;
      }
      groups.push(items.join('\n'));
      continue;
    }

    const inline = serializeRuns(block.runs);
    if (block.descriptor.kind === 'heading') {
      groups.push(`${'#'.repeat(block.descriptor.level)} ${inline}`);
    } else {
      groups.push(protectLineStart(inline));
    }
    index += 1;
  }

  const text = groups.join('\n\n');
  return text.length > 0 ? `${text}\n` : '';
}

/**
 * markdown-it refuses to linkify dangerous schemes and leaves them as text, but
 * LiNote's link policy rejects such a document instead of silently importing it.
 */
const DANGEROUS_LINK =
  /(?:\]\(|^\s{0,3}\[[^\]]+\]:\s*|^<)\s*<?\s*(?:javascript|data|vbscript|file):/im;

export const markdownCodec: DocumentCodec = {
  decode(text: string): DecodedDocument {
    const normalized = normalizeExternalText(text, 'The Markdown file');
    if (DANGEROUS_LINK.test(normalized)) {
      throw new DocumentFormatError('The Markdown document contains an unsafe link');
    }
    return parseMarkdown(normalized);
  },

  encode(document: PMNode): EncodedDocument {
    return {
      text: serializeMarkdown(document),
      loss: detectFormattingLoss(document, 'md'),
    };
  },
};
