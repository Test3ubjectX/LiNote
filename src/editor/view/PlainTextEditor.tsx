import { useEffect, useLayoutEffect, useRef } from 'react';

interface PlainTextEditorProps {
  readonly value: string;
  readonly initialAnchor: number;
  readonly initialHead: number;
  readonly label: string;
  readonly onChange: (value: string) => void;
  readonly onSelectionChange: (anchor: number, head: number) => void;
}

/**
 * A real plain-text editing surface. Its value is a draft projection; the canonical
 * rich document is only changed when the user switches back to rich mode.
 */
export function PlainTextEditor({
  value,
  initialAnchor,
  initialHead,
  label,
  onChange,
  onSelectionChange,
}: PlainTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const initialSelectionRef = useRef({ anchor: initialAnchor, head: initialHead });
  const onSelectionChangeRef = useRef(onSelectionChange);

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

  function reportSelection() {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart ?? 0;
    const end = textarea.selectionEnd ?? start;
    if (textarea.selectionDirection === 'backward') onSelectionChange(end, start);
    else onSelectionChange(start, end);
  }

  return (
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
    />
  );
}
