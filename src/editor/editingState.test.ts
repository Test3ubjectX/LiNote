import { describe, expect, it } from 'vitest';
import { applyPlainTextEdit, createSampleDocument, projectDocument } from './model/document';
import { createEditingState, redoEdit, replaceDocument, undoEdit } from './editingState';

describe('editing state and history', () => {
  it('returns the same state for an unchanged document', () => {
    const state = createEditingState(createSampleDocument());
    expect(replaceDocument(state, state.doc)).toBe(state);
  });

  it('undoes and redoes a whole-document replacement as one step', () => {
    const original = createSampleDocument();
    const edited = applyPlainTextEdit(
      original,
      projectDocument(original).replace('canonical document', 'CANONICAL DOCUMENT'),
    );
    const state = replaceDocument(createEditingState(original), edited);

    const undone = undoEdit(state);
    expect(undone).not.toBeNull();
    expect(undone?.doc.eq(original)).toBe(true);

    const redone = undone ? redoEdit(undone) : null;
    expect(redone?.doc.eq(edited)).toBe(true);
  });

  it('reports nothing to undo or redo when history is empty', () => {
    const state = createEditingState(createSampleDocument());
    expect(undoEdit(state)).toBeNull();
    expect(redoEdit(state)).toBeNull();
  });

  it('keeps the canonical document recoverable after plain-mode edits', () => {
    const original = createSampleDocument();
    const state = replaceDocument(
      createEditingState(original),
      applyPlainTextEdit(original, 'A completely different note'),
    );

    expect(state.doc.eq(original)).toBe(false);
    const undone = undoEdit(state);
    expect(undone?.doc.eq(original)).toBe(true);
    expect(undone ? projectDocument(undone.doc) : '').toBe(projectDocument(original));
  });
});
