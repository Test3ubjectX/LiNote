import { describe, expect, it } from 'vitest';
import {
  createDocumentFromLines,
  documentFromBlocks,
  flattenDocument,
  projectDocument,
} from '../model/document';
import { markdownCodec } from './markdown';

function inline(text: string, marks: readonly string[] = []) {
  return {
    text,
    marks: marks.map((type) => ({
      type,
      attrs:
        type === 'link'
          ? { href: 'https://example.com/page' }
          : type === 'text_color'
            ? { color: '#123456' }
            : type === 'highlight'
              ? { color: '#fef08a' }
              : type === 'font_family'
                ? { family: 'serif' }
                : type === 'font_size'
                  ? { size: '18px' }
                  : {},
    })),
  };
}

function texts(document: ReturnType<typeof documentFromBlocks>): string[] {
  return flattenDocument(document).map((block) => block.runs.map((run) => run.text).join(''));
}

function blockKinds(document: ReturnType<typeof documentFromBlocks>): string[] {
  return flattenDocument(document).map((block) =>
    block.descriptor.kind === 'list_item'
      ? `${block.descriptor.kind}:${block.descriptor.listType}`
      : block.descriptor.kind,
  );
}

describe('Markdown codec', () => {
  it('exports the supported CommonMark/GFM subset', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'heading', level: 2, align: 'left' },
        runs: [inline('Title')],
      },
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [
          inline('Bold', ['bold']),
          inline(' and '),
          inline('Italic', ['italic']),
          inline(' and '),
          inline('Gone', ['strike']),
          inline(' and '),
          inline('a link', ['link']),
        ],
      },
      {
        descriptor: { kind: 'list_item', listType: 'bullet', align: 'left' },
        runs: [inline('One')],
      },
      {
        descriptor: { kind: 'list_item', listType: 'bullet', align: 'left' },
        runs: [inline('Two')],
      },
      {
        descriptor: { kind: 'list_item', listType: 'ordered', align: 'left' },
        runs: [inline('First')],
      },
      {
        descriptor: { kind: 'list_item', listType: 'ordered', align: 'left' },
        runs: [inline('Second')],
      },
    ]);

    const encoded = markdownCodec.encode(document);
    expect(encoded.loss.hasLoss).toBe(false);
    expect(encoded.text).toContain('## Title');
    expect(encoded.text).toContain('**Bold**');
    expect(encoded.text).toContain('*Italic*');
    expect(encoded.text).toContain('~~Gone~~');
    expect(encoded.text).toContain('[a link](<https://example.com/page>)');
    expect(encoded.text).toContain('- One\n- Two');
    expect(encoded.text).toContain('1. First\n2. Second');
  });

  it('strips a UTF-8 BOM and accepts CRLF input', () => {
    const decoded = markdownCodec.decode('\uFEFF# Heading\r\n\r\nBody\r\n');
    expect(texts(decoded.document)).toEqual(['Heading', 'Body']);
  });

  it('rejects NUL and other control characters', () => {
    expect(() => markdownCodec.decode('bad\u0000text')).toThrow(/control characters/);
    expect(() => markdownCodec.decode('bad\u0007text')).toThrow(/control characters/);
  });

  it('imports paragraphs, headings, emphasis, lists, and links', () => {
    const decoded = markdownCodec.decode(
      '# Heading\n\n## Second\n\n**bold** and *italic* and ~~struck~~ and [link](https://example.com/)\n\n- one\n- two\n\n1. first\n2. second\n',
    );

    expect(texts(decoded.document)).toEqual([
      'Heading',
      'Second',
      'bold and italic and struck and link',
      'one',
      'two',
      'first',
      'second',
    ]);
    expect(blockKinds(decoded.document)).toEqual([
      'heading',
      'heading',
      'paragraph',
      'list_item:bullet',
      'list_item:bullet',
      'list_item:ordered',
      'list_item:ordered',
    ]);

    const runs = flattenDocument(decoded.document)[2]?.runs ?? [];
    expect(runs[0]?.marks.map((mark) => mark.type)).toEqual(['bold']);
    expect(runs[1]?.text).toBe(' and ');
    expect(runs[2]?.marks.map((mark) => mark.type)).toEqual(['italic']);
    expect(runs[3]?.text).toBe(' and ');
    expect(runs[4]?.marks.map((mark) => mark.type)).toEqual(['strike']);
    expect(runs[5]?.text).toBe(' and ');
    expect(runs[6]?.marks).toContainEqual({
      type: 'link',
      attrs: { href: 'https://example.com/' },
    });
  });

  it('round-trips nested bold and italic marks', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [inline('both', ['bold', 'italic'])],
      },
    ]);
    const decoded = markdownCodec.decode(markdownCodec.encode(document).text);
    const marks = flattenDocument(decoded.document)[0]?.runs[0]?.marks ?? [];
    expect(marks.map((mark) => mark.type)).toEqual(['bold', 'italic']);
    expect(texts(decoded.document)).toEqual(['both']);
  });

  it('escapes Markdown syntax and protects line-start list markers', () => {
    const samples = [
      '*stars* _under_ [brackets] <tag> #hash | pipe ~tilde \\ slash',
      '- not a list',
      '+ not a list either',
      '1. not numbered',
      '    four leading spaces',
      '  - indented marker',
      '---',
      '===',
      'well-known = value',
    ];
    for (const sample of samples) {
      const document = documentFromBlocks([
        { descriptor: { kind: 'paragraph', align: 'left' }, runs: [inline(sample)] },
      ]);
      const text = markdownCodec.encode(document).text;
      const decoded = markdownCodec.decode(text);
      expect(texts(decoded.document)).toEqual([sample]);
      expect(blockKinds(decoded.document)).toEqual(['paragraph']);
    }
  });

  it('imports headings 4–6 as paragraphs with a warning', () => {
    const decoded = markdownCodec.decode('#### Deep\n\n##### Deeper\n');
    expect(blockKinds(decoded.document)).toEqual(['paragraph', 'paragraph']);
    expect(decoded.warnings.join(' ')).toMatch(/Headings 4–6/);
  });

  it('never interprets raw HTML as markup', () => {
    const decoded = markdownCodec.decode('<strong>bold?</strong> <script>alert(1)</script>');
    expect(texts(decoded.document)).toEqual(['<strong>bold?</strong> <script>alert(1)</script>']);
    expect(flattenDocument(decoded.document)[0]?.runs.every((run) => run.marks.length === 0)).toBe(
      true,
    );
  });

  it('rejects unsafe link schemes and leaves malformed links as text', () => {
    expect(() => markdownCodec.decode('[click](javascript:alert(1))')).toThrow(/unsafe link/);
    expect(() => markdownCodec.decode('[file](file:///etc/passwd)')).toThrow(/unsafe link/);
    expect(() => markdownCodec.decode('[relative](/home/user)')).toThrow(/unsafe link/);

    const malformed = markdownCodec.decode('[broken](http://');
    expect(texts(malformed.document)).toEqual(['[broken](http://']);
  });

  it('flattens nested and loose lists into the flat schema', () => {
    const decoded = markdownCodec.decode('- one\n  - nested\n\n- loose\n\n  second paragraph\n');
    expect(blockKinds(decoded.document)).toEqual([
      'list_item:bullet',
      'list_item:bullet',
      'list_item:bullet',
      'list_item:bullet',
    ]);
    expect(texts(decoded.document)).toEqual(['one', 'nested', 'loose', 'second paragraph']);
  });

  it('terminates safely on deeply nested lists', () => {
    const text = Array.from(
      { length: 60 },
      (_, index) => `${'  '.repeat(index)}- item ${index + 1}`,
    ).join('\n');
    const decoded = markdownCodec.decode(text);
    expect(flattenDocument(decoded.document).length).toBeGreaterThan(0);
    expect(projectDocument(decoded.document)).toContain('item 60');
  });

  it('flattens deeply nested blockquotes without dropping their text', () => {
    const text = Array.from(
      { length: 60 },
      (_, index) => `${'>'.repeat(index + 1)} quoted ${index + 1}`,
    ).join('\n');
    const decoded = markdownCodec.decode(text);
    const content = projectDocument(decoded.document);
    expect(content).toContain('quoted 1');
    expect(content).toContain('quoted 60');
  });

  it('keeps code blocks and tables as readable text without executing anything', () => {
    const decoded = markdownCodec.decode(
      '```\nconst x = 1;\n```\n\n| A | B |\n| - | - |\n| 1 | 2 |\n',
    );
    const content = projectDocument(decoded.document);
    expect(content).toContain('const x = 1;');
    expect(content).toContain('A');
    expect(content).toContain('2');
    expect(decoded.warnings.join(' ')).toMatch(/literal|paragraphs/);
  });

  it('reports formatting that Markdown cannot represent', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'paragraph', align: 'center' },
        runs: [
          inline('under', ['underline']),
          inline(' colour', ['text_color']),
          inline(' mark', ['highlight']),
          inline(' font', ['font_family']),
          inline(' size', ['font_size']),
        ],
      },
    ]);
    const loss = markdownCodec.encode(document).loss;
    expect(loss.hasLoss).toBe(true);
    expect(loss.features).toEqual([
      'Underline',
      'Text colour',
      'Highlight',
      'Font family',
      'Font size',
      'Paragraph alignment',
    ]);
  });

  it('reports empty paragraphs that Markdown collapses', () => {
    const document = documentFromBlocks([
      { descriptor: { kind: 'paragraph', align: 'left' }, runs: [inline('a')] },
      { descriptor: { kind: 'paragraph', align: 'left' }, runs: [] },
      { descriptor: { kind: 'paragraph', align: 'left' }, runs: [inline('b')] },
    ]);
    expect(markdownCodec.encode(document).loss.features).toContain('Empty paragraphs');
  });

  it('does not warn when only supported formatting is present', () => {
    const document = documentFromBlocks([
      { descriptor: { kind: 'heading', level: 1, align: 'left' }, runs: [inline('Title')] },
      { descriptor: { kind: 'paragraph', align: 'left' }, runs: [inline('bold', ['bold'])] },
      {
        descriptor: { kind: 'list_item', listType: 'bullet', align: 'left' },
        runs: [inline('item')],
      },
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [inline('link', ['link'])],
      },
    ]);
    expect(markdownCodec.encode(document).loss.hasLoss).toBe(false);
  });

  it('handles empty documents without inventing content', () => {
    const empty = markdownCodec.decode('');
    expect(texts(empty.document)).toEqual(['']);
    expect(markdownCodec.encode(empty.document).text).toBe('');
    expect(markdownCodec.encode(createDocumentFromLines([''])).text).toBe('');
  });

  it('round-trips a mixed document without dropping text', () => {
    const document = documentFromBlocks([
      { descriptor: { kind: 'heading', level: 3, align: 'left' }, runs: [inline('Notes')] },
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [inline('Plain '), inline('bold', ['bold']), inline(' tail')],
      },
      {
        descriptor: { kind: 'list_item', listType: 'ordered', align: 'left' },
        runs: [inline('first')],
      },
      {
        descriptor: { kind: 'list_item', listType: 'ordered', align: 'left' },
        runs: [inline('second')],
      },
    ]);
    const decoded = markdownCodec.decode(markdownCodec.encode(document).text);
    expect(texts(decoded.document)).toEqual(['Notes', 'Plain bold tail', 'first', 'second']);
    expect(blockKinds(decoded.document)).toEqual([
      'heading',
      'paragraph',
      'list_item:ordered',
      'list_item:ordered',
    ]);
  });
});
