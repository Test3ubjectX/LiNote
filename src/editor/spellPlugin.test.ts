import { describe, expect, it } from 'vitest';
import { documentFromBlocks } from './model/document';
import { createDocumentEditorState } from './editorState';
import { spellPluginKey, spellWordAt } from './spellPlugin';

function stateForDocument(document: ReturnType<typeof documentFromBlocks>) {
  return createDocumentEditorState(document);
}

describe('spell decorations', () => {
  it('underlines only words in the misspelled set without changing the document', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [{ text: 'hello wrld', marks: [] }],
      },
    ]);
    const state = stateForDocument(document);
    const next = state.apply(state.tr.setMeta(spellPluginKey, new Set(['wrld'])));
    expect(next.doc.eq(document)).toBe(true);
    const decorations = spellPluginKey.getState(next)?.decorations.find() ?? [];
    expect(decorations).toHaveLength(1);
    expect(decorations[0]?.from).toBe(7);
    expect(decorations[0]?.to).toBe(11);
  });

  it('does not decorate link text', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [
          { text: 'wrld ', marks: [] },
          {
            text: 'wrld',
            marks: [{ type: 'link', attrs: { href: 'https://example.com/' } }],
          },
        ],
      },
    ]);
    const state = stateForDocument(document);
    const next = state.apply(state.tr.setMeta(spellPluginKey, new Set(['wrld'])));
    const decorations = spellPluginKey.getState(next)?.decorations.find() ?? [];
    expect(decorations).toHaveLength(1);
  });

  it('finds the word at the context-menu position', () => {
    const document = documentFromBlocks([
      {
        descriptor: { kind: 'paragraph', align: 'left' },
        runs: [{ text: 'hello wrld', marks: [] }],
      },
    ]);
    const state = stateForDocument(document);
    expect(spellWordAt(state, 8)).toEqual({ word: 'wrld', from: 7, to: 11 });
    expect(spellWordAt(state, 0)).toBeNull();
  });

  it('rebuilds decorations after the document changes', () => {
    const document = documentFromBlocks([
      { descriptor: { kind: 'paragraph', align: 'left' }, runs: [{ text: 'wrld', marks: [] }] },
    ]);
    let state = stateForDocument(document);
    state = state.apply(state.tr.setMeta(spellPluginKey, new Set(['wrld'])));
    state = state.apply(state.tr.insertText('hello ', 1));
    const decorations = spellPluginKey.getState(state)?.decorations.find() ?? [];
    expect(decorations).toHaveLength(1);
    expect(decorations[0]?.from).toBe(7);
  });
});
