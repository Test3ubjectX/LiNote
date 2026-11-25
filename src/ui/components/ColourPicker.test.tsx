import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ColourPicker } from './ColourPicker';
import type { ColourSwatch } from './colourPalette';

const OPTIONS: readonly ColourSwatch[] = [
  { value: '#b42318', label: 'Red' },
  { value: '#1d4ed8', label: 'Blue' },
];

function renderPicker(overrides: Partial<Parameters<typeof ColourPicker>[0]> = {}) {
  const props = {
    label: 'Text colour',
    value: '#1c2430',
    icon: <span aria-hidden="true" />,
    options: OPTIONS,
    hasMark: false,
    onChange: vi.fn(),
    onClear: vi.fn(),
    ...overrides,
  };
  render(<ColourPicker {...props} />);
  return props;
}

describe('ColourPicker', () => {
  it('opens a palette with a no-colour choice and the preset swatches', async () => {
    const user = userEvent.setup();
    renderPicker({ hasMark: true, value: '#b42318' });

    expect(screen.queryByRole('dialog', { name: 'Text colour options' })).not.toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: 'Text colour' });
    await user.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: 'Text colour options' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No text colour' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Text colour: Red' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Text colour: Blue' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('applies a preset swatch and closes the panel', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();
    await user.click(screen.getByRole('button', { name: 'Text colour' }));

    await user.click(screen.getByRole('button', { name: 'Text colour: Blue' }));

    expect(onChange).toHaveBeenCalledWith('#1d4ed8');
    expect(screen.queryByRole('dialog', { name: 'Text colour options' })).not.toBeInTheDocument();
  });

  it('clears the mark from the no-colour choice', async () => {
    const user = userEvent.setup();
    const { onClear, onChange } = renderPicker({ hasMark: true });
    await user.click(screen.getByRole('button', { name: 'Text colour' }));

    await user.click(screen.getByRole('button', { name: 'No text colour' }));

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Text colour options' })).not.toBeInTheDocument();
  });

  it('applies a custom colour without closing the panel', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();
    await user.click(screen.getByRole('button', { name: 'Text colour' }));

    const input = screen.getByLabelText<HTMLInputElement>('Custom text colour');
    fireEvent.change(input, { target: { value: '#00ff00' } });

    // A native colour dialog runs outside the page, so the panel stays open.
    expect(onChange).toHaveBeenLastCalledWith('#00ff00');
    expect(screen.getByRole('dialog', { name: 'Text colour options' })).toBeInTheDocument();
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    renderPicker();
    const trigger = screen.getByRole('button', { name: 'Text colour' });
    await user.click(trigger);

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: 'Text colour options' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes when the pointer goes outside the panel', async () => {
    const user = userEvent.setup();
    renderPicker();
    await user.click(screen.getByRole('button', { name: 'Text colour' }));

    await user.click(document.body);

    expect(screen.queryByRole('dialog', { name: 'Text colour options' })).not.toBeInTheDocument();
  });

  it('does not open while the toolbar is disabled', async () => {
    const user = userEvent.setup();
    renderPicker({ disabled: true });

    await user.click(screen.getByRole('button', { name: 'Text colour' }));

    expect(screen.queryByRole('dialog', { name: 'Text colour options' })).not.toBeInTheDocument();
  });
});
