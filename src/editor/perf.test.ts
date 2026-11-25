import { describe, expect, it } from 'vitest';
import { applyPlainTextEdit, documentFromBlocks, projectDocument } from './model/document';
import type { FlatBlock } from './model/document';
import { computeDocumentStatistics } from './statistics';
import { extractSpellWords, findMatches, findRichMatches } from './search';
import { markdownCodec } from './formats/markdown';
import { serializeDocument } from './model/document';

/**
 * Opt-in performance baseline. Normal `vitest run` skips it so CI stays fast; run
 * `LINOTE_PERF=1 npx vitest run src/editor/perf.test.ts` to print measurements.
 *
 * Documents are generated deterministically so numbers compare across runs and
 * machines. This measures the pure engine, not the WebView; startup, persistence
 * and export are measured by the Rust harness and the native launch script.
 */

const ENABLED = process.env['LINOTE_PERF'] === '1';
const WORDS_PER_PARAGRAPH = 100;

function buildBlocks(wordCount: number): FlatBlock[] {
  const vocabulary = [
    'notepad',
    'document',
    'editor',
    'paragraph',
    'naïve',
    'café',
    'Grüße',
    'writing',
    'local',
    'offline',
  ];
  const blocks: FlatBlock[] = [];
  let produced = 0;
  let block = 0;
  while (produced < wordCount) {
    const words: string[] = [];
    for (let index = 0; index < WORDS_PER_PARAGRAPH && produced < wordCount; index += 1) {
      words.push(`${vocabulary[(block + index) % vocabulary.length]}${produced % 97}`);
      produced += 1;
    }
    blocks.push({
      descriptor: { kind: 'paragraph', align: 'left' },
      runs: [{ text: words.join(' '), marks: [] }],
    });
    block += 1;
  }
  return blocks;
}

interface Measurement {
  readonly name: string;
  readonly iterations: number;
  readonly totalMs: number;
}

function measure(name: string, iterations: number, operation: () => void): Measurement {
  for (let index = 0; index < Math.min(iterations, 5); index += 1) operation();
  const start = performance.now();
  for (let index = 0; index < iterations; index += 1) operation();
  return { name, iterations, totalMs: performance.now() - start };
}

describe.skipIf(!ENABLED)('engine performance baseline', () => {
  it('measures document, search, spell and format operations', () => {
    const blocks5k = buildBlocks(5_000);
    const blocks50k = buildBlocks(50_000);
    const document5k = documentFromBlocks(blocks5k);
    const document50k = documentFromBlocks(blocks50k);
    const projection5k = projectDocument(document5k);
    const projection50k = projectDocument(document50k);
    const markdownSource = blocks5k
      .map((block) => `## Section\n\n${block.runs.map((run) => run.text).join('')}\n`)
      .join('\n');
    const envelope50k = serializeDocument(document50k);

    const measurements: Measurement[] = [
      measure('project 5,000 words', 30, () => void projectDocument(document5k)),
      measure('project 50,000 words', 10, () => void projectDocument(document50k)),
      measure(
        'reconcile unchanged 5,000 words',
        30,
        () => void applyPlainTextEdit(document5k, projection5k),
      ),
      measure(
        'reconcile unchanged 50,000 words',
        5,
        () => void applyPlainTextEdit(document50k, projection50k),
      ),
      measure(
        'statistics 50,000 words',
        20,
        () => void computeDocumentStatistics(projection50k, 0),
      ),
      measure(
        'search 50,000 words (no match)',
        50,
        () =>
          void findMatches(projection50k, 'absentneedle', {
            caseSensitive: false,
            wholeWord: false,
          }),
      ),
      measure(
        'search 50,000 words (many matches)',
        20,
        () =>
          void findMatches(projection50k, 'notepad1', { caseSensitive: false, wholeWord: false }),
      ),
      measure(
        'rich search 50,000 words',
        5,
        () =>
          void findRichMatches(document50k, 'notepad1', { caseSensitive: false, wholeWord: false }),
      ),
      measure('spell candidates 50,000 words', 10, () => void extractSpellWords(projection50k)),
      measure('markdown decode ~5,000 words', 10, () => void markdownCodec.decode(markdownSource)),
      measure('markdown encode 5,000 words', 10, () => void markdownCodec.encode(document5k)),
      measure('canonical serialize 50,000 words', 10, () => void serializeDocument(document50k)),
      measure('canonical parse 50,000 words', 30, () => void JSON.parse(envelope50k)),
    ];

    const lines = measurements.map(
      (measurement) =>
        `${measurement.name.padEnd(38)} ${(measurement.totalMs / measurement.iterations).toFixed(3)} ms/op  (${measurement.iterations} iters)`,
    );
    process.stdout.write(`\nLiNote engine performance baseline\n${lines.join('\n')}\n\n`);

    // A loose guard against pathological regressions (projection should stay well
    // under a second for 50k words). Tight thresholds would flake on shared CI.
    const projectionMeasurement = measurements.find((item) => item.name === 'project 50,000 words');
    expect(projectionMeasurement).toBeDefined();
    expect(
      (projectionMeasurement?.totalMs ?? 0) / (projectionMeasurement?.iterations ?? 1),
    ).toBeLessThan(1_000);
  });
});
