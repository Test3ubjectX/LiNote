import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { FormattingToolbar } from './FormattingToolbar';

describe('FormattingToolbar', () => {
  it('renders labelled controls and tooltips', () => {
    render(<FormattingToolbar />);

    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('title', 'Bold');
    expect(screen.getByRole('button', { name: 'Bulleted list' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Insert link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Align left' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Font family' })).toBeInTheDocument();
    expect(screen.getByLabelText('Text colour')).toBeInTheDocument();
    expect(screen.getByTestId('formatting-toolbar')).toHaveTextContent('Preview');
  });

  it('toggles mark and alignment pressed states', async () => {
    const user = userEvent.setup();
    render(<FormattingToolbar />);

    const bold = screen.getByRole('button', { name: 'Bold' });
    expect(bold).toHaveAttribute('aria-pressed', 'true');
    await user.click(bold);
    expect(bold).toHaveAttribute('aria-pressed', 'false');

    const italic = screen.getByRole('button', { name: 'Italic' });
    await user.click(italic);
    expect(italic).toHaveAttribute('aria-pressed', 'true');

    const right = screen.getByRole('button', { name: 'Align right' });
    await user.click(right);
    expect(right).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Align left' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('keeps select and colour values in visual state only', async () => {
    const user = userEvent.setup();
    render(<FormattingToolbar />);

    const family = screen.getByRole('combobox', { name: 'Font family' });
    await user.selectOptions(family, 'serif');
    expect(family).toHaveValue('serif');

    const size = screen.getByRole('combobox', { name: 'Font size' });
    await user.selectOptions(size, '24');
    expect(size).toHaveValue('24');

    const colour = screen.getByLabelText('Text colour');
    fireEvent.change(colour, { target: { value: '#ff0000' } });
    expect(colour).toHaveValue('#ff0000');
  });
});
