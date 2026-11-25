import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FindBar } from './FindBar';

function setup(overrides: Record<string, unknown> = {}) {
  const props = {
    open: true,
    replaceMode: false,
    query: 'note',
    replacement: '',
    focusNonce: 0,
    caseSensitive: false,
    wholeWord: false,
    currentIndex: 0,
    total: 3,
    message: null,
    onQueryChange: vi.fn(),
    onReplacementChange: vi.fn(),
    onToggleCaseSensitive: vi.fn(),
    onToggleWholeWord: vi.fn(),
    onNext: vi.fn(),
    onPrevious: vi.fn(),
    onToggleReplaceMode: vi.fn(),
    onReplaceCurrent: vi.fn(),
    onReplaceAll: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<FindBar {...props} />);
  return props;
}

describe('FindBar', () => {
  it('shows the current match count and navigates with Enter and Shift+Enter', async () => {
    const user = userEvent.setup();
    const props = setup();
    const input = screen.getByLabelText('Find text');
    expect(input).toHaveFocus();
    expect(screen.getByTestId('find-count')).toHaveTextContent('1 of 3');

    await user.keyboard('{Enter}');
    expect(props.onNext).toHaveBeenCalledTimes(1);
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(props.onPrevious).toHaveBeenCalledTimes(1);
    expect(props.onQueryChange).not.toHaveBeenCalled();
  });

  it('toggles case and whole-word matching', async () => {
    const user = userEvent.setup();
    const props = setup();
    await user.click(screen.getByRole('button', { name: 'Match case' }));
    await user.click(screen.getByRole('button', { name: 'Whole words' }));
    expect(props.onToggleCaseSensitive).toHaveBeenCalled();
    expect(props.onToggleWholeWord).toHaveBeenCalled();
  });

  it('opens replace controls and exposes replace actions with feedback', async () => {
    const user = userEvent.setup();
    const props = setup({ replaceMode: true, message: 'Replaced 2 occurrences.' });
    expect(screen.getByLabelText('Replace with')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Replaced 2 occurrences.');
    await user.click(screen.getByRole('button', { name: 'Replace' }));
    await user.click(screen.getByRole('button', { name: 'Replace all' }));
    expect(props.onReplaceCurrent).toHaveBeenCalled();
    expect(props.onReplaceAll).toHaveBeenCalled();
  });

  it('closes on Escape from outside the bar, after focus has moved away', async () => {
    const user = userEvent.setup();
    const props = setup();
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard('{Escape}');
    expect(props.onClose).toHaveBeenCalled();
  });

  it('closes with Escape and disables navigation at zero matches', async () => {
    const user = userEvent.setup();
    const props = setup({ total: 0, currentIndex: -1 });
    expect(screen.getByTestId('find-count')).toHaveTextContent('No matches');
    expect(screen.getByRole('button', { name: 'Next match' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(props.onClose).toHaveBeenCalled();
  });
});
