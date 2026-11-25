import { Schema } from 'prosemirror-model';
import type { MarkSpec, NodeSpec } from 'prosemirror-model';

/**
 * Phase 0 schema for the editor proof of concept.
 *
 * It intentionally mirrors a small ProseMirror/Tiptap subset instead of the final
 * LiNote schema: paragraphs, headings 1-3, flat bullet/ordered lists, and the marks
 * the product brief calls out (bold, italic, underline, link, colour, font size).
 * Nested lists and blockquotes are deliberately absent until Phase 2 defines how
 * plain-text reconciliation should treat them.
 */
const nodes: Record<string, NodeSpec> = {
  doc: {
    content: 'block+',
  },
  paragraph: {
    content: 'inline*',
    group: 'block',
    parseDOM: [{ tag: 'p' }],
    toDOM: () => ['p', 0],
  },
  heading: {
    attrs: { level: { default: 1 } },
    content: 'inline*',
    group: 'block',
    defining: true,
    parseDOM: [
      { tag: 'h1', attrs: { level: 1 } },
      { tag: 'h2', attrs: { level: 2 } },
      { tag: 'h3', attrs: { level: 3 } },
    ],
    toDOM: (node) => [`h${String(node.attrs.level)}`, 0],
  },
  bullet_list: {
    content: 'list_item+',
    group: 'block',
    parseDOM: [{ tag: 'ul' }],
    toDOM: () => ['ul', 0],
  },
  ordered_list: {
    attrs: { order: { default: 1 } },
    content: 'list_item+',
    group: 'block',
    parseDOM: [{ tag: 'ol' }],
    toDOM: () => ['ol', 0],
  },
  list_item: {
    // Flat lists keep the projection model one line per item in Phase 0.
    content: 'paragraph+',
    defining: true,
    parseDOM: [{ tag: 'li' }],
    toDOM: () => ['li', 0],
  },
  text: {
    group: 'inline',
  },
};

const marks: Record<string, MarkSpec> = {
  bold: {
    parseDOM: [{ tag: 'strong' }, { tag: 'b' }],
    toDOM: () => ['strong', 0],
  },
  italic: {
    parseDOM: [{ tag: 'em' }, { tag: 'i' }],
    toDOM: () => ['em', 0],
  },
  underline: {
    parseDOM: [{ tag: 'u' }],
    toDOM: () => ['u', 0],
  },
  link: {
    attrs: { href: {} },
    inclusive: false,
    parseDOM: [
      {
        tag: 'a[href]',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          const href = node.getAttribute('href');
          return href ? { href } : false;
        },
      },
    ],
    toDOM: (mark) => [
      'a',
      { href: String(mark.attrs.href), rel: 'noopener noreferrer', target: '_blank' },
      0,
    ],
  },
  text_color: {
    attrs: { color: {} },
    parseDOM: [
      {
        tag: 'span[style]',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          return node.style.color ? { color: node.style.color } : false;
        },
      },
    ],
    toDOM: (mark) => ['span', { style: `color: ${String(mark.attrs.color)}` }, 0],
  },
  font_size: {
    attrs: { size: {} },
    parseDOM: [
      {
        tag: 'span[style]',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          return node.style.fontSize ? { size: node.style.fontSize } : false;
        },
      },
    ],
    toDOM: (mark) => ['span', { style: `font-size: ${String(mark.attrs.size)}` }, 0],
  },
};

export const linoteSchema = new Schema({ nodes, marks });

export const BLOCK_NODE_NAMES = ['paragraph', 'heading', 'bullet_list', 'ordered_list'] as const;
export const MARK_NAMES = [
  'bold',
  'italic',
  'underline',
  'link',
  'text_color',
  'font_size',
] as const;
