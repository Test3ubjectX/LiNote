import { useLayoutEffect, useState } from 'react';
import type { Node as PMNode } from 'prosemirror-model';
import type { EditorView } from 'prosemirror-view';

interface RichLineNumbersProps {
  readonly view: EditorView | null;
  /** The positioned `.editor-surface` the numbers are drawn inside. */
  readonly container: HTMLElement | null;
  readonly doc: PMNode;
  /** The surface is CSS-zoomed; client rects must be divided back. */
  readonly zoom: number;
}

interface RowMark {
  readonly label: number;
  readonly top: number;
}

/**
 * Row numbers for rich mode. Rich text has no newline rows, so each textblock
 * (paragraph, heading, list item text) is one numbered row, placed at the
 * block's first visual line. Measurements come from ProseMirror's own caret
 * geometry, so wrapping, zoom and font changes stay aligned without touching
 * the document or the editor's schema.
 */
export function RichLineNumbers({ view, container, doc, zoom }: RichLineNumbersProps) {
  const [marks, setMarks] = useState<readonly RowMark[]>([]);

  useLayoutEffect(() => {
    const measure = () => {
      if (!view || !container) {
        setMarks([]);
        return;
      }
      const bounds = container.getBoundingClientRect();
      const next: RowMark[] = [];
      let label = 0;
      view.state.doc.descendants((node, position) => {
        if (!node.isTextblock) return true;
        label += 1;
        const coords = view.coordsAtPos(position + 1);
        // Centre the label on the row rather than on the caret's top edge.
        const centre = (coords.top + coords.bottom) / 2;
        next.push({ label, top: (centre - bounds.top) / zoom });
        // Inline content cannot contain further textblocks that need a row.
        return false;
      });
      setMarks(next);
    };

    // Measure in the layout phase, before the browser paints. Deferring to a
    // frame left the gutter empty for a frame every time the editor remounted
    // (mode switch), which read as the numbers flickering. By this point the
    // ProseMirror view and the now-visible container are laid out, so
    // coordsAtPos already reflects the current document.
    measure();
    // Width, font-size and zoom changes reflow the blocks.
    let observer: ResizeObserver | null = null;
    if (container) {
      observer = new ResizeObserver(measure);
      observer.observe(container);
    }
    return () => {
      observer?.disconnect();
    };
  }, [view, container, doc, zoom]);

  return (
    <div className="rich-line-numbers" aria-hidden="true">
      {marks.map((mark) => (
        <span key={mark.label} style={{ top: `${mark.top}px` }}>
          {mark.label}
        </span>
      ))}
    </div>
  );
}
