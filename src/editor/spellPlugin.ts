import { Plugin, PluginKey } from 'prosemirror-state';
import type { EditorState, Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import type { Node as PMNode } from 'prosemirror-model';
import { spellWordRanges } from './search';

interface SpellState {
  readonly words: ReadonlySet<string>;
  readonly decorations: DecorationSet;
}

export const spellPluginKey = new PluginKey<SpellState>('linote-spellcheck');

function buildDecorations(document: PMNode, words: ReadonlySet<string>): DecorationSet {
  if (words.size === 0) return DecorationSet.empty;
  const decorations: Decoration[] = [];
  document.descendants((node, position) => {
    if (!node.isText || !node.text || node.marks.some((mark) => mark.type.name === 'link')) {
      return true;
    }
    const text = node.text;
    for (const range of spellWordRanges(text)) {
      const word = text.slice(range.start, range.end);
      if (!words.has(word.toLocaleLowerCase())) continue;
      decorations.push(
        Decoration.inline(position + range.start, position + range.end, {
          class: 'spell-error',
          'data-spell-word': word,
        }),
      );
    }
    return true;
  });
  return DecorationSet.create(document, decorations);
}

export function spellPlugin(): Plugin<SpellState> {
  return new Plugin<SpellState>({
    key: spellPluginKey,
    state: {
      init: () => ({ words: new Set(), decorations: DecorationSet.empty }),
      apply(transaction, value, _oldState, newState) {
        const words = transaction.getMeta(spellPluginKey) as ReadonlySet<string> | undefined;
        if (words) {
          return { words, decorations: buildDecorations(newState.doc, words) };
        }
        if (transaction.docChanged) {
          return { words: value.words, decorations: buildDecorations(newState.doc, value.words) };
        }
        return value;
      },
    },
    props: {
      decorations(state) {
        return spellPluginKey.getState(state)?.decorations ?? null;
      },
    },
  });
}

export function setSpellWords(transaction: Transaction, words: ReadonlySet<string>): Transaction {
  return transaction.setMeta(spellPluginKey, words);
}

export function spellWordAt(
  state: EditorState,
  offset: number,
): { word: string; from: number; to: number } | null {
  const resolved = state.doc.resolve(Math.min(Math.max(offset, 0), state.doc.content.size));
  const parent = resolved.parent;
  if (!parent.isTextblock) return null;
  const text = parent.textContent;
  const local = resolved.parentOffset;
  const range = spellWordRanges(text).find(
    (candidate) => candidate.start <= local && local <= candidate.end,
  );
  if (!range) return null;
  return {
    word: text.slice(range.start, range.end),
    from: resolved.start() + range.start,
    to: resolved.start() + range.end,
  };
}
