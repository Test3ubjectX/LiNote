import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Switch } from './Switch';

describe('Switch', () => {
  it('exposes a labelled two-state control described by its hint', () => {
    render(
      <Switch label="Row numbers" hint="Number every line." checked={false} onChange={vi.fn()} />,
    );

    const control = screen.getByRole('switch', { name: 'Row numbers' });
    expect(control).not.toBeChecked();
    expect(control).toHaveAccessibleDescription('Number every line.');
  });

  it('reports the next state when clicked and with the keyboard', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<Switch label="Row numbers" checked={false} onChange={onChange} />);

    await user.click(screen.getByRole('switch', { name: 'Row numbers' }));
    expect(onChange).toHaveBeenLastCalledWith(true);

    rerender(<Switch label="Row numbers" checked onChange={onChange} />);
    const control = screen.getByRole('switch', { name: 'Row numbers' });
    expect(control).toBeChecked();
    control.focus();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('does not change while disabled', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Switch label="Row numbers" checked={false} disabled onChange={onChange} />);

    const control = screen.getByRole('switch', { name: 'Row numbers' });
    expect(control).toBeDisabled();
    await user.click(control);
    expect(onChange).not.toHaveBeenCalled();
  });
});
