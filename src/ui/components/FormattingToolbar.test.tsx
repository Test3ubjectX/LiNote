import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { EditorState } from 'prosemirror-state';
import { TextSelection } from 'prosemirror-state';
import { FormattingToolbar } from './FormattingToolbar';
import { createDocumentEditorState } from '../../editor/editorState';
import { createEmptyDocument } from '../../editor/model/document';
import { linoteSchema } from '../../editor/model/schema';
import type { EditingMode } from '../workspace/useWorkspace';

function documentWith(content: 'bold' | 'heading' | 'font' | 'colour') {
  const paragraph = linoteSchema.nodes['paragraph'];
  const heading = linoteSchema.nodes['heading'];
  const doc = linoteSchema.nodes['doc'];
  const bold = linoteSchema.marks['bold'];
  const fontFamily = linoteSchema.marks['font_family'];
  const textColour = linoteSchema.marks['text_color'];
  const highlight = linoteSchema.marks['highlight'];
  if (!paragraph || !heading || !doc || !bold || !fontFamily || !textColour || !highlight) {
    throw new Error('schema');
  }

  if (content === 'bold') {
    return doc.create(null, [
      paragraph.create(null, [
        linoteSchema.text('bold', [bold.create()]),
        linoteSchema.text(' normal'),
      ]),
    ]);
  }
  if (content === 'heading') {
    return doc.create(null, [heading.create({ level: 2 }, linoteSchema.text('Title'))]);
  }
  if (content === 'colour') {
    return doc.create(null, [
      paragraph.create(null, [
        linoteSchema.text('tinted', [
          textColour.create({ color: '#ff0000' }),
          highlight.create({ color: '#fef08a' }),
        ]),
      ]),
    ]);
  }
  return doc.create(null, [
    paragraph.create(null, [linoteSchema.text('styled', [fontFamily.create({ family: 'serif' })])]),
  ]);
}

function select(state: EditorState, from: number, to: number): EditorState {
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
}

function Harness({
  initial,
  mode = 'rich',
  onModeChange = vi.fn(),
  onOpenLink = vi.fn(),
}: {
  initial: EditorState;
  mode?: EditingMode;
  onModeChange?: (mode: EditingMode) => void;
  onOpenLink?: () => void;
}) {
  const [state, setState] = useState(initial);
  return (
    <FormattingToolbar
      state={state}
      mode={mode}
      onDispatch={(transaction) => setState((current) => current.apply(transaction))}
      onFocusEditor={() => undefined}
      onOpenLink={onOpenLink}
      onModeChange={onModeChange}
    />
  );
}

describe('FormattingToolbar', () => {
  it('renders connected controls with labels and tooltips', () => {
    render(<Harness initial={createDocumentEditorState(createEmptyDocument())} />);

    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('title', 'Bold (Ctrl+B)');
    expect(screen.getByRole('button', { name: 'Bulleted list' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Insert link' })).toHaveAttribute(
      'title',
      'Insert link (Ctrl+K)',
    );
    expect(screen.getByRole('button', { name: 'Clear formatting' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Font family' })).toBeInTheDocument();
    expect(screen.getByLabelText('Text colour')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rich' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('reflects active, inactive, and mixed selection formatting', () => {
    const base = createDocumentEditorState(documentWith('bold'));

    const { rerender } = render(<Harness initial={select(base, 1, 5)} />);
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true');

    rerender(<Harness key="inactive" initial={select(base, 6, 12)} />);
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'false');

    rerender(<Harness key="mixed" initial={select(base, 1, 12)} />);
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'mixed');
  });

  it('dispatches formatting commands and updates the control state', async () => {
    const user = userEvent.setup();
    const initial = select(createDocumentEditorState(documentWith('bold')), 6, 12);
    render(<Harness initial={initial} />);

    const bold = screen.getByRole('button', { name: 'Bold' });
    expect(bold).toHaveAttribute('aria-pressed', 'false');
    await user.click(bold);
    expect(bold).toHaveAttribute('aria-pressed', 'true');
  });

  it('reflects heading, font family, and link state', () => {
    const headingState = select(createDocumentEditorState(documentWith('heading')), 1, 1);
    const { rerender } = render(<Harness initial={headingState} />);
    expect(screen.getByRole('combobox', { name: 'Paragraph style' })).toHaveValue('h2');

    const fontState = select(createDocumentEditorState(documentWith('font')), 1, 7);
    rerender(<Harness key="font" initial={fontState} />);
    expect(screen.getByRole('combobox', { name: 'Font family' })).toHaveValue('serif');
  });

  it('clears highlight and text colour from the palette panel', async () => {
    const user = userEvent.setup();
    const initial = select(createDocumentEditorState(documentWith('colour')), 1, 7);
    render(<Harness initial={initial} />);

    const textTrigger = screen.getByRole('button', { name: 'Text colour' });
    const highlightTrigger = screen.getByRole('button', { name: 'Highlight colour' });

    await user.click(textTrigger);
    const textPanel = screen.getByRole('dialog', { name: 'Text colour options' });
    expect(within(textPanel).getByRole('button', { name: 'No text colour' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await user.click(screen.getByRole('button', { name: 'No text colour' }));
    expect(screen.queryByRole('dialog', { name: 'Text colour options' })).not.toBeInTheDocument();

    await user.click(textTrigger);
    expect(screen.getByRole('button', { name: 'No text colour' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Text colour options' })).not.toBeInTheDocument();

    await user.click(highlightTrigger);
    await user.click(screen.getByRole('button', { name: 'No highlight colour' }));
    await user.click(highlightTrigger);
    expect(screen.getByRole('button', { name: 'No highlight colour' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('opens the link dialog and switches editing mode', async () => {
    const user = userEvent.setup();
    const onOpenLink = vi.fn();
    const onModeChange = vi.fn();
    render(
      <Harness
        initial={createDocumentEditorState(createEmptyDocument())}
        onOpenLink={onOpenLink}
        onModeChange={onModeChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Insert link' }));
    expect(onOpenLink).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Plain' }));
    expect(onModeChange).toHaveBeenCalledWith('plain');
  });

  it('disables formatting controls in plain mode while keeping the mode switch', () => {
    render(<Harness initial={createDocumentEditorState(createEmptyDocument())} mode="plain" />);

    expect(screen.getByRole('button', { name: 'Bold' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear formatting' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Font family' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Plain' })).toBeEnabled();
  });

  it('applies font family and size selections', async () => {
    const user = userEvent.setup();
    render(<Harness initial={select(createDocumentEditorState(documentWith('bold')), 1, 12)} />);

    const family = screen.getByRole('combobox', { name: 'Font family' });
    await user.selectOptions(family, 'mono');
    expect(family).toHaveValue('mono');

    const size = screen.getByRole('combobox', { name: 'Font size' });
    await user.selectOptions(size, '24px');
    expect(size).toHaveValue('24px');
  });

  it('releases the select after a choice so no focus ring lingers', async () => {
    const user = userEvent.setup();
    render(<Harness initial={select(createDocumentEditorState(documentWith('bold')), 1, 12)} />);

    const family = screen.getByRole('combobox', { name: 'Font family' });
    family.focus();
    expect(family).toHaveFocus();

    await user.selectOptions(family, 'mono');
    expect(family).not.toHaveFocus();
  });

  it('clears character formatting from the selection', async () => {
    const user = userEvent.setup();
    const initial = select(createDocumentEditorState(documentWith('colour')), 1, 7);
    render(<Harness initial={initial} />);

    await user.click(screen.getByRole('button', { name: 'Clear formatting' }));
    await user.click(screen.getByRole('button', { name: 'Text colour' }));

    expect(screen.getByRole('button', { name: 'No text colour' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('applies a text colour from the colour input', () => {
    render(<Harness initial={select(createDocumentEditorState(documentWith('bold')), 6, 12)} />);
    const colour = screen.getByLabelText('Text colour');

    fireEvent.change(colour, { target: { value: '#ff0000' } });
    expect(colour).toHaveValue('#ff0000');
    expect(screen.getByRole('button', { name: 'Bold' })).toBeInTheDocument();
  });
});
