import { render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PlainTextEditor } from './PlainTextEditor';

function props(overrides: Partial<ComponentProps<typeof PlainTextEditor>> = {}) {
  return {
    value: 'first line\nsecond line\nthird line',
    initialAnchor: 0,
    initialHead: 0,
    label: 'Plain-text editor',
    searchMatches: [],
    activeMatchIndex: 0,
    spellRanges: [],
    lineNumbers: false,
    onChange: vi.fn(),
    onSelectionChange: vi.fn(),
    onSpellContextMenu: vi.fn(),
    ...overrides,
  };
}

describe('PlainTextEditor row numbers', () => {
  it('renders one numbered block per logical line when enabled', () => {
    const { container } = render(<PlainTextEditor {...props({ lineNumbers: true })} />);

    const lines = Array.from(container.querySelectorAll('.plain-line'));
    expect(lines).toHaveLength(3);
    expect(lines.map((line) => line.getAttribute('data-line-number'))).toEqual(['1', '2', '3']);
    expect(container.querySelector('.plain-editor-shell')).toHaveAttribute(
      'data-line-numbers',
      'true',
    );
  });

  it('leaves the gutter empty when the setting is off', () => {
    const { container } = render(<PlainTextEditor {...props()} />);

    expect(container.querySelectorAll('.plain-line')).toHaveLength(3);
    expect(container.querySelector('[data-line-number]')).toBeNull();
    expect(container.querySelector('.plain-editor-shell')).toHaveAttribute(
      'data-line-numbers',
      'false',
    );
  });

  it('keeps the textarea editable and its value intact', () => {
    render(<PlainTextEditor {...props({ lineNumbers: true })} />);

    const textarea = screen.getByRole('textbox', { name: 'Plain-text editor' });
    expect(textarea).toHaveValue('first line\nsecond line\nthird line');
    expect(textarea).not.toBeDisabled();
  });
});
