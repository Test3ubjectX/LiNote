import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyPlainTextEdit,
  documentFromBlocks,
  flattenDocument,
  parseDocument,
  projectDocument,
  serializeDocument,
} from './document';
import type { BlockDescriptor, InlineRun, MarkJson } from './document';

/**
 * Property checks for the canonical document model. They complement the focused
 * examples by covering arbitrary combinations of blocks, runs, marks and Unicode
 * that a hand-written test would not enumerate.
 */

const ALIGNMENTS = ['left', 'center', 'right'] as const;

// No control characters or newlines: the canonical model stores structure as
// nodes, and the store rejects literal newlines inside a text node.
const SAFE_CHARACTERS = [
  'a',
  'b',
  'z',
  'é',
  'ü',
  'ß',
  '中',
  '文',
  ' ',
  '.',
  ',',
  '!',
  '?',
  '-',
  "'",
  '’',
  '0',
  '9',
  '\t',
] as const;

const SIMPLE_MARKS: readonly MarkJson[] = [
  { type: 'bold', attrs: {} },
  { type: 'italic', attrs: {} },
  { type: 'underline', attrs: {} },
  { type: 'strike', attrs: {} },
];

const LINK_MARK: MarkJson = { type: 'link', attrs: { href: 'https://example.com/' } };

const textArb = fc
  .array(fc.constantFrom(...SAFE_CHARACTERS), { maxLength: 24 })
  .map((characters) => characters.join(''));

const marksArb = fc.oneof(
  fc.uniqueArray(fc.constantFrom(...SIMPLE_MARKS), {
    maxLength: 3,
    selector: (mark) => mark.type,
  }),
  fc.constant([LINK_MARK]),
);

const runArb: fc.Arbitrary<InlineRun> = fc.record({ text: textArb, marks: marksArb });

const descriptorArb: fc.Arbitrary<BlockDescriptor> = fc.oneof(
  fc.record({ kind: fc.constant('paragraph' as const), align: fc.constantFrom(...ALIGNMENTS) }),
  fc.record({
    kind: fc.constant('heading' as const),
    level: fc.integer({ min: 1, max: 3 }),
    align: fc.constantFrom(...ALIGNMENTS),
  }),
  fc.record({
    kind: fc.constant('list_item' as const),
    listType: fc.constantFrom('bullet' as const, 'ordered' as const),
    align: fc.constantFrom(...ALIGNMENTS),
  }),
);

const blocksArb = fc.array(
  fc.record({ descriptor: descriptorArb, runs: fc.array(runArb, { minLength: 1, maxLength: 3 }) }),
  { minLength: 1, maxLength: 5 },
);

describe('canonical document model properties', () => {
  it('serializes and parses any generated document without change', () => {
    fc.assert(
      fc.property(blocksArb, (blocks) => {
        const document = documentFromBlocks(blocks);
        const reparsed = parseDocument(serializeDocument(document));
        expect(flattenDocument(reparsed)).toEqual(flattenDocument(document));
      }),
      { numRuns: 120 },
    );
  });

  it('reconciling the projection of a document is a no-op', () => {
    fc.assert(
      fc.property(blocksArb, (blocks) => {
        const document = documentFromBlocks(blocks);
        const reconciled = applyPlainTextEdit(document, projectDocument(document));
        expect(flattenDocument(reconciled)).toEqual(flattenDocument(document));
      }),
      { numRuns: 120 },
    );
  });

  it('keeps every run text in the plain projection, deterministically', () => {
    fc.assert(
      fc.property(blocksArb, (blocks) => {
        const document = documentFromBlocks(blocks);
        const projection = projectDocument(document);
        expect(projectDocument(document)).toBe(projection);
        for (const block of blocks) {
          for (const run of block.runs) {
            if (run.text.trim().length === 0 || run.marks.some((mark) => mark.type === 'link')) {
              continue;
            }
            expect(projection).toContain(run.text);
          }
        }
      }),
      { numRuns: 80 },
    );
  });

  it('never emits an envelope with an unexpected format identity', () => {
    fc.assert(
      fc.property(blocksArb, (blocks) => {
        const envelope = JSON.parse(serializeDocument(documentFromBlocks(blocks))) as Record<
          string,
          unknown
        >;
        expect(envelope['format']).toBe('linote-document');
        expect(envelope['formatVersion']).toBe(1);
        expect(typeof envelope['schemaVersion']).toBe('number');
        expect(typeof envelope['document']).toBe('object');
      }),
      { numRuns: 40 },
    );
  });
});
