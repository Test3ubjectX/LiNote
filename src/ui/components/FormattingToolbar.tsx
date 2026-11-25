import { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Palette,
  Strikethrough,
  Underline,
} from 'lucide-react';
import { ColourPicker } from './ColourPicker';
import { Separator } from './Separator';
import { ToolbarButton } from './ToolbarButton';

type Alignment = 'left' | 'center' | 'right';
type Mark =
  'bold' | 'italic' | 'underline' | 'strikethrough' | 'link' | 'bulletList' | 'orderedList';

const INITIAL_MARKS: Record<Mark, boolean> = {
  bold: true,
  italic: false,
  underline: false,
  strikethrough: false,
  link: false,
  bulletList: false,
  orderedList: false,
};

/**
 * Visual-only formatting controls for Phase 1. Toggling changes the control's own
 * pressed state; it never touches a document because no editor exists yet. The
 * "Preview" badge makes that boundary visible.
 */
export function FormattingToolbar() {
  const [marks, setMarks] = useState<Record<Mark, boolean>>(INITIAL_MARKS);
  const [alignment, setAlignment] = useState<Alignment>('left');
  const [fontFamily, setFontFamily] = useState('sans');
  const [fontSize, setFontSize] = useState('14');
  const [heading, setHeading] = useState('normal');
  const [textColour, setTextColour] = useState('#1c2430');
  const [highlightColour, setHighlightColour] = useState('#fef08a');

  function toggle(mark: Mark) {
    setMarks((current) => ({ ...current, [mark]: !current[mark] }));
  }

  return (
    <div
      className="formatting-toolbar"
      role="toolbar"
      aria-label="Formatting"
      data-testid="formatting-toolbar"
    >
      <div className="toolbar-group">
        <ToolbarButton
          label="Bold"
          icon={<Bold size={15} aria-hidden="true" />}
          pressed={marks.bold}
          onClick={() => toggle('bold')}
        />
        <ToolbarButton
          label="Italic"
          icon={<Italic size={15} aria-hidden="true" />}
          pressed={marks.italic}
          onClick={() => toggle('italic')}
        />
        <ToolbarButton
          label="Underline"
          icon={<Underline size={15} aria-hidden="true" />}
          pressed={marks.underline}
          onClick={() => toggle('underline')}
        />
        <ToolbarButton
          label="Strikethrough"
          icon={<Strikethrough size={15} aria-hidden="true" />}
          pressed={marks.strikethrough}
          onClick={() => toggle('strikethrough')}
        />
      </div>

      <Separator />

      <div className="toolbar-group">
        <ColourPicker
          label="Text colour"
          value={textColour}
          icon={<Palette size={14} aria-hidden="true" />}
          onChange={setTextColour}
        />
        <ColourPicker
          label="Highlight colour"
          value={highlightColour}
          icon={<Highlighter size={14} aria-hidden="true" />}
          onChange={setHighlightColour}
        />
      </div>

      <Separator />

      <div className="toolbar-group">
        <select
          className="toolbar-select select-font"
          aria-label="Font family"
          title="Font family"
          value={fontFamily}
          onChange={(event) => setFontFamily(event.target.value)}
        >
          <option value="sans">Sans</option>
          <option value="serif">Serif</option>
          <option value="mono">Mono</option>
        </select>
        <select
          className="toolbar-select select-size"
          aria-label="Font size"
          title="Font size"
          value={fontSize}
          onChange={(event) => setFontSize(event.target.value)}
        >
          {['12', '14', '16', '18', '24', '32'].map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
        <select
          className="toolbar-select select-heading"
          aria-label="Paragraph style"
          title="Paragraph style"
          value={heading}
          onChange={(event) => setHeading(event.target.value)}
        >
          <option value="normal">Normal</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
        </select>
      </div>

      <Separator />

      <div className="toolbar-group">
        <ToolbarButton
          label="Bulleted list"
          icon={<List size={15} aria-hidden="true" />}
          pressed={marks.bulletList}
          onClick={() => toggle('bulletList')}
        />
        <ToolbarButton
          label="Numbered list"
          icon={<ListOrdered size={15} aria-hidden="true" />}
          pressed={marks.orderedList}
          onClick={() => toggle('orderedList')}
        />
        <ToolbarButton
          label="Insert link"
          icon={<Link2 size={15} aria-hidden="true" />}
          pressed={marks.link}
          onClick={() => toggle('link')}
        />
      </div>

      <Separator />

      <div className="toolbar-group">
        <ToolbarButton
          label="Align left"
          icon={<AlignLeft size={15} aria-hidden="true" />}
          pressed={alignment === 'left'}
          onClick={() => setAlignment('left')}
        />
        <ToolbarButton
          label="Align centre"
          icon={<AlignCenter size={15} aria-hidden="true" />}
          pressed={alignment === 'center'}
          onClick={() => setAlignment('center')}
        />
        <ToolbarButton
          label="Align right"
          icon={<AlignRight size={15} aria-hidden="true" />}
          pressed={alignment === 'right'}
          onClick={() => setAlignment('right')}
        />
      </div>

      <span
        className="toolbar-preview"
        title="Formatting controls are visual placeholders until the Phase 2 editor is connected"
      >
        Preview
      </span>
    </div>
  );
}
