import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlainTextEditorHandle } from '../../editor/view/PlainTextEditor';
import { EditorWorkspace } from './EditorWorkspace';
import type { EditorWorkspaceProps } from './EditorWorkspace';

function props(overrides: Partial<EditorWorkspaceProps> = {}): EditorWorkspaceProps {
  return {
    tab: null,
    session: null,
    loading: false,
    onNewTab: vi.fn(),
    onStateChange: vi.fn(),
    onViewReady: vi.fn(),
    onDraftChange: vi.fn(),
    onPlainSelectionChange: vi.fn(),
    onScrollTopChange: vi.fn(),
    error: null,
    onDismissError: vi.fn(),
    notice: null,
    onDismissNotice: vi.fn(),
    findBar: null,
    richSearchMatches: [],
    plainSearchMatches: [],
    activeMatchIndex: 0,
    spellWords: new Set<string>(),
    plainSpellRanges: [],
    plainEditorRef: createRef<PlainTextEditorHandle>(),
    lineNumbers: false,
    editorView: null,
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onSpellContextMenu: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('EditorWorkspace notices', () => {
  it('clears a status notice by itself after a few seconds', () => {
    vi.useFakeTimers();
    const onDismissNotice = vi.fn();
    render(
      <EditorWorkspace {...props({ notice: 'Saved “Untitled note.txt”.', onDismissNotice })} />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Saved “Untitled note.txt”.');
    expect(onDismissNotice).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onDismissNotice).toHaveBeenCalledTimes(1);
  });

  it('leaves the notice visible until the timer when the reader is still reading', () => {
    vi.useFakeTimers();
    const onDismissNotice = vi.fn();
    render(
      <EditorWorkspace {...props({ notice: 'Imported with plain text.', onDismissNotice })} />,
    );

    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(onDismissNotice).not.toHaveBeenCalled();
  });

  it('still dismisses immediately with the Dismiss button', async () => {
    const user = userEvent.setup();
    const onDismissNotice = vi.fn();
    render(
      <EditorWorkspace {...props({ notice: 'Saved “Untitled note.txt”.', onDismissNotice })} />,
    );

    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismissNotice).toHaveBeenCalledTimes(1);
  });

  it('does not schedule a dismissal when there is no notice', () => {
    vi.useFakeTimers();
    const onDismissNotice = vi.fn();
    render(<EditorWorkspace {...props({ onDismissNotice })} />);

    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(onDismissNotice).not.toHaveBeenCalled();
  });
});

describe('EditorWorkspace zoom', () => {
  function wheel(element: Element, deltaY: number, ctrlKey: boolean) {
    element.dispatchEvent(
      new WheelEvent('wheel', { deltaY, ctrlKey, bubbles: true, cancelable: true }),
    );
  }

  it('zooms with Ctrl+wheel and ignores a plain wheel', () => {
    const onZoomIn = vi.fn();
    const onZoomOut = vi.fn();
    const { container } = render(<EditorWorkspace {...props({ onZoomIn, onZoomOut })} />);
    const scroll = container.querySelector('.editor-scroll');
    if (!scroll) throw new Error('Expected the scroll region');

    wheel(scroll, 120, false);
    expect(onZoomIn).not.toHaveBeenCalled();
    expect(onZoomOut).not.toHaveBeenCalled();

    wheel(scroll, -120, true);
    expect(onZoomIn).toHaveBeenCalledTimes(1);
    expect(onZoomOut).not.toHaveBeenCalled();

    wheel(scroll, 120, true);
    expect(onZoomOut).toHaveBeenCalledTimes(1);
  });

  it('steps once per gesture instead of once per wheel event', () => {
    const onZoomIn = vi.fn();
    const { container } = render(<EditorWorkspace {...props({ onZoomIn })} />);
    const scroll = container.querySelector('.editor-scroll');
    if (!scroll) throw new Error('Expected the scroll region');

    wheel(scroll, -10, true);
    wheel(scroll, -10, true);
    expect(onZoomIn).not.toHaveBeenCalled();
    wheel(scroll, -10, true);
    wheel(scroll, -10, true);
    expect(onZoomIn).toHaveBeenCalledTimes(1);
    wheel(scroll, -40, true);
    expect(onZoomIn).toHaveBeenCalledTimes(2);
  });
});
