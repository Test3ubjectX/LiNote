import { describe, expect, it } from 'vitest';
import { redo, undo } from 'prosemirror-history';
import type { Command, EditorState } from 'prosemirror-state';
import { TextSelection } from 'prosemirror-state';
import { createDocumentEditorState } from './editorState';
import {
  clearFormatting,
  currentAlignment,
  currentBlockStyle,
  currentLinkHref,
  isInList,
  markPresence,
  markTypes,
  paragraphType,
  removeLink,
  setAlignment,
  setBlockStyle,
  setInlineMark,
  setLink,
  toggleBold,
  toggleList,
} from './commands';
import { linoteSchema } from './model/schema';

function paragraph(text: string) {
  return paragraphType.create(null, text ? linoteSchema.text(text) : undefined);
}

function makeDocument(...blocks: ReturnType<typeof paragraph>[]) {
  const doc = linoteSchema.nodes['doc'];
  if (!doc) throw new Error('schema');
  return doc.create(null, blocks);
}

function withSelection(document: ReturnType<typeof makeDocument>, from: number, to = from) {
  const state = createDocumentEditorState(document);
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
}

function run(state: EditorState, command: Command): EditorState {
  let next = state;
  command(state, (transaction) => {
    next = state.apply(transaction);
  });
  return next;
}

describe('editor commands', () => {
  it('detects and toggles inline marks', () => {
    const initial = withSelection(makeDocument(paragraph('hello world')), 1, 6);
    const bold = linoteSchema.marks['bold'];
    if (!bold) throw new Error('schema');

    expect(markPresence(initial, bold)).toBe('inactive');
    const bolded = run(initial, toggleBold());
    expect(markPresence(bolded, bold)).toBe('active');

    const unbolded = run(bolded, toggleBold());
    expect(markPresence(unbolded, bold)).toBe('inactive');
  });

  it('reports mixed formatting across a selection', () => {
    const bold = linoteSchema.marks['bold'];
    if (!bold) throw new Error('schema');
    const doc = makeDocument(
      paragraphType.create(null, [
        linoteSchema.text('bold', [bold.create()]),
        linoteSchema.text(' plain'),
      ]),
    );
    const state = withSelection(doc, 1, 11);
    expect(markPresence(state, bold)).toBe('mixed');
  });

  it('replaces colour attributes instead of stacking marks', () => {
    const initial = withSelection(makeDocument(paragraph('colour me')), 1, 10);
    const red = run(initial, setInlineMark(markTypes.textColor, { color: '#ff0000' }));
    const green = run(red, setInlineMark(markTypes.textColor, { color: '#00ff00' }));

    const text = green.doc.firstChild?.firstChild;
    const colours = text?.marks.filter((mark) => mark.type === markTypes.textColor) ?? [];
    expect(colours).toHaveLength(1);
    expect(colours[0]?.attrs['color']).toBe('#00ff00');
  });

  it('applies highlight, font family, and font size marks', () => {
    const initial = withSelection(makeDocument(paragraph('styled text')), 1, 11);
    const highlighted = run(initial, setInlineMark(markTypes.highlight, { color: '#fff59d' }));
    const family = run(highlighted, setInlineMark(markTypes.fontFamily, { family: 'serif' }));
    const sized = run(family, setInlineMark(markTypes.fontSize, { size: '24px' }));

    const marks = sized.doc.firstChild?.firstChild?.marks ?? [];
    expect(marks.find((mark) => mark.type === markTypes.highlight)?.attrs['color']).toBe('#fff59d');
    expect(marks.find((mark) => mark.type === markTypes.fontFamily)?.attrs['family']).toBe('serif');
    expect(marks.find((mark) => mark.type === markTypes.fontSize)?.attrs['size']).toBe('24px');
  });

  it('sets paragraph and heading styles', () => {
    const initial = withSelection(makeDocument(paragraph('Title')), 1);
    const heading = run(initial, setBlockStyle('h2'));
    expect(currentBlockStyle(heading)).toBe('h2');
    expect(heading.doc.firstChild?.type.name).toBe('heading');
    expect(heading.doc.firstChild?.attrs['level']).toBe(2);

    const normal = run(heading, setBlockStyle('normal'));
    expect(currentBlockStyle(normal)).toBe('normal');
    expect(normal.doc.firstChild?.type.name).toBe('paragraph');
  });

  it('applies alignment to every selected text block', () => {
    const doc = makeDocument(paragraph('one'), paragraph('two'));
    const initial = withSelection(doc, 1, doc.content.size - 1);
    const centred = run(initial, setAlignment('center'));

    expect(currentAlignment(centred)).toBe('center');
    expect(centred.doc.child(0).attrs['align']).toBe('center');
    expect(centred.doc.child(1).attrs['align']).toBe('center');
  });

  it('wraps and unwraps bullet lists', () => {
    const initial = withSelection(makeDocument(paragraph('item')), 1);
    const listed = run(initial, toggleList('bullet'));
    expect(listed.doc.firstChild?.type.name).toBe('bullet_list');
    expect(isInList(listed, 'bullet_list')).toBe(true);

    const unlisted = run(listed, toggleList('bullet'));
    expect(unlisted.doc.firstChild?.type.name).toBe('paragraph');
    expect(isInList(unlisted)).toBe(false);
  });

  it('switches between bulleted and numbered lists', () => {
    const initial = withSelection(makeDocument(paragraph('item')), 1);
    const bulleted = run(initial, toggleList('bullet'));
    const numbered = run(bulleted, toggleList('ordered'));

    expect(numbered.doc.firstChild?.type.name).toBe('ordered_list');
    expect(numbered.doc.firstChild?.firstChild?.firstChild?.textContent).toBe('item');
  });

  it('adds and removes safe links', () => {
    const initial = withSelection(makeDocument(paragraph('example')), 1, 8);
    const linked = run(initial, setLink('https://example.com/'));
    expect(currentLinkHref(linked)).toBe('https://example.com/');

    const cleared = run(linked, removeLink());
    expect(currentLinkHref(cleared)).toBeNull();
  });

  it('clears all character formatting but keeps the paragraph', () => {
    let state = withSelection(makeDocument(paragraph('styled text')), 1, 12);
    state = run(state, toggleBold());
    state = run(state, setInlineMark(markTypes.textColor, { color: '#ff0000' }));
    state = run(state, setInlineMark(markTypes.highlight, { color: '#fff59d' }));
    state = run(state, setInlineMark(markTypes.fontFamily, { family: 'serif' }));
    state = run(state, setInlineMark(markTypes.fontSize, { size: '24px' }));
    state = run(state, setLink('https://example.com/'));

    expect(state.doc.firstChild?.firstChild?.marks).not.toHaveLength(0);
    const cleared = run(state, clearFormatting());

    expect(cleared.doc.firstChild?.firstChild?.marks).toEqual([]);
    expect(cleared.doc.firstChild?.type.name).toBe('paragraph');
  });

  it('clears pending stored marks at a collapsed cursor', () => {
    const initial = withSelection(makeDocument(paragraph('text')), 5);
    const pending = run(initial, setInlineMark(markTypes.textColor, { color: '#ff0000' }));
    expect(pending.storedMarks?.some((mark) => mark.type === markTypes.textColor)).toBe(true);

    const cleared = run(pending, clearFormatting());
    expect(cleared.storedMarks ?? []).toEqual([]);
  });

  it('undoes and redoes formatting through the history plugin', () => {
    const initial = withSelection(makeDocument(paragraph('history')), 1, 8);
    const originalDoc = initial.doc;

    const bolded = run(initial, toggleBold());
    expect(bolded.doc.eq(originalDoc)).toBe(false);

    const undone = run(bolded, undo);
    expect(undone.doc.eq(originalDoc)).toBe(true);

    const redone = run(undone, redo);
    expect(redone.doc.eq(bolded.doc)).toBe(true);
  });
});
