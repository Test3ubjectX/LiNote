import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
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
      onChange,
      onSelectionChange,
      onSpellContextMenu,
    },
    ref,
  ) {
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const initialSelectionRef = useRef({ anchor: initialAnchor, head: initialHead });
    const onSelectionChangeRef = useRef(onSelectionChange);
    const valueRef = useRef(value);
    const spellRangesRef = useRef(spellRanges);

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
      onSelectionChangeRef.current(boundedAnchor, boundedHead);
      // Initial selection only; later changes are reported by the textarea.
    }, []);

    const reportSelection = useCallback(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart ?? 0;
      const end = textarea.selectionEnd ?? start;
      if (textarea.selectionDirection === 'backward') onSelectionChangeRef.current(end, start);
      else onSelectionChangeRef.current(start, end);
    }, []);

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

    const segments = useMemo(() => {
      const parts: Array<{ text: string; kind: HighlightRange['kind'] | null }> = [];
      let cursor = 0;
      for (const range of highlights) {
        if (range.start < cursor) continue;
        if (range.start > cursor)
          parts.push({ text: value.slice(cursor, range.start), kind: null });
        parts.push({ text: value.slice(range.start, range.end), kind: range.kind });
        cursor = range.end;
      }
      if (cursor < value.length) parts.push({ text: value.slice(cursor), kind: null });
      return parts;
    }, [highlights, value]);

    return (
      <div className="plain-editor-shell">
        <div className="plain-highlight-layer" aria-hidden="true">
          <div className="plain-highlight-content">
            {segments.map((segment, index) =>
              segment.kind === null ? (
                <span key={index}>{segment.text}</span>
              ) : (
                <span key={index} className={`${segment.kind}-highlight`}>
                  {segment.text}
                </span>
              ),
            )}
          </div>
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
