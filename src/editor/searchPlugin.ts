import type { Node as PMNode } from 'prosemirror-model';
import { Plugin, PluginKey } from 'prosemirror-state';
import type { EditorState, Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

export interface SearchHighlight {
  readonly from: number;
  readonly to: number;
}

interface SearchState {
  readonly decorations: DecorationSet;
  readonly count: number;
}

interface SearchMeta {
  readonly matches: readonly SearchHighlight[];
  readonly activeIndex: number;
}

export const searchPluginKey = new PluginKey<SearchState>('linote-search');

function buildDecorations(
  document: PMNode,
  matches: readonly SearchHighlight[],
  activeIndex: number,
): DecorationSet {
  if (matches.length === 0) return DecorationSet.empty;
  return DecorationSet.create(
    document,
    matches.map((match, index) =>
      Decoration.inline(match.from, match.to, {
        class: index === activeIndex ? 'search-match search-match-active' : 'search-match',
      }),
    ),
  );
}

export function searchPlugin(): Plugin<SearchState> {
  return new Plugin<SearchState>({
    key: searchPluginKey,
    state: {
      init: () => ({ decorations: DecorationSet.empty, count: 0 }),
      apply(transaction, value, _oldState, newState) {
        const meta = transaction.getMeta(searchPluginKey) as SearchMeta | undefined;
        if (meta) {
          return {
            decorations: buildDecorations(newState.doc, meta.matches, meta.activeIndex),
            count: meta.matches.length,
          };
        }
        if (transaction.docChanged) {
          return { decorations: DecorationSet.empty, count: 0 };
        }
        return value;
      },
    },
    props: {
      decorations(state) {
        return searchPluginKey.getState(state)?.decorations ?? null;
      },
    },
  });
}

export function setSearchHighlights(
  transaction: Transaction,
  matches: readonly SearchHighlight[],
  activeIndex: number,
): Transaction {
  return transaction.setMeta(searchPluginKey, { matches, activeIndex } satisfies SearchMeta);
}

export function searchHighlightCount(state: EditorState): number {
  return searchPluginKey.getState(state)?.count ?? 0;
}
