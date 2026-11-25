import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBar } from './StatusBar';
import type { PlaceholderTab } from '../workspace/usePlaceholderTabs';

const saved: PlaceholderTab = { id: 'saved', title: 'Saved note', unsaved: false };
const unsaved: PlaceholderTab = { id: 'unsaved', title: 'Draft', unsaved: true };

describe('StatusBar', () => {
  it('renders document placeholders and a saved state', () => {
    render(<StatusBar tab={saved} />);

    const bar = screen.getByTestId('status-bar');
    expect(bar).toHaveTextContent('Ln 1, Col 1');
    expect(bar).toHaveTextContent('Words 0');
    expect(bar).toHaveTextContent('Characters 0');
    expect(bar).toHaveTextContent('UTF-8');
    expect(bar).toHaveTextContent('100%');
    expect(bar).toHaveTextContent('Saved locally');
    expect(bar.querySelector('.status-save')).toHaveAttribute('data-tone', 'success');
  });

  it('shows unsaved changes for a draft tab', () => {
    render(<StatusBar tab={unsaved} />);

    expect(screen.getByTestId('status-bar')).toHaveTextContent('Unsaved changes');
    expect(screen.getByTestId('status-bar').querySelector('.status-save')).toHaveAttribute(
      'data-tone',
      'warning',
    );
  });

  it('shows an empty state when no note is open', () => {
    render(<StatusBar tab={null} />);

    expect(screen.getByTestId('status-bar')).toHaveTextContent('No note open');
    expect(screen.getByTestId('status-bar').querySelector('.status-save')).toHaveAttribute(
      'data-tone',
      'neutral',
    );
  });
});
