import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { undoDepth } from 'prosemirror-history';
import { TextSelection } from 'prosemirror-state';
import { useWorkspace } from './useWorkspace';
import type { WorkspaceState } from './useWorkspace';
import { createDocumentEditorState } from '../../editor/editorState';
import {
  createEmptyDocument,
  createSampleDocument,
  projectDocument,
} from '../../editor/model/document';
import { lineColumnAtPosition, offsetToLineColumn } from '../../editor/statistics';

function loadSample(result: { current: WorkspaceState }) {
  const sample = createSampleDocument();
  const state = createDocumentEditorState(sample);
  act(() => result.current.updateEditorState(state, true));
  return { sample, state };
}

describe('workspace editor sessions', () => {
  it('starts with three clean rich-mode tabs', () => {
    const { result } = renderHook(() => useWorkspace());

    expect(result.current.tabs).toHaveLength(3);
    expect(result.current.activeTabId).toBe('meeting-notes');
    expect(result.current.activeTab?.session.mode).toBe('rich');
    expect(result.current.activeTab?.session.dirty).toBe(false);
    expect(result.current.activeTab?.session.zoom).toBe(100);
  });

  it('tracks dirty state against the editor baseline', () => {
    const { result } = renderHook(() => useWorkspace());
    const { sample } = loadSample(result);

    expect(result.current.activeTab?.session.dirty).toBe(true);
    act(() =>
      result.current.updateEditorState(createDocumentEditorState(createEmptyDocument()), true),
    );
    expect(result.current.activeTab?.session.dirty).toBe(false);
    expect(projectDocument(result.current.activeTab?.session.state.doc ?? sample)).toBe('');
  });

  it('switches to plain and back without edits or history entries', () => {
    const { result } = renderHook(() => useWorkspace());
    const { sample } = loadSample(result);
    const undoBefore = undoDepth(
      result.current.activeTab?.session.state ?? createDocumentEditorState(sample),
    );

    act(() => {
      result.current.switchMode('plain');
    });
    expect(result.current.activeTab?.session.mode).toBe('plain');
    expect(result.current.activeTab?.session.draft).toBe(projectDocument(sample));

    act(() => {
      result.current.switchMode('rich');
    });
    expect(result.current.activeTab?.session.mode).toBe('rich');
    expect(result.current.activeTab?.session.state.doc.eq(sample)).toBe(true);
    expect(
      undoDepth(result.current.activeTab?.session.state ?? createDocumentEditorState(sample)),
    ).toBe(undoBefore);
  });

  it('reconciles plain edits and preserves formatting on surviving text', () => {
    const { result } = renderHook(() => useWorkspace());
    loadSample(result);

    act(() => {
      result.current.switchMode('plain');
    });
    const projection = result.current.activeTab?.session.draft ?? '';
    act(() => {
      result.current.setDraft(projection.replace('canonical document', 'canonical documents'));
    });
    expect(result.current.activeTab?.session.dirty).toBe(true);

    act(() => {
      result.current.switchMode('rich');
    });

    const document = result.current.activeTab?.session.state.doc;
    expect(document?.textContent).toContain('canonical documents');
    const marked = document?.descendants
      ? (() => {
          let bold = false;
          document.descendants((node) => {
            if (node.isText && node.text?.includes('documents')) {
              bold = node.marks.some((mark) => mark.type.name === 'bold');
            }
          });
          return bold;
        })()
      : false;
    expect(marked).toBe(true);
  });

  it('preserves a selection range across a no-edit mode switch', () => {
    const { result } = renderHook(() => useWorkspace());
    const { sample } = loadSample(result);
    const from = sample.child(0).nodeSize + 1;
    const to = from + 5;

    act(() => {
      const state = result.current.activeTab?.session.state;
      if (state) {
        result.current.updateEditorState(
          state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to))),
          false,
        );
      }
    });

    act(() => {
      result.current.switchMode('plain');
    });
    expect(result.current.activeTab?.session.plainAnchor).not.toBe(
      result.current.activeTab?.session.plainCaret,
    );

    act(() => {
      result.current.switchMode('rich');
    });
    const state = result.current.activeTab?.session.state;
    expect(state?.selection.empty).toBe(false);
  });

  it('reports reconciliation edits as one undoable history step', () => {
    const { result } = renderHook(() => useWorkspace());
    const { sample } = loadSample(result);
    const before = undoDepth(
      result.current.activeTab?.session.state ?? createDocumentEditorState(sample),
    );

    act(() => {
      result.current.switchMode('plain');
    });
    act(() => {
      result.current.setDraft('A shorter plain note');
    });
    act(() => {
      result.current.switchMode('rich');
    });

    const state = result.current.activeTab?.session.state;
    expect(state).toBeDefined();
    expect(state?.doc.eq(sample)).toBe(false);
    expect(undoDepth(state ?? createDocumentEditorState(sample))).toBe(before + 1);
  });

  it('maps the caret between rich and plain modes', () => {
    const { result } = renderHook(() => useWorkspace());
    const { sample } = loadSample(result);
    const paragraphStart = sample.child(0).nodeSize + 1;

    act(() => {
      const state = result.current.activeTab?.session.state;
      if (state) {
        result.current.updateEditorState(
          state.apply(state.tr.setSelection(TextSelection.create(state.doc, paragraphStart))),
          false,
        );
      }
    });
    act(() => {
      result.current.switchMode('plain');
    });

    const projection = result.current.activeTab?.session.draft ?? '';
    expect(result.current.activeTab?.session.plainCaret).toBe(projection.indexOf('The '));

    const target = projection.indexOf('keeps') + 2;
    act(() => {
      result.current.setPlainSelection(target, target);
    });
    act(() => {
      result.current.switchMode('rich');
    });

    const state = result.current.activeTab?.session.state;
    expect(state).toBeDefined();
    if (!state) return;
    const mapped = lineColumnAtPosition(state.doc, state.selection.head);
    expect(mapped).toEqual(offsetToLineColumn(projection, target));
  });

  it('keeps independent in-memory sessions per tab', () => {
    const { result } = renderHook(() => useWorkspace());
    const { sample } = loadSample(result);

    act(() => {
      result.current.addTab();
    });
    expect(result.current.activeTab?.id).toBe('untitled-1');
    expect(projectDocument(result.current.activeTab?.session.state.doc ?? sample)).toBe('');

    act(() => {
      result.current.selectTab('meeting-notes');
    });
    expect(result.current.activeTab?.session.state.doc.eq(sample)).toBe(true);
  });

  it('clamps zoom to the supported range', () => {
    const { result } = renderHook(() => useWorkspace());

    act(() => result.current.setZoom(999));
    expect(result.current.activeTab?.session.zoom).toBe(200);
    act(() => result.current.setZoom(1));
    expect(result.current.activeTab?.session.zoom).toBe(50);
    act(() => result.current.setZoom(104));
    expect(result.current.activeTab?.session.zoom).toBe(100);
  });
});
