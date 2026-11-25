import { Schema } from 'prosemirror-model';
import type { DOMOutputSpec, Node as PMNode, MarkSpec, NodeSpec } from 'prosemirror-model';
import { isSafeLinkHref } from './links';
import {
  fontFamilyStack,
  isAlignment,
  isFontFamilyId,
  normalizeFontSize,
  normalizeHexColour,
  readableTextColour,
} from './textStyle';
import type { Alignment } from './textStyle';

/**
 * Production LiNote schema (schema version 2).
 *
 * Scope is deliberately narrow: paragraphs, headings 1-3, flat bullet/ordered
 * lists, and inline marks the product actually offers. Nested lists, blockquotes,
 * tables, and images are not added just because ProseMirror could support them.
 */
function alignmentFromDom(node: HTMLElement): Alignment {
  return isAlignment(node.style.textAlign) ? node.style.textAlign : 'left';
}

function paragraphDOM(node: PMNode): DOMOutputSpec {
  const align = isAlignment(node.attrs['align']) ? node.attrs['align'] : 'left';
  return align === 'left' ? ['p', 0] : ['p', { style: `text-align: ${align}` }, 0];
}

function headingDOM(node: PMNode): DOMOutputSpec {
  const align = isAlignment(node.attrs['align']) ? node.attrs['align'] : 'left';
  const tag = `h${String(node.attrs['level'])}`;
  return align === 'left' ? [tag, 0] : [tag, { style: `text-align: ${align}` }, 0];
}

const alignAttrs = {
  align: {
    default: 'left',
    validate: (value: unknown) => isAlignment(value),
  },
};

const nodes: Record<string, NodeSpec> = {
  doc: {
    content: 'block+',
  },
  paragraph: {
    attrs: alignAttrs,
    content: 'inline*',
    group: 'block',
    parseDOM: [
      {
        tag: 'p',
        getAttrs: (node) => (typeof node === 'string' ? false : { align: alignmentFromDom(node) }),
      },
    ],
    toDOM: paragraphDOM,
  },
  heading: {
    attrs: {
      level: {
        default: 1,
        validate: (value: unknown) => value === 1 || value === 2 || value === 3,
      },
      ...alignAttrs,
    },
    content: 'inline*',
    group: 'block',
    defining: true,
    parseDOM: [
      {
        tag: 'h1',
        attrs: { level: 1 },
        getAttrs: (node) =>
          typeof node === 'string' ? false : { level: 1, align: alignmentFromDom(node) },
      },
      {
        tag: 'h2',
        attrs: { level: 2 },
        getAttrs: (node) =>
          typeof node === 'string' ? false : { level: 2, align: alignmentFromDom(node) },
      },
      {
        tag: 'h3',
        attrs: { level: 3 },
        getAttrs: (node) =>
          typeof node === 'string' ? false : { level: 3, align: alignmentFromDom(node) },
      },
    ],
    toDOM: headingDOM,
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
    // Flat lists keep one projection line per item and avoid nested-list semantics.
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
  strike: {
    parseDOM: [{ tag: 's' }, { tag: 'strike' }, { tag: 'del' }],
    toDOM: () => ['s', 0],
  },
  link: {
    attrs: {
      href: { validate: (value: unknown) => isSafeLinkHref(value) },
    },
    inclusive: false,
    parseDOM: [
      {
        tag: 'a[href]',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          const href = node.getAttribute('href');
          return isSafeLinkHref(href) ? { href } : false;
        },
      },
    ],
    toDOM: (mark) => [
      'a',
      {
        href: String(mark.attrs['href']),
        title: String(mark.attrs['href']),
        rel: 'noopener noreferrer nofollow',
        target: '_blank',
      },
      0,
    ],
  },
  text_color: {
    attrs: {
      color: { validate: (value: unknown) => normalizeHexColour(value) !== null },
    },
    parseDOM: [
      {
        tag: 'span[style]',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          const color = normalizeHexColour(node.style.color);
          return color ? { color } : false;
        },
      },
    ],
    toDOM: (mark) => [
      'span',
      { style: `color: ${normalizeHexColour(mark.attrs['color']) ?? '#000000'}` },
      0,
    ],
  },
  highlight: {
    attrs: {
      color: {
        default: '#fef08a',
        validate: (value: unknown) => normalizeHexColour(value) !== null,
      },
    },
    parseDOM: [
      {
        tag: 'span[style]',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          const color = normalizeHexColour(node.style.backgroundColor);
          return color ? { color } : false;
        },
      },
      { tag: 'mark' },
    ],
    toDOM: (mark) => {
      const background = normalizeHexColour(mark.attrs['color']) ?? '#fef08a';
      return [
        'span',
        {
          style: `background-color: ${background}; color: ${readableTextColour(background)}`,
          class: 'linote-highlight',
        },
        0,
      ];
    },
  },
  font_family: {
    attrs: {
      family: {
        default: 'sans',
        validate: (value: unknown) => isFontFamilyId(value),
      },
    },
    parseDOM: [],
    toDOM: (mark) => [
      'span',
      { style: `font-family: ${fontFamilyStack(mark.attrs['family'])}` },
      0,
    ],
  },
  font_size: {
    attrs: {
      size: { validate: (value: unknown) => normalizeFontSize(value) !== null },
    },
    parseDOM: [
      {
        tag: 'span[style]',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          const size = normalizeFontSize(node.style.fontSize);
          return size ? { size } : false;
        },
      },
    ],
    toDOM: (mark) => [
      'span',
      { style: `font-size: ${normalizeFontSize(mark.attrs['size']) ?? '15px'}` },
      0,
    ],
  },
};

export const linoteSchema = new Schema({ nodes, marks });

export const BLOCK_NODE_NAMES = ['paragraph', 'heading', 'bullet_list', 'ordered_list'] as const;
export const MARK_NAMES = [
  'bold',
  'italic',
  'underline',
  'strike',
  'link',
  'text_color',
  'highlight',
  'font_family',
  'font_size',
] as const;
