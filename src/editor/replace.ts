import type { EditorState, Transaction } from 'prosemirror-state';
import type { RichSearchMatch } from './search';

/**
 * Builds one undoable transaction for all rich-text replacements. Each inserted
 * text inherits the marks at the start of the text it replaces; untouched text
 * keeps its own formatting. Replacements are applied from the end so original
 * positions remain valid.
 */
export function replaceRichMatches(
  state: EditorState,
  matches: readonly RichSearchMatch[],
  replacement: string,
): Transaction {
  let transaction = state.tr;
  for (const match of [...matches].reverse()) {
    if (replacement.length === 0) {
      transaction = transaction.delete(match.from, match.to);
      continue;
    }
    const marks = state.doc.resolve(match.from).marks();
    transaction = transaction.replaceWith(
      match.from,
      match.to,
      state.schema.text(replacement, marks),
    );
  }
  return transaction;
}
