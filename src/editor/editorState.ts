import { baseKeymap, selectAll } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import type { Node as PMNode } from 'prosemirror-model';
import { EditorState, Plugin } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { splitListItem } from 'prosemirror-schema-list';
import {
  listItemType,
  toggleBold,
  toggleItalic,
  toggleList,
  toggleStrike,
  toggleUnderline,
} from './commands';
import { searchPlugin } from './searchPlugin';
import { spellPlugin } from './spellPlugin';

function placeholderPlugin(): Plugin {
  return new Plugin({
    props: {
      decorations(state) {
        const { doc, selection } = state;
        if (!selection.empty || doc.childCount !== 1) return null;
        const first = doc.firstChild;
        if (!first || first.type.name !== 'paragraph' || first.content.size !== 0) return null;
        return DecorationSet.create(doc, [
          Decoration.node(0, first.nodeSize, {
            class: 'is-empty',
            'data-placeholder': 'Start typing…',
          }),
        ]);
      },
    },
  });
}

/** Shared ProseMirror plugins: history, formatting shortcuts, list behaviour, placeholder. */
export function createDocumentEditorState(document: PMNode): EditorState {
  return EditorState.create({
    doc: document,
    plugins: [
      history(),
      keymap({
        'Mod-b': toggleBold(),
        'Mod-i': toggleItalic(),
        'Mod-u': toggleUnderline(),
        'Mod-Shift-x': toggleStrike(),
        'Mod-z': undo,
        'Shift-Mod-z': redo,
        'Mod-y': redo,
        'Mod-a': selectAll,
        'Mod-Shift-8': toggleList('bullet'),
        'Mod-Shift-7': toggleList('ordered'),
        Enter: splitListItem(listItemType),
      }),
      keymap(baseKeymap),
      placeholderPlugin(),
      searchPlugin(),
      spellPlugin(),
    ],
  });
}

export function isEditorEmpty(state: EditorState): boolean {
  return state.doc.textContent.length === 0 && state.doc.childCount === 1;
}
