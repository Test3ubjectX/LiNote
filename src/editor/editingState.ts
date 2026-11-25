import { history, redo, undo } from 'prosemirror-history';
import type { Node as PMNode } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import type { Command, Transaction } from 'prosemirror-state';

/** Creates an editing state with history so mode switches can be undone as one step. */
export function createEditingState(document: PMNode): EditorState {
  return EditorState.create({ doc: document, plugins: [history()] });
}

/**
 * Replaces the whole canonical document as a single transactional step. Using a
 * transaction rather than swapping the document keeps undo/redo and the Mode
 * Switch guarantee that the previous canonical state is still recoverable.
 */
export function replaceDocument(state: EditorState, document: PMNode): EditorState {
  if (document.eq(state.doc)) return state;
  const transaction = state.tr.replaceWith(0, state.doc.content.size, document.content);
  return state.apply(transaction);
}

function applyHistoryCommand(state: EditorState, command: Command): EditorState | null {
  let transaction: Transaction | null = null;
  command(state, (dispatched) => {
    transaction = dispatched;
  });
  return transaction ? state.apply(transaction) : null;
}

export function undoEdit(state: EditorState): EditorState | null {
  return applyHistoryCommand(state, undo);
}

export function redoEdit(state: EditorState): EditorState | null {
  return applyHistoryCommand(state, redo);
}
