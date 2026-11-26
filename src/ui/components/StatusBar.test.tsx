import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBar } from './StatusBar';

const statistics = { line: 3, column: 7, words: 12, characters: 66 };

const detail = { cursorPosition: true, wordCount: true } as const;

describe('StatusBar', () => {
  it('shows accurate editor values and a committed save state', () => {
    render(
      <StatusBar
        hasNote
        mode="rich"
        statistics={statistics}
        zoom={100}
        saveStatus="saved"
        {...detail}
      />,
    );

    const bar = screen.getByTestId('status-bar');
    expect(bar).toHaveTextContent('Rich text');
    expect(bar).toHaveTextContent('Ln 3, Col 7');
    expect(bar).toHaveTextContent('Words 12');
    expect(bar).toHaveTextContent('Characters 66');
    expect(bar).toHaveTextContent('UTF-8');
    expect(bar).toHaveTextContent('100%');
    expect(bar).toHaveTextContent('Saved');
    expect(bar.querySelector('.status-save')).toHaveAttribute('data-tone', 'success');
  });

  it('shows plain mode, zoom, and unsaved changes', () => {
    render(
      <StatusBar
        hasNote
        mode="plain"
        statistics={statistics}
        zoom={120}
        saveStatus="unsaved"
        {...detail}
      />,
    );

    const bar = screen.getByTestId('status-bar');
    expect(bar).toHaveTextContent('Plain text');
    expect(bar).toHaveTextContent('120%');
    expect(bar).toHaveTextContent('Unsaved changes');
    expect(bar.querySelector('.status-save')).toHaveAttribute('data-tone', 'warning');
  });

  it('shows saving and save errors without claiming success', () => {
    const { rerender } = render(
      <StatusBar
        hasNote
        mode="rich"
        statistics={statistics}
        zoom={100}
        saveStatus="saving"
        {...detail}
      />,
    );
    expect(screen.getByTestId('status-bar')).toHaveTextContent('Saving…');

    rerender(
      <StatusBar
        hasNote
        mode="rich"
        statistics={statistics}
        zoom={100}
        saveStatus="error"
        saveError="database unavailable"
        {...detail}
      />,
    );
    expect(screen.getByTestId('status-bar')).toHaveTextContent('Save failed');
    expect(screen.getByTestId('status-bar').querySelector('.status-save')).toHaveAttribute(
      'title',
      'database unavailable',
    );
  });

  it('hides optional detail without hiding the save state', () => {
    render(
      <StatusBar
        hasNote
        mode="rich"
        statistics={statistics}
        zoom={100}
        saveStatus="error"
        saveError="disk full"
        cursorPosition={false}
        wordCount={false}
      />,
    );

    const bar = screen.getByTestId('status-bar');
    expect(bar).not.toHaveTextContent('Ln 3');
    expect(bar).not.toHaveTextContent('Words');
    expect(bar).not.toHaveTextContent('Characters');
    expect(bar).toHaveTextContent('Rich text');
    expect(bar).toHaveTextContent('100%');
    expect(bar).toHaveTextContent('Save failed');
  });

  it('shows an empty state when no note is open', () => {
    render(
      <StatusBar
        hasNote={false}
        mode="rich"
        statistics={{ line: 1, column: 1, words: 0, characters: 0 }}
        zoom={100}
        saveStatus="saved"
        {...detail}
      />,
    );

    expect(screen.getByTestId('status-bar')).toHaveTextContent('No note open');
  });
});
