import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LinkDialog } from './LinkDialog';

function setup(initialHref: string | null = null) {
  const onApply = vi.fn();
  const onRemove = vi.fn();
  const onClose = vi.fn();
  render(
    <LinkDialog
      open
      initialHref={initialHref}
      onApply={onApply}
      onRemove={onRemove}
      onClose={onClose}
    />,
  );
  return { onApply, onRemove, onClose };
}

describe('LinkDialog', () => {
  it('focuses the URL field and applies a normalised safe link', async () => {
    const user = userEvent.setup();
    const { onApply } = setup();

    const input = screen.getByLabelText('Link URL');
    expect(input).toHaveFocus();

    await user.type(input, 'example.com');
    await user.click(screen.getByRole('button', { name: 'Apply' }));

    expect(onApply).toHaveBeenCalledWith('https://example.com/');
  });

  it('rejects executable URL schemes', async () => {
    const user = userEvent.setup();
    const { onApply } = setup();

    await user.type(screen.getByLabelText('Link URL'), 'javascript:alert(1)');
    await user.click(screen.getByRole('button', { name: 'Apply' }));

    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/valid http, https, or mailto/i);
  });

  it('prefills an existing link and offers removal', async () => {
    const user = userEvent.setup();
    const { onRemove } = setup('https://example.com/');

    expect(screen.getByLabelText('Link URL')).toHaveValue('https://example.com/');
    await user.click(screen.getByRole('button', { name: 'Remove link' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('keeps keyboard focus inside the dialog', async () => {
    const user = userEvent.setup();
    setup();

    expect(screen.getByLabelText('Link URL')).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Apply' })).toHaveFocus();
  });

  it('closes with Escape', async () => {
    const user = userEvent.setup();
    const { onClose } = setup();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
