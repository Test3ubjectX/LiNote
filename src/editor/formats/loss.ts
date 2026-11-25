import type { Node as PMNode } from 'prosemirror-model';
import { flattenDocument } from '../model/document';
import type { FileFormat, FormattingLoss } from './types';

const MARK_LABELS: Readonly<Record<string, string>> = {
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strike: 'Strikethrough',
  text_color: 'Text colour',
  highlight: 'Highlight',
  font_family: 'Font family',
  font_size: 'Font size',
  link: 'Hyperlinks',
};

/** Markdown can represent this subset; everything else is omitted on export. */
const MARKDOWN_MARKS = new Set(['bold', 'italic', 'strike', 'link']);

const FEATURE_ORDER = [
  'Bold',
  'Italic',
  'Underline',
  'Strikethrough',
  'Text colour',
  'Highlight',
  'Font family',
  'Font size',
  'Hyperlinks',
  'Headings',
  'Lists',
  'Paragraph alignment',
  'Empty paragraphs',
];

/**
 * Reports which canonical formatting an external format cannot represent.
 * This is intentionally independent from the React UI so warning behaviour can
 * be tested directly and never shown for a document that loses nothing.
 */
export function detectFormattingLoss(document: PMNode, format: FileFormat): FormattingLoss {
  const features = new Set<string>();
  const blocks = flattenDocument(document);

  for (const block of blocks) {
    if (
      format === 'md' &&
      blocks.length > 1 &&
      block.descriptor.kind === 'paragraph' &&
      block.runs.every((run) => run.text.length === 0)
    ) {
      // Markdown collapses blank lines between blocks, so empty paragraphs cannot
      // be represented reliably.
      features.add('Empty paragraphs');
    }
    if (format === 'txt') {
      if (block.descriptor.kind === 'heading') features.add('Headings');
      if (block.descriptor.kind === 'list_item') features.add('Lists');
    }
    if (block.descriptor.align !== 'left') features.add('Paragraph alignment');

    for (const run of block.runs) {
      for (const mark of run.marks) {
        if (format === 'md' && MARKDOWN_MARKS.has(mark.type)) continue;
        const label = MARK_LABELS[mark.type];
        if (label) features.add(label);
      }
    }
  }

  const ordered = FEATURE_ORDER.filter((feature) => features.has(feature));
  return { hasLoss: ordered.length > 0, features: ordered };
}
