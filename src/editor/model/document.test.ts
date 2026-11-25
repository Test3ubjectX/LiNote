import type { Node as PMNode } from 'prosemirror-model';
import { describe, expect, it } from 'vitest';
import {
  DocumentFormatError,
  DOCUMENT_SCHEMA_VERSION,
  INTERNAL_DOCUMENT_FORMAT,
  applyPlainTextEdit,
  createEmptyDocument,
  createSampleDocument,
  flattenDocument,
  parseDocument,
  projectDocument,
  renderDocumentToHtml,
  serializeDocument,
} from './document';
import { linoteSchema } from './schema';

function textNodes(document: PMNode): PMNode[] {
  const nodes: PMNode[] = [];
  document.descendants((node) => {
    if (node.isText) nodes.push(node);
  });
  return nodes;
}

function textNodeContaining(document: PMNode, needle: string): PMNode {
  const node = textNodes(document).find((candidate) => (candidate.text ?? '').includes(needle));
  if (!node) throw new Error(`No text node contains "${needle}"`);
  return node;
}

function markTypes(node: PMNode): string[] {
  return node.marks.map((mark) => mark.type.name).sort();
}

function paragraph(...children: PMNode[]): PMNode {
  const type = linoteSchema.nodes['paragraph'];
  if (!type) throw new Error('missing paragraph');
  return type.create(null, children);
}

function text(value: string, markNames: string[] = []): PMNode {
  const marks = markNames.map((name) => {
    const type = linoteSchema.marks[name];
    if (!type) throw new Error(`missing mark ${name}`);
    return type.create();
  });
  return linoteSchema.text(value, marks);
}

function documentOf(...blocks: PMNode[]): PMNode {
  const type = linoteSchema.nodes['doc'];
  if (!type) throw new Error('missing doc');
  return type.create(null, blocks);
}

describe('plain-text projection', () => {
  it('projects blocks and list items to one line each', () => {
    const expected = [
      'LiNote document model',
      'The canonical document keeps formatting while links and underlines stay attached to their text.',
      'Rich text is the source of truth',
      'Plain text is a projection',
      'Colour survives reconciliation',
      'Resizable text is part of the same canonical model.',
    ].join('\n');

    expect(projectDocument(createSampleDocument())).toBe(expected);
  });

  it('never mutates the canonical document while projecting', () => {
    const document = createSampleDocument();
    const before = serializeDocument(document);

    projectDocument(document);
    projectDocument(document);

    expect(serializeDocument(document)).toBe(before);
  });

  it('is stable for the empty document', () => {
    const document = createEmptyDocument();
    expect(projectDocument(document)).toBe('');
    expect(applyPlainTextEdit(document, '').eq(document)).toBe(true);
  });
});

describe('plain-text reconciliation', () => {
  it('returns an equal document when the projection is unchanged', () => {
    const document = createSampleDocument();
    const result = applyPlainTextEdit(document, projectDocument(document));
    expect(result.eq(document)).toBe(true);
  });

  it('keeps marks on unchanged text and gives inserted text the preceding marks', () => {
    const document = createSampleDocument();
    const next = projectDocument(document).replace('canonical document', 'canonical documents');

    const result = applyPlainTextEdit(document, next);
    const inserted = textNodeContaining(result, 'documents');
    expect(markTypes(inserted)).toEqual(['bold']);
    expect(projectDocument(result)).toBe(next);
  });

  it('uses default marks for text typed after whitespace (documented policy)', () => {
    const document = createSampleDocument();
    const next = projectDocument(document).replace(
      'canonical document keeps',
      'canonical document extra keeps',
    );

    const result = applyPlainTextEdit(document, next);
    const inserted = textNodeContaining(result, ' extra ');
    expect(markTypes(inserted)).toEqual([]);
    expect(projectDocument(result)).toBe(next);
  });

  it('gives inserted text no marks when the preceding text is unformatted', () => {
    const document = createSampleDocument();
    const next = projectDocument(document).replace('The canonical', 'The inserted canonical');

    const result = applyPlainTextEdit(document, next);
    expect(markTypes(textNodeContaining(result, 'The inserted '))).toEqual([]);
  });

  it('inherits following marks for insertion at the start of a line', () => {
    const document = documentOf(paragraph(text('bold', ['bold'])));
    const result = applyPlainTextEdit(document, 'Xbold');

    const node = textNodeContaining(result, 'Xbold');
    expect(markTypes(node)).toEqual(['bold']);
  });

  it('removes only the deleted characters and keeps the surviving marks', () => {
    const document = documentOf(paragraph(text('alpha beta', ['italic'])));
    const result = applyPlainTextEdit(document, 'alpha bt');

    expect(projectDocument(result)).toBe('alpha bt');
    expect(markTypes(textNodeContaining(result, 'alpha bt'))).toEqual(['italic']);
  });

  it('splits a paragraph with a newline and preserves marks on both halves', () => {
    const document = documentOf(paragraph(text('alpha beta', ['bold'])));
    const result = applyPlainTextEdit(document, 'alpha\nbeta');

    expect(result.childCount).toBe(2);
    expect(result.child(0).type.name).toBe('paragraph');
    expect(result.child(1).type.name).toBe('paragraph');
    expect(markTypes(textNodeContaining(result, 'alpha'))).toEqual(['bold']);
    expect(markTypes(textNodeContaining(result, 'beta'))).toEqual(['bold']);
    expect(projectDocument(result)).toBe('alpha\nbeta');
  });

  it('keeps the heading descriptor when a heading line is split', () => {
    const document = documentOf(
      linoteSchema.nodes['heading']!.create({ level: 2 }, text('Title Here')),
    );
    const result = applyPlainTextEdit(document, 'Title\nHere');

    expect(result.childCount).toBe(2);
    expect(result.child(0).type.name).toBe('heading');
    expect(result.child(1).type.name).toBe('heading');
    expect(result.child(0).attrs['level']).toBe(2);
    expect(result.child(1).attrs['level']).toBe(2);
  });

  it('merges paragraphs when a separator is deleted and keeps both mark sets', () => {
    const document = documentOf(paragraph(text('A', ['bold'])), paragraph(text('B', ['italic'])));
    const result = applyPlainTextEdit(document, 'AB');

    expect(result.childCount).toBe(1);
    expect(result.child(0).type.name).toBe('paragraph');
    expect(markTypes(textNodeContaining(result, 'A'))).toEqual(['bold']);
    expect(markTypes(textNodeContaining(result, 'B'))).toEqual(['italic']);
  });

  it('removes a heading line and its formatting without touching later blocks', () => {
    const document = documentOf(
      linoteSchema.nodes['heading']!.create({ level: 1 }, text('Heading', ['bold'])),
      paragraph(text('Body', ['italic'])),
    );
    const result = applyPlainTextEdit(document, 'Body');

    expect(result.childCount).toBe(1);
    expect(result.child(0).type.name).toBe('paragraph');
    expect(markTypes(textNodeContaining(result, 'Body'))).toEqual(['italic']);
  });

  it('treats a newly inserted line as an unformatted paragraph', () => {
    const document = createSampleDocument();
    const lines = projectDocument(document).split('\n');
    const next = [lines[0], 'Brand new line', ...lines.slice(1)].join('\n');

    const result = applyPlainTextEdit(document, next);
    const block = flattenDocument(result).find((candidate) =>
      candidate.runs.some((run) => run.text.includes('Brand new line')),
    );

    expect(block?.descriptor).toEqual({ kind: 'paragraph', align: 'left' });
    expect(block?.runs.every((run) => run.marks.length === 0)).toBe(true);
    expect(projectDocument(result)).toBe(next);
  });

  it('keeps list items inside their list when item text is edited', () => {
    const document = createSampleDocument();
    const next = projectDocument(document).replace(
      'Rich text is the source of truth',
      'Rich text stays the source of truth',
    );

    const result = applyPlainTextEdit(document, next);
    const list = result.child(2);
    expect(list.type.name).toBe('bullet_list');
    expect(list.childCount).toBe(3);
    expect(markTypes(textNodeContaining(result, 'Plain text is a projection'))).toEqual(['bold']);
  });

  it('splits a list around an inserted paragraph line (documented limitation)', () => {
    const document = createSampleDocument();
    const lines = projectDocument(document).split('\n');
    const next = [lines[0], lines[1], lines[2], 'Paragraph inside list', ...lines.slice(3)].join(
      '\n',
    );

    const result = applyPlainTextEdit(document, next);
    expect(result.child(2).type.name).toBe('bullet_list');
    expect(result.child(3).type.name).toBe('paragraph');
    expect(result.child(4).type.name).toBe('bullet_list');
    expect(result.child(4).childCount).toBe(2);
  });

  it('removes a list item when its line is deleted', () => {
    const document = createSampleDocument();
    const lines = projectDocument(document).split('\n');
    const next = lines.filter((line) => line !== 'Plain text is a projection').join('\n');

    const result = applyPlainTextEdit(document, next);
    const list = result.child(2);
    expect(list.type.name).toBe('bullet_list');
    expect(list.childCount).toBe(2);
  });

  it('keeps link attributes on text inserted inside a link', () => {
    const document = createSampleDocument();
    const next = projectDocument(document).replace('underlines', 'underliners');

    const result = applyPlainTextEdit(document, next);
    const node = textNodeContaining(result, 'links and underliners');
    const link = node.marks.find((mark) => mark.type.name === 'link');
    expect(link?.attrs['href']).toBe('https://example.com/linote');
  });

  it('preserves surrogate pairs when editing around them', () => {
    const document = documentOf(paragraph(text('a😀b', ['bold'])));
    const result = applyPlainTextEdit(document, 'a😀b!');

    expect(projectDocument(result)).toBe('a😀b!');
    expect(markTypes(textNodeContaining(result, 'a😀b!'))).toEqual(['bold']);
  });

  it('reproduces edited text when the alignment budget is exceeded', () => {
    const original = 'a'.repeat(1200);
    const document = documentOf(paragraph(text(original)));
    const next = `${'a'.repeat(600)}${'b'.repeat(601)}`;

    const result = applyPlainTextEdit(document, next);
    expect(projectDocument(result)).toBe(next);
  });

  it('always projects the rebuilt document back to the edited text', () => {
    const document = createSampleDocument();
    const projection = projectDocument(document);
    const edits = [
      '',
      'One line only',
      `${projection}\n`,
      `\n${projection}`,
      projection.replace('LiNote', 'LiNote!'),
      projection.replace('formatting', ''),
      projection.replace('Colour survives reconciliation\n', ''),
      projection.replace(/links and underlines/g, 'links'),
      projection.replace(/\n/g, ' '),
      'ünïcode ✓ text with 😀 emoji',
    ];

    for (const edit of edits) {
      expect(projectDocument(applyPlainTextEdit(document, edit))).toBe(edit);
    }
  });
});

describe('Phase 2 schema expansion', () => {
  it('round-trips alignment, strike, highlight, font family, and font size', () => {
    const doc = linoteSchema.nodes['doc'];
    const paragraph = linoteSchema.nodes['paragraph'];
    const strike = linoteSchema.marks['strike'];
    const highlight = linoteSchema.marks['highlight'];
    const family = linoteSchema.marks['font_family'];
    const size = linoteSchema.marks['font_size'];
    if (!doc || !paragraph || !strike || !highlight || !family || !size) throw new Error('schema');

    const source = doc.create(null, [
      paragraph.create({ align: 'center' }, [
        linoteSchema.text('styled', [
          strike.create(),
          highlight.create({ color: '#fff59d' }),
          family.create({ family: 'serif' }),
          size.create({ size: '18px' }),
        ]),
      ]),
    ]);

    const restored = parseDocument(serializeDocument(source));
    expect(restored.eq(source)).toBe(true);
    expect(restored.firstChild?.attrs['align']).toBe('center');
    const marks = restored.firstChild?.firstChild?.marks ?? [];
    expect(marks.map((mark) => mark.type.name).sort()).toEqual([
      'font_family',
      'font_size',
      'highlight',
      'strike',
    ]);
  });

  it('preserves alignment and new marks through plain-text reconciliation', () => {
    const doc = linoteSchema.nodes['doc'];
    const paragraph = linoteSchema.nodes['paragraph'];
    const highlight = linoteSchema.marks['highlight'];
    const family = linoteSchema.marks['font_family'];
    if (!doc || !paragraph || !highlight || !family) throw new Error('schema');

    const source = doc.create(null, [
      paragraph.create({ align: 'right' }, [
        linoteSchema.text('keeps', [
          highlight.create({ color: '#fff59d' }),
          family.create({ family: 'mono' }),
        ]),
        linoteSchema.text(' formatting'),
      ]),
    ]);
    const result = applyPlainTextEdit(source, 'keeps formatting');

    expect(result.firstChild?.attrs['align']).toBe('right');
    const first = result.firstChild?.firstChild;
    expect(first?.text).toBe('keeps');
    expect(first?.marks.map((mark) => mark.type.name).sort()).toEqual(['font_family', 'highlight']);
  });

  it('round-trips and reconciles a 5,000-word formatted document', () => {
    const doc = linoteSchema.nodes['doc'];
    const paragraph = linoteSchema.nodes['paragraph'];
    const bold = linoteSchema.marks['bold'];
    const italic = linoteSchema.marks['italic'];
    if (!doc || !paragraph || !bold || !italic) throw new Error('schema');

    const blocks = Array.from({ length: 100 }, (_, paragraphIndex) =>
      paragraph.create(
        { align: paragraphIndex % 4 === 0 ? 'center' : 'left' },
        Array.from({ length: 50 }, (_, wordIndex) => {
          const marks =
            wordIndex % 9 === 0 ? [bold.create()] : wordIndex % 13 === 0 ? [italic.create()] : [];
          return linoteSchema.text(`word${paragraphIndex}-${wordIndex} `, marks);
        }),
      ),
    );
    const source = doc.create(null, blocks);
    const projection = projectDocument(source);
    expect(projection.split('\n')).toHaveLength(100);
    expect(projection).toContain('word99-49');

    const edited = projection.replace('word0-0', 'word0-zero');
    const reconciled = applyPlainTextEdit(source, edited);
    expect(projectDocument(reconciled)).toBe(edited);
    expect(reconciled.firstChild?.attrs['align']).toBe('center');
    expect(
      textNodeContaining(reconciled, 'word0-zero').marks.map((mark) => mark.type.name),
    ).toEqual(['bold']);

    expect(parseDocument(serializeDocument(source)).eq(source)).toBe(true);
  });

  it('renders the expanded marks without raw HTML injection', () => {
    const doc = linoteSchema.nodes['doc'];
    const paragraph = linoteSchema.nodes['paragraph'];
    const strike = linoteSchema.marks['strike'];
    const highlight = linoteSchema.marks['highlight'];
    const family = linoteSchema.marks['font_family'];
    if (!doc || !paragraph || !strike || !highlight || !family) throw new Error('schema');

    const html = renderDocumentToHtml(
      doc.create(null, [
        paragraph.create({ align: 'center' }, [
          linoteSchema.text('safe <text>', [
            strike.create(),
            highlight.create({ color: '#fff59d' }),
            family.create({ family: 'mono' }),
          ]),
        ]),
      ]),
    );

    expect(html).toContain('text-align: center');
    expect(html).toContain('<s>');
    expect(html).toContain('background-color: #fff59d');
    expect(html).toContain('color: #101318');
    expect(html).toContain('font-family:');
    expect(html).toContain('&lt;text&gt;');
  });
});

describe('internal document serialization', () => {
  it('round-trips every supported node and mark', () => {
    const document = createSampleDocument();
    const restored = parseDocument(serializeDocument(document));

    expect(restored.eq(document)).toBe(true);
    expect(markTypes(textNodeContaining(restored, 'canonical document'))).toEqual(['bold']);
    expect(textNodeContaining(restored, 'links and underlines').marks).toHaveLength(2);
  });

  it('writes a versioned envelope', () => {
    const envelope: unknown = JSON.parse(serializeDocument(createSampleDocument()));
    expect(envelope).toMatchObject({
      format: INTERNAL_DOCUMENT_FORMAT,
      formatVersion: 1,
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
    });
    expect(DOCUMENT_SCHEMA_VERSION).toBe(2);
  });

  it('still loads version 1 documents with schema defaults', () => {
    const envelope = JSON.parse(serializeDocument(createSampleDocument())) as Record<
      string,
      unknown
    >;
    envelope['schemaVersion'] = 1;

    const restored = parseDocument(JSON.stringify(envelope));
    expect(restored.eq(createSampleDocument())).toBe(true);
    expect(restored.firstChild?.attrs['align']).toBe('left');
  });

  it('rejects documents containing unsafe links or invalid attributes', () => {
    const unsafe = {
      format: INTERNAL_DOCUMENT_FORMAT,
      formatVersion: 1,
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      document: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { align: 'left' },
            content: [
              {
                type: 'text',
                marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
                text: 'click',
              },
            ],
          },
        ],
      },
    };
    expect(() => parseDocument(JSON.stringify(unsafe))).toThrow(/unsafe|malformed/i);

    const badAlignment = {
      ...unsafe,
      document: { type: 'doc', content: [{ type: 'paragraph', attrs: { align: 'justify' } }] },
    };
    expect(() => parseDocument(JSON.stringify(badAlignment))).toThrow(DocumentFormatError);
  });

  it.each([
    ['not JSON', 'not json', 'valid JSON'],
    [
      'wrong format',
      JSON.stringify({ format: 'other', formatVersion: 1, schemaVersion: 1 }),
      'format',
    ],
    [
      'wrong format version',
      JSON.stringify({
        format: INTERNAL_DOCUMENT_FORMAT,
        formatVersion: 99,
        schemaVersion: DOCUMENT_SCHEMA_VERSION,
        document: { type: 'doc', content: [{ type: 'paragraph' }] },
      }),
      'format version',
    ],
    [
      'wrong schema version',
      JSON.stringify({
        format: INTERNAL_DOCUMENT_FORMAT,
        formatVersion: 1,
        schemaVersion: 99,
        document: { type: 'doc', content: [{ type: 'paragraph' }] },
      }),
      'schema version',
    ],
    [
      'invalid document structure',
      JSON.stringify({
        format: INTERNAL_DOCUMENT_FORMAT,
        formatVersion: 1,
        schemaVersion: DOCUMENT_SCHEMA_VERSION,
        document: { type: 'doc', content: [{ type: 'unknown_block' }] },
      }),
      'schema',
    ],
  ])('rejects %s', (_label, payload, expectedMessage) => {
    expect(() => parseDocument(payload)).toThrow(DocumentFormatError);
    expect(() => parseDocument(payload)).toThrow(new RegExp(expectedMessage, 'i'));
  });
});

describe('HTML rendering for the validation harness', () => {
  it('renders marks and lists', () => {
    const html = renderDocumentToHtml(createSampleDocument());
    expect(html).toContain('<h2>LiNote document model</h2>');
    expect(html).toContain('<strong>canonical document</strong>');
    expect(html).toContain('<em>formatting</em>');
    expect(html).toContain('<ul>');
    expect(html).toContain('style="color: #1d4ed8"');
  });

  it('escapes content and drops unsafe link protocols', () => {
    const unsafe = linoteSchema.marks['link']?.create({ href: 'javascript:alert(1)' });
    const document = documentOf(
      paragraph(
        text('<script>alert(1)</script>'),
        unsafe ? linoteSchema.text('link', [unsafe]) : text('link'),
      ),
    );
    const html = renderDocumentToHtml(document);

    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('javascript:');
  });
});
