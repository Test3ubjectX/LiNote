import type { ReactNode } from 'react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { wordRangeAt } from '../search';
import type { TextMatch } from '../search';

export interface PlainTextEditorHandle {
  focus(): void;
  selectRange(start: number, end: number): void;
  replaceRange(start: number, end: number, text: string): void;
  replaceAll(text: string): void;
  selection(): { anchor: number; head: number };
}

interface PlainTextEditorProps {
  readonly value: string;
  readonly initialAnchor: number;
  readonly initialHead: number;
  readonly label: string;
  readonly searchMatches: readonly TextMatch[];
  readonly activeMatchIndex: number;
  readonly spellRanges: readonly TextMatch[];
  readonly lineNumbers: boolean;
  readonly onChange: (value: string) => void;
  readonly onSelectionChange: (anchor: number, head: number) => void;
  readonly onSpellContextMenu: (details: {
    x: number;
    y: number;
    word: string;
    from: number;
    to: number;
  }) => void;
}

type HighlightRange = TextMatch & {
  readonly kind: 'active' | 'search' | 'spell';
};

type PlainSegment = {
  readonly text: string;
  readonly kind: HighlightRange['kind'] | null;
};

interface CaretState {
  readonly offset: number;
  readonly visible: boolean;
}

interface CaretLocation {
  readonly line: number;
  readonly column: number;
}

/** Maps a flat plain-text offset onto the mirror's logical lines. */
function caretLocation(
  lines: ReadonlyArray<ReadonlyArray<{ text: string }>>,
  offset: number,
): CaretLocation | null {
  if (lines.length === 0) return null;
  let remaining = Math.max(0, offset);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? [];
    const length = line.reduce((total, segment) => total + segment.text.length, 0);
    if (remaining <= length) return { line: index, column: remaining };
    remaining -= length + 1;
  }
  const last = lines.length - 1;
  const length = (lines[last] ?? []).reduce((total, segment) => total + segment.text.length, 0);
  return { line: last, column: length };
}

function buildHighlightRanges(
  searchMatches: readonly TextMatch[],
  activeMatchIndex: number,
  spellRanges: readonly TextMatch[],
): HighlightRange[] {
  const ranges: HighlightRange[] = searchMatches.map((match, index) => ({
    ...match,
    kind: index === activeMatchIndex ? 'active' : 'search',
  }));
  for (const range of spellRanges) ranges.push({ ...range, kind: 'spell' });
  const priority = { active: 3, search: 2, spell: 1 } as const;
  ranges.sort(
    (left, right) => left.start - right.start || priority[right.kind] - priority[left.kind],
  );
  const merged: HighlightRange[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start < cursor || range.end <= range.start) continue;
    merged.push(range);
    cursor = range.end;
  }
  return merged;
}

/**
 * A real plain-text editing surface. Its value is a draft projection; the canonical
 * rich document is only changed when the user switches back to rich mode. Search
 * and spell highlights are drawn in a transparent mirror layer so the textarea's
 * selection, caret, and native undo remain untouched.
 */
export const PlainTextEditor = forwardRef<PlainTextEditorHandle, PlainTextEditorProps>(
  function PlainTextEditor(
    {
      value,
      initialAnchor,
      initialHead,
      label,
      searchMatches,
      activeMatchIndex,
      spellRanges,
      lineNumbers,
      onChange,
      onSelectionChange,
      onSpellContextMenu,
    },
    ref,
  ) {
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const highlightContentRef = useRef<HTMLDivElement>(null);
    const caretRef = useRef<HTMLSpanElement>(null);
    const caretAnchorRef = useRef<HTMLSpanElement>(null);
    const initialSelectionRef = useRef({ anchor: initialAnchor, head: initialHead });
    const onSelectionChangeRef = useRef(onSelectionChange);
    const valueRef = useRef(value);
    const spellRangesRef = useRef(spellRanges);
    const [caret, setCaret] = useState<CaretState>({ offset: 0, visible: false });

    valueRef.current = value;
    spellRangesRef.current = spellRanges;

    useEffect(() => {
      onSelectionChangeRef.current = onSelectionChange;
    }, [onSelectionChange]);

    useLayoutEffect(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      const { anchor, head } = initialSelectionRef.current;
      const boundedAnchor = Math.min(anchor, textarea.value.length);
      const boundedHead = Math.min(head, textarea.value.length);
      textarea.focus();
      textarea.setSelectionRange(
        Math.min(boundedAnchor, boundedHead),
        Math.max(boundedAnchor, boundedHead),
        boundedAnchor > boundedHead ? 'backward' : 'forward',
      );
      setCaret({
        offset: Math.min(boundedAnchor, boundedHead),
        visible: boundedAnchor === boundedHead,
      });
      onSelectionChangeRef.current(boundedAnchor, boundedHead);
      // Initial selection only; later changes are reported by the textarea.
    }, []);

    const reportSelection = useCallback(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart ?? 0;
      const end = textarea.selectionEnd ?? start;
      const visible = start === end && document.activeElement === textarea;
      setCaret((current) =>
        current.visible === visible && current.offset === start
          ? current
          : { offset: start, visible },
      );
      if (textarea.selectionDirection === 'backward') onSelectionChangeRef.current(end, start);
      else onSelectionChangeRef.current(start, end);
    }, []);

    /**
     * A textarea's native caret spans the whole 1.7 line box, so it looks much
     * taller than the rich editor's caret. Hide it while focused and draw a
     * caret of the rich size; the empty anchor span marks the selection in the
     * mirror, which works in WebKit where a collapsed Range reports no rects.
     */
    const positionCaret = useCallback(() => {
      const caretElement = caretRef.current;
      const content = highlightContentRef.current;
      const textarea = textareaRef.current;
      if (!caretElement || !content || !textarea) return;
      const anchor = caretAnchorRef.current;
      if (!caret.visible || !anchor) {
        caretElement.style.display = 'none';
        textarea.style.caretColor = '';
        return;
      }
      const anchorRect = anchor.getBoundingClientRect();
      const contentRect = content.getBoundingClientRect();
      const surface = content.closest<HTMLElement>('.editor-surface');
      const zoom = Number(getComputedStyle(surface ?? content).zoom) || 1;
      const fontSize = parseFloat(getComputedStyle(textarea).fontSize) || 15;
      const height = fontSize * 1.35;
      const top = (anchorRect.top - contentRect.top) / zoom;
      const measured = anchorRect.height / zoom;
      caretElement.style.display = 'block';
      caretElement.style.left = `${(anchorRect.left - contentRect.left) / zoom}px`;
      caretElement.style.top = `${top + (measured - height) / 2}px`;
      caretElement.style.height = `${height}px`;
      textarea.style.caretColor = 'transparent';
    }, [caret.visible]);

    useLayoutEffect(() => {
      positionCaret();
    }, [value, caret, positionCaret]);

    useLayoutEffect(() => {
      const textarea = textareaRef.current;
      if (!textarea || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => positionCaret());
      observer.observe(textarea);
      return () => observer.disconnect();
    }, [positionCaret]);

    // The textarea is the whole note, not a fixed-height box: grow it to its
    // content so the surrounding `.editor-scroll` scrolls the document and no
    // line is clipped when the note is longer than the window.
    const resizeToContent = useCallback(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.style.height = 'auto';
      if (textarea.scrollHeight > 0) textarea.style.height = `${textarea.scrollHeight}px`;
    }, []);

    // Turning row numbers on narrows the text column, which changes wrapping.
    useLayoutEffect(() => {
      resizeToContent();
    }, [value, lineNumbers, resizeToContent]);

    useLayoutEffect(() => {
      window.addEventListener('resize', resizeToContent);
      return () => window.removeEventListener('resize', resizeToContent);
    }, [resizeToContent]);

    const insertText = useCallback(
      (start: number, end: number, text: string) => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        textarea.focus();
        textarea.setSelectionRange(start, end);
        let applied = false;
        try {
          applied =
            text.length > 0
              ? document.execCommand('insertText', false, text)
              : document.execCommand('delete');
        } catch {
          // Fall through to setRangeText when execCommand is unavailable.
        }
        if (!applied) {
          textarea.setRangeText(text, start, end, 'end');
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
        }
        reportSelection();
      },
      [reportSelection],
    );

    useImperativeHandle(
      ref,
      () => ({
        focus: () => textareaRef.current?.focus(),
        selectRange: (start, end) => {
          const textarea = textareaRef.current;
          if (!textarea) return;
          const length = textarea.value.length;
          const boundedStart = Math.min(Math.max(start, 0), length);
          const boundedEnd = Math.min(Math.max(end, 0), length);
          textarea.setSelectionRange(
            Math.min(boundedStart, boundedEnd),
            Math.max(boundedStart, boundedEnd),
            boundedStart > boundedEnd ? 'backward' : 'forward',
          );
          reportSelection();
        },
        replaceRange: (start, end, text) => insertText(start, end, text),
        replaceAll: (text) => insertText(0, valueRef.current.length, text),
        selection: () => {
          const textarea = textareaRef.current;
          if (!textarea) return { anchor: 0, head: 0 };
          const start = textarea.selectionStart ?? 0;
          return { anchor: start, head: textarea.selectionEnd ?? start };
        },
      }),
      [insertText, reportSelection],
    );

    const highlights = useMemo(
      () => buildHighlightRanges(searchMatches, activeMatchIndex, spellRanges),
      [searchMatches, activeMatchIndex, spellRanges],
    );

    const lines = useMemo(() => {
      const parts: PlainSegment[] = [];
      let cursor = 0;
      for (const range of highlights) {
        if (range.start < cursor) continue;
        if (range.start > cursor)
          parts.push({ text: value.slice(cursor, range.start), kind: null });
        parts.push({ text: value.slice(range.start, range.end), kind: range.kind });
        cursor = range.end;
      }
      if (cursor < value.length) parts.push({ text: value.slice(cursor), kind: null });
      // One block per logical line keeps each row number level with its first
      // visual row, even when a long line wraps.
      const split: PlainSegment[][] = [[]];
      for (const part of parts) {
        part.text.split('\n').forEach((text, index) => {
          if (index > 0) split.push([]);
          if (text) split[split.length - 1]?.push({ text, kind: part.kind });
        });
      }
      return split;
    }, [highlights, value]);

    const caretSpot = caret.visible ? caretLocation(lines, caret.offset) : null;

    const renderLine = (
      lineSegments: readonly PlainSegment[],
      caretColumn: number | null,
    ): ReactNode[] => {
      if (caretColumn === null) {
        return lineSegments.map((segment, index) =>
          segment.kind === null ? (
            <span key={index}>{segment.text}</span>
          ) : (
            <span key={index} className={`${segment.kind}-highlight`}>
              {segment.text}
            </span>
          ),
        );
      }
      const nodes: ReactNode[] = [];
      let position = 0;
      let placed = false;
      lineSegments.forEach((segment, index) => {
        const end = position + segment.text.length;
        const className = segment.kind === null ? undefined : `${segment.kind}-highlight`;
        const hasCaret = !placed && caretColumn >= position && caretColumn <= end;
        if (!hasCaret) {
          nodes.push(
            <span key={index} className={className}>
              {segment.text}
            </span>,
          );
          position = end;
          return;
        }
        const local = caretColumn - position;
        if (local > 0) {
          nodes.push(
            <span key={`${index}-before`} className={className}>
              {segment.text.slice(0, local)}
            </span>,
          );
        }
        nodes.push(
          <span key="caret-anchor" className="plain-caret-anchor" ref={caretAnchorRef}>
            {'\uFEFF'}
          </span>,
        );
        if (local < segment.text.length) {
          nodes.push(
            <span key={`${index}-after`} className={className}>
              {segment.text.slice(local)}
            </span>,
          );
        }
        placed = true;
        position = end;
      });
      if (!placed) {
        nodes.push(
          <span key="caret-anchor" className="plain-caret-anchor" ref={caretAnchorRef}>
            {'\uFEFF'}
          </span>,
        );
      }
      return nodes;
    };

    return (
      <div className="plain-editor-shell" data-line-numbers={lineNumbers}>
        <div className="plain-highlight-layer" aria-hidden="true">
          <div className="plain-highlight-content" ref={highlightContentRef}>
            {lines.map((lineSegments, lineIndex) => (
              <div
                key={lineIndex}
                className="plain-line"
                data-line-number={lineNumbers ? lineIndex + 1 : undefined}
              >
                {renderLine(lineSegments, caretSpot?.line === lineIndex ? caretSpot.column : null)}
              </div>
            ))}
          </div>
          <span className="plain-caret" ref={caretRef} data-testid="plain-caret" />
        </div>
        <textarea
          ref={textareaRef}
          className="plain-text-editor"
          aria-label={label}
          spellCheck={false}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            reportSelection();
          }}
          onFocus={reportSelection}
          onBlur={() => {
            setCaret((current) => ({ ...current, visible: false }));
          }}
          onSelect={reportSelection}
          onKeyUp={reportSelection}
          onClick={reportSelection}
          onContextMenu={(event) => {
            const textarea = textareaRef.current;
            if (!textarea) return;
            const offset = textarea.selectionStart ?? 0;
            const range = wordRangeAt(textarea.value, offset);
            if (!range) return;
            const word = textarea.value.slice(range.start, range.end);
            const isMisspelled = spellRangesRef.current.some(
              (candidate) => candidate.start === range.start && candidate.end === range.end,
            );
            if (!isMisspelled) return;
            event.preventDefault();
            onSpellContextMenu({
              x: event.clientX,
              y: event.clientY,
              word,
              from: range.start,
              to: range.end,
            });
          }}
        />
      </div>
    );
  },
);
