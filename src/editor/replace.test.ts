import { describe, expect, it } from 'vitest';
import { undo } from 'prosemirror-history';
import { documentFromBlocks, flattenDocument } from './model/document';
import { createDocumentEditorState } from './editorState';
import { findRichMatches } from './search';
import { replaceRichMatches } from './replace';

const options = { caseSensitive: false, wholeWord: false };

describe('rich-text replacement', () => {
  it('replaces all matches in one transaction and preserves untouched formatting', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [
          { text: 'bold target', marks: [{ type: 'bold', attrs: {} }] },
          { text: ' and plain target', marks: [] },
        ],
      },
    ]);
    const state = createDocumentEditorState(document);
    const matches = findRichMatches(state.doc, 'target', options);
    expect(matches).toHaveLength(2);

    const next = state.apply(replaceRichMatches(state, matches, 'value'));
    const runs = flattenDocument(next.doc)[0]?.runs ?? [];
    expect(runs).toEqual([
      { text: 'bold value', marks: [{ type: 'bold', attrs: {} }] },
      { text: ' and plain value', marks: [] },
    ]);

    let undone = next;
    undo(next, (transaction) => {
      undone = next.apply(transaction);
    });
    expect(undone.doc.eq(document)).toBe(true);
  });

  it('deletes matches when the replacement is empty', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [{ text: 'one two one', marks: [] }],
      },
    ]);
    const state = createDocumentEditorState(document);
    const matches = findRichMatches(state.doc, 'one ', options);
    const next = state.apply(replaceRichMatches(state, matches, ''));
    expect(next.doc.textContent).toBe('two one');
  });

  it('does not touch text or marks outside the matches', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'heading', level: 2, align: 'center' },
        runs: [
          { text: 'Title', marks: [{ type: 'italic', attrs: {} }] },
          { text: ' target', marks: [] },
        ],
      },
    ]);
    const state = createDocumentEditorState(document);
    const matches = findRichMatches(state.doc, 'target', options);
    const next = state.apply(replaceRichMatches(state, matches, 'replacement'));
    expect(flattenDocument(next.doc)[0]?.descriptor).toEqual({
      kind: 'heading',
      level: 2,
      align: 'center',
    });
    expect(flattenDocument(next.doc)[0]?.runs[0]?.marks).toEqual([{ type: 'italic', attrs: {} }]);
  });
});
