import { setBlockType, toggleMark } from 'prosemirror-commands';
import type { MarkType, NodeType } from 'prosemirror-model';
import { liftListItem, wrapInList } from 'prosemirror-schema-list';
import type { Command, EditorState } from 'prosemirror-state';
import { linoteSchema } from './model/schema';
import { isAlignment } from './model/textStyle';
import type { Alignment, FontFamilyId } from './model/textStyle';

export type MarkPresence = 'active' | 'inactive' | 'mixed';
export type BlockStyle = 'normal' | 'h1' | 'h2' | 'h3';
export type ListType = 'bullet' | 'ordered';

function nodeType(name: string): NodeType {
  const type = linoteSchema.nodes[name];
  if (!type) throw new Error(`Schema is missing node ${name}`);
  return type;
}

function markType(name: string): MarkType {
  const type = linoteSchema.marks[name];
  if (!type) throw new Error(`Schema is missing mark ${name}`);
  return type;
}

export const paragraphType = nodeType('paragraph');
export const headingType = nodeType('heading');
export const listItemType = nodeType('list_item');

function cursorMark(state: EditorState, type: MarkType) {
  return type.isInSet(state.storedMarks ?? state.selection.$from.marks());
}

export function markPresence(state: EditorState, type: MarkType): MarkPresence {
  const { from, to, empty } = state.selection;
  if (empty) return cursorMark(state, type) ? 'active' : 'inactive';

  let characters = 0;
  let marked = 0;
  state.doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return;
    characters += node.nodeSize;
    if (type.isInSet(node.marks)) marked += node.nodeSize;
  });

  if (marked === 0) return 'inactive';
  return marked >= characters ? 'active' : 'mixed';
}

export function isMarkActive(state: EditorState, type: MarkType): boolean {
  return markPresence(state, type) === 'active';
}

export function uniformMarkAttr(
  state: EditorState,
  type: MarkType,
  attribute: string,
): string | null {
  const { from, to, empty } = state.selection;
  if (empty) {
    const mark = cursorMark(state, type);
    return mark ? String(mark.attrs[attribute]) : null;
  }

  const values = new Set<string>();
  let unmarked = false;
  state.doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return;
    const mark = type.isInSet(node.marks);
    if (!mark) unmarked = true;
    else values.add(String(mark.attrs[attribute]));
  });
  if (unmarked || values.size !== 1) return null;
  return [...values][0] ?? null;
}

export function currentLinkHref(state: EditorState): string | null {
  return uniformMarkAttr(state, markType('link'), 'href');
}

export function currentAlignment(state: EditorState): Alignment {
  const align = state.selection.$from.parent.attrs['align'];
  return isAlignment(align) ? align : 'left';
}

export function currentBlockStyle(state: EditorState): BlockStyle {
  const parent = state.selection.$from.parent;
  if (parent.type === headingType) {
    const level = Number(parent.attrs['level']);
    if (level === 1 || level === 2 || level === 3) return `h${level}`;
  }
  return 'normal';
}

export function currentFontFamily(state: EditorState): FontFamilyId | null {
  const value = uniformMarkAttr(state, markType('font_family'), 'family');
  return value === 'sans' || value === 'serif' || value === 'mono' ? value : null;
}

export function currentFontSize(state: EditorState): string | null {
  const value = uniformMarkAttr(state, markType('font_size'), 'size');
  return value ? value : null;
}

export function currentTextColour(state: EditorState): string | null {
  return uniformMarkAttr(state, markType('text_color'), 'color');
}

export function currentHighlightColour(state: EditorState): string | null {
  return uniformMarkAttr(state, markType('highlight'), 'color');
}

export function isInList(state: EditorState, listName?: 'bullet_list' | 'ordered_list'): boolean {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type === nodeType('bullet_list') || node.type === nodeType('ordered_list')) {
      return listName ? node.type.name === listName : true;
    }
  }
  return false;
}

export function setInlineMark(type: MarkType, attrs?: Record<string, unknown>): Command {
  return (state, dispatch) => {
    const mark = type.create(attrs);
    const { from, to, empty } = state.selection;
    let transaction = state.tr;

    if (empty) {
      transaction = transaction.removeStoredMark(type).addStoredMark(mark);
    } else {
      transaction = transaction.removeMark(from, to, type).addMark(from, to, mark);
    }

    if (dispatch) dispatch(transaction);
    return true;
  };
}

export function clearInlineMark(type: MarkType): Command {
  return (state, dispatch) => {
    const { from, to, empty } = state.selection;
    let transaction = state.tr;
    if (empty) {
      transaction = transaction.removeStoredMark(type);
    } else {
      transaction = transaction.removeMark(from, to, type);
    }
    if (dispatch) dispatch(transaction);
    return true;
  };
}

/**
 * Removes every character mark — bold, italic, underline, strike, link, colours,
 * highlight and font — from the selection, or from the marks awaiting the next
 * keystroke at a collapsed cursor. Paragraph style, alignment and lists are
 * structure rather than character formatting, so they remain.
 */
export function clearFormatting(): Command {
  return (state, dispatch) => {
    const { from, to, empty } = state.selection;
    let transaction = state.tr;
    for (const type of Object.values(markTypes)) {
      transaction = empty
        ? transaction.removeStoredMark(type)
        : transaction.removeMark(from, to, type);
    }
    if (dispatch) dispatch(transaction);
    return true;
  };
}

export function setAlignment(align: Alignment): Command {
  return (state, dispatch) => {
    const { from, to, $from } = state.selection;
    const textblock = $from.parent;
    const isAlignable = textblock.type === paragraphType || textblock.type === headingType;

    if (state.selection.empty && isAlignable) {
      if (textblock.attrs['align'] === align) return false;
      if (dispatch) {
        dispatch(
          state.tr.setNodeMarkup($from.before(), undefined, {
            ...textblock.attrs,
            align,
          }),
        );
      }
      return true;
    }

    let transaction = state.tr;
    let changed = false;
    state.doc.nodesBetween(from, to, (node, position) => {
      if (node.type !== paragraphType && node.type !== headingType) return;
      if (node.attrs['align'] === align) return false;
      transaction = transaction.setNodeMarkup(position, undefined, { ...node.attrs, align });
      changed = true;
      return false;
    });

    if (changed && dispatch) dispatch(transaction);
    return changed;
  };
}

export function setBlockStyle(style: BlockStyle): Command {
  if (style === 'normal') return setBlockType(paragraphType);
  const level = Number(style.slice(1));
  return setBlockType(headingType, { level });
}

/**
 * Toggles a list around the selection. Switching between list types lifts the
 * current item first, then wraps the resulting paragraphs in the requested list.
 */
export function toggleList(listType: ListType): Command {
  const targetName = listType === 'bullet' ? 'bullet_list' : 'ordered_list';
  const targetType = nodeType(targetName);

  return (state, dispatch, view) => {
    if (isInList(state, targetName)) {
      return liftListItem(listItemType)(state, dispatch, view);
    }

    const { $from } = state.selection;
    if (isInList(state)) {
      for (let depth = $from.depth; depth > 0; depth -= 1) {
        const node = $from.node(depth);
        if (node.type.name !== 'bullet_list' && node.type.name !== 'ordered_list') continue;
        if (dispatch) {
          dispatch(
            state.tr.setNodeMarkup(
              $from.before(depth),
              targetType,
              targetType === nodeType('ordered_list') ? { order: 1 } : null,
            ),
          );
        }
        return true;
      }
    }

    return wrapInList(targetType)(state, dispatch, view);
  };
}

export function setLink(href: string): Command {
  return (state, dispatch) => {
    const link = markType('link').create({ href });
    const { from, to, empty } = state.selection;
    let transaction = state.tr;
    if (empty) {
      transaction = transaction.removeStoredMark(markType('link')).addStoredMark(link);
    } else {
      transaction = transaction.removeMark(from, to, markType('link')).addMark(from, to, link);
    }
    if (dispatch) dispatch(transaction);
    return true;
  };
}

export function removeLink(): Command {
  return clearInlineMark(markType('link'));
}

export function toggleBold(): Command {
  return toggleMark(markType('bold'));
}

export function toggleItalic(): Command {
  return toggleMark(markType('italic'));
}

export function toggleUnderline(): Command {
  return toggleMark(markType('underline'));
}

export function toggleStrike(): Command {
  return toggleMark(markType('strike'));
}

export const markTypes = {
  bold: markType('bold'),
  italic: markType('italic'),
  underline: markType('underline'),
  strike: markType('strike'),
  link: markType('link'),
  textColor: markType('text_color'),
  highlight: markType('highlight'),
  fontFamily: markType('font_family'),
  fontSize: markType('font_size'),
};
