import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createDocumentEditorState } from '../../editor/editorState';
import { createEmptyDocument, documentFromBlocks } from '../../editor/model/document';
import type { EditorSession } from '../workspace/useWorkspace';
import { PrintDocument, printHtmlForSession } from './PrintDocument';

function sessionFor(
  document: ReturnType<typeof documentFromBlocks>,
  mode: 'rich' | 'plain' = 'rich',
  draft = '',
): EditorSession {
  return {
    state: createDocumentEditorState(document),
    baseline: document,
    revision: 0,
    mode,
    draft,
    projection: mode === 'plain' ? draft : '',
    dirty: false,
    zoom: 100,
    plainAnchor: 0,
    plainCaret: 0,
    scrollTop: 0,
    viewDirty: false,
    saveStatus: 'saved',
    external: null,
    externalDirty: false,
  };
}

describe('print document rendering', () => {
  it('renders headings, formatting, lists, links, and Unicode to escaped HTML', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'heading', level: 1, align: 'left' },
        runs: [{ text: 'Grüße & <Notes>', marks: [] }],
      },
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [
          { text: 'bold', marks: [{ type: 'bold', attrs: {} }] },
          { text: ' italic', marks: [{ type: 'italic', attrs: {} }] },
          { text: ' underline', marks: [{ type: 'underline', attrs: {} }] },
          { text: ' strike', marks: [{ type: 'strike', attrs: {} }] },
          {
            text: ' link',
            marks: [{ type: 'link', attrs: { href: 'https://example.com/' } }],
          },
          { text: ' <script>alert(1)</script>', marks: [] },
        ],
      },
      {
        descriptor: { kind: 'list_item', listType: 'bullet', align: 'left' },
        runs: [{ text: 'item', marks: [] }],
      },
    ]);

    const html = printHtmlForSession(sessionFor(document));
    expect(html).toContain('<h1>Grüße &amp; &lt;Notes&gt;</h1>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em> italic</em>');
    expect(html).toContain('<u> underline</u>');
    expect(html).toContain('<s> strike</s>');
    expect(html).toContain('href="https://example.com/"');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('<ul><li><p>item</p></li></ul>');
    expect(html).not.toContain('spell-error');
    expect(html).not.toContain('search-match');
    expect(html).not.toContain('app-shell');
  });

  it('renders plain mode as preformatted text', () => {
    const html = printHtmlForSession(
      sessionFor(createEmptyDocument(), 'plain', 'line one\n<line two>'),
    );
    expect(html).toBe('<pre class="print-plain">line one\n&lt;line two&gt;</pre>');
  });

  it('renders an empty document without application UI', () => {
    const html = printHtmlForSession(sessionFor(createEmptyDocument()));
    expect(html).toBe('<p></p>');
  });

  it('portals the print document to the body', () => {
    render(<PrintDocument html="<p>Printable</p>" />);
    expect(screen.getByText('Printable')).toBeInTheDocument();
    expect(document.querySelector('body > .print-document')).not.toBeNull();
  });
});
