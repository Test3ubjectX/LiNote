import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Eraser,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Palette,
  Strikethrough,
  Underline,
} from 'lucide-react';
import type { EditorState, Transaction } from 'prosemirror-state';
import { ColourPicker } from './ColourPicker';
import {
  DEFAULT_HIGHLIGHT_COLOUR,
  DEFAULT_TEXT_COLOUR,
  HIGHLIGHT_SWATCHES,
  TEXT_COLOUR_SWATCHES,
} from './colourPalette';
import { ModeSwitch } from './ModeSwitch';
import { Separator } from './Separator';
import { ToolbarButton } from './ToolbarButton';
import {
  clearFormatting,
  clearInlineMark,
  currentAlignment,
  currentBlockStyle,
  currentFontFamily,
  currentFontSize,
  currentHighlightColour,
  currentTextColour,
  isInList,
  markPresence,
  markTypes,
  setAlignment,
  setBlockStyle,
  setInlineMark,
  toggleBold,
  toggleItalic,
  toggleList,
  toggleStrike,
  toggleUnderline,
} from '../../editor/commands';
import { FONT_FAMILIES, FONT_SIZES } from '../../editor/model/textStyle';
import type { EditingMode } from '../workspace/useWorkspace';

interface FormattingToolbarProps {
  readonly state: EditorState | null;
  readonly mode: EditingMode;
  readonly onDispatch: (transaction: Transaction) => void;
  readonly onFocusEditor: () => void;
  readonly onOpenLink: () => void;
  readonly onModeChange: (mode: EditingMode) => void;
}

function presenceToPressed(presence: ReturnType<typeof markPresence>): boolean | 'mixed' {
  if (presence === 'active') return true;
  if (presence === 'mixed') return 'mixed';
  return false;
}

export function FormattingToolbar({
  state,
  mode,
  onDispatch,
  onFocusEditor,
  onOpenLink,
  onModeChange,
}: FormattingToolbarProps) {
  const [lastTextColour, setLastTextColour] = useState(DEFAULT_TEXT_COLOUR);
  const [lastHighlight, setLastHighlight] = useState(DEFAULT_HIGHLIGHT_COLOUR);

  const richEnabled = mode === 'rich' && state !== null;
  const disabled = !richEnabled;

  function run(command: ReturnType<typeof toggleBold>) {
    if (!state || !richEnabled) return;
    if (command(state, (transaction) => onDispatch(transaction))) onFocusEditor();
  }

  const active = {
    bold: state ? markPresence(state, markTypes.bold) : 'inactive',
    italic: state ? markPresence(state, markTypes.italic) : 'inactive',
    underline: state ? markPresence(state, markTypes.underline) : 'inactive',
    strike: state ? markPresence(state, markTypes.strike) : 'inactive',
    link: state ? markPresence(state, markTypes.link) : 'inactive',
    fontFamily: state ? currentFontFamily(state) : null,
    fontSize: state ? currentFontSize(state) : null,
    blockStyle: state ? currentBlockStyle(state) : 'normal',
    alignment: state ? currentAlignment(state) : 'left',
    bulletList: state ? isInList(state, 'bullet_list') : false,
    orderedList: state ? isInList(state, 'ordered_list') : false,
    inList: state ? isInList(state) : false,
    textColour: state ? currentTextColour(state) : null,
    highlight: state ? currentHighlightColour(state) : null,
    textColourMixed: state ? markPresence(state, markTypes.textColor) === 'mixed' : false,
    highlightMixed: state ? markPresence(state, markTypes.highlight) === 'mixed' : false,
    textColourPresence: state ? markPresence(state, markTypes.textColor) : 'inactive',
    highlightPresence: state ? markPresence(state, markTypes.highlight) : 'inactive',
    fontFamilyMixed: state ? markPresence(state, markTypes.fontFamily) === 'mixed' : false,
    fontSizeMixed: state ? markPresence(state, markTypes.fontSize) === 'mixed' : false,
  };

  const textColour = active.textColour ?? lastTextColour;
  const highlight = active.highlight ?? lastHighlight;
  const sizeValue = active.fontSize ?? '';
  const sizeOptions = [...FONT_SIZES.map((size) => `${size}px`)];
  if (sizeValue && !sizeOptions.includes(sizeValue)) sizeOptions.push(sizeValue);
  const familyValue = active.fontFamilyMixed ? '__mixed' : (active.fontFamily ?? '');
  const formattedSizeValue = active.fontSizeMixed ? '__mixed' : sizeValue;

  function toolbarButton(
    label: string,
    icon: ReactNode,
    pressed: boolean | 'mixed',
    onClick: () => void,
    tooltip?: string,
  ) {
    return (
      <ToolbarButton
        label={label}
        tooltip={tooltip}
        icon={icon}
        pressed={pressed}
        disabled={disabled}
        onClick={onClick}
      />
    );
  }

  return (
    <div
      className="formatting-toolbar"
      role="toolbar"
      aria-label="Formatting"
      data-testid="formatting-toolbar"
    >
      <div className="toolbar-group">
        {toolbarButton(
          'Bold',
          <Bold size={15} aria-hidden="true" />,
          presenceToPressed(active.bold),
          () => run(toggleBold()),
          'Bold (Ctrl+B)',
        )}
        {toolbarButton(
          'Italic',
          <Italic size={15} aria-hidden="true" />,
          presenceToPressed(active.italic),
          () => run(toggleItalic()),
          'Italic (Ctrl+I)',
        )}
        {toolbarButton(
          'Underline',
          <Underline size={15} aria-hidden="true" />,
          presenceToPressed(active.underline),
          () => run(toggleUnderline()),
          'Underline (Ctrl+U)',
        )}
        {toolbarButton(
          'Strikethrough',
          <Strikethrough size={15} aria-hidden="true" />,
          presenceToPressed(active.strike),
          () => run(toggleStrike()),
          'Strikethrough (Ctrl+Shift+X)',
        )}
        <ToolbarButton
          label="Clear formatting"
          tooltip="Clear formatting"
          icon={<Eraser size={15} aria-hidden="true" />}
          disabled={disabled}
          onClick={() => run(clearFormatting())}
        />
      </div>

      <Separator />

      <div className="toolbar-group">
        <ColourPicker
          label="Text colour"
          value={textColour}
          disabled={disabled}
          mixed={active.textColourMixed}
          icon={<Palette size={14} aria-hidden="true" />}
          options={TEXT_COLOUR_SWATCHES}
          hasMark={active.textColourPresence !== 'inactive'}
          onClear={() => run(clearInlineMark(markTypes.textColor))}
          onChange={(colour) => {
            setLastTextColour(colour);
            run(setInlineMark(markTypes.textColor, { color: colour }));
          }}
        />
        <ColourPicker
          label="Highlight colour"
          value={highlight}
          disabled={disabled}
          mixed={active.highlightMixed}
          icon={<Highlighter size={14} aria-hidden="true" />}
          options={HIGHLIGHT_SWATCHES}
          hasMark={active.highlightPresence !== 'inactive'}
          onClear={() => run(clearInlineMark(markTypes.highlight))}
          onChange={(colour) => {
            setLastHighlight(colour);
            run(setInlineMark(markTypes.highlight, { color: colour }));
          }}
        />
      </div>

      <Separator />

      <div className="toolbar-group typography-group">
        <span className="toolbar-select-wrap select-font">
          <select
            className="toolbar-select"
            aria-label="Font family"
            title="Font family"
            value={familyValue}
            disabled={disabled}
            onChange={(event) => {
              const family = event.target.value;
              // A toolbar select is a one-shot control: keep DOM focus off it so
              // WebKitGTK does not leave a focus ring behind after the menu closes.
              event.currentTarget.blur();
              if (!family) run(clearInlineMark(markTypes.fontFamily));
              else run(setInlineMark(markTypes.fontFamily, { family }));
            }}
          >
            <option value="">Default</option>
            {active.fontFamilyMixed && (
              <option value="__mixed" disabled>
                Mixed
              </option>
            )}
            {FONT_FAMILIES.map((family) => (
              <option key={family.id} value={family.id}>
                {family.label}
              </option>
            ))}
          </select>
          <ChevronDown className="toolbar-select-chevron" size={12} aria-hidden="true" />
        </span>
        <span className="toolbar-select-wrap select-size">
          <select
            className="toolbar-select"
            aria-label="Font size"
            title="Font size"
            value={formattedSizeValue}
            disabled={disabled}
            onChange={(event) => {
              const size = event.target.value;
              event.currentTarget.blur();
              if (!size) run(clearInlineMark(markTypes.fontSize));
              else run(setInlineMark(markTypes.fontSize, { size }));
            }}
          >
            <option value="">Auto</option>
            {active.fontSizeMixed && (
              <option value="__mixed" disabled>
                Mixed
              </option>
            )}
            {sizeOptions.map((size) => (
              <option key={size} value={size}>
                {size.replace('px', '')}
              </option>
            ))}
          </select>
          <ChevronDown className="toolbar-select-chevron" size={12} aria-hidden="true" />
        </span>
        <span className="toolbar-select-wrap select-heading">
          <select
            className="toolbar-select"
            aria-label="Paragraph style"
            title="Paragraph style"
            value={active.blockStyle}
            disabled={disabled || active.inList}
            onChange={(event) => {
              const value = event.target.value;
              event.currentTarget.blur();
              if (value === 'normal' || value === 'h1' || value === 'h2' || value === 'h3') {
                run(setBlockStyle(value));
              }
            }}
          >
            <option value="normal">Normal</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
          </select>
          <ChevronDown className="toolbar-select-chevron" size={12} aria-hidden="true" />
        </span>
      </div>

      <Separator />

      <div className="toolbar-group">
        {toolbarButton(
          'Bulleted list',
          <List size={15} aria-hidden="true" />,
          active.bulletList,
          () => run(toggleList('bullet')),
        )}
        {toolbarButton(
          'Numbered list',
          <ListOrdered size={15} aria-hidden="true" />,
          active.orderedList,
          () => run(toggleList('ordered')),
        )}
        {toolbarButton(
          'Insert link',
          <Link2 size={15} aria-hidden="true" />,
          presenceToPressed(active.link),
          onOpenLink,
          'Insert link (Ctrl+K)',
        )}
      </div>

      <Separator />

      <div className="toolbar-group">
        {toolbarButton(
          'Align left',
          <AlignLeft size={15} aria-hidden="true" />,
          active.alignment === 'left',
          () => run(setAlignment('left')),
        )}
        {toolbarButton(
          'Align centre',
          <AlignCenter size={15} aria-hidden="true" />,
          active.alignment === 'center',
          () => run(setAlignment('center')),
        )}
        {toolbarButton(
          'Align right',
          <AlignRight size={15} aria-hidden="true" />,
          active.alignment === 'right',
          () => run(setAlignment('right')),
        )}
      </div>

      <ModeSwitch mode={mode} disabled={state === null} onChange={onModeChange} />
    </div>
  );
}
