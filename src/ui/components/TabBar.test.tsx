import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TabBar } from './TabBar';
import type { PlaceholderTab } from '../workspace/usePlaceholderTabs';

const TABS: PlaceholderTab[] = [
  { id: 'one', title: 'First note', unsaved: false },
  { id: 'two', title: 'Second note', unsaved: true },
  { id: 'three', title: 'Third note', unsaved: false },
];

describe('TabBar', () => {
  it('renders active, inactive, unsaved, and close states', () => {
    render(
      <TabBar
        tabs={TABS}
        activeTabId="one"
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onNewTab={vi.fn()}
      />,
    );

    const first = screen.getByRole('tab', { name: 'First note' });
    const second = screen.getByRole('tab', { name: 'Second note, unsaved changes' });

    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(second).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByLabelText('Close First note')).toBeInTheDocument();
    expect(screen.getByLabelText('Close Second note')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New tab' })).toBeInTheDocument();
  });

  it('selects and closes tabs through callbacks', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <TabBar
        tabs={TABS}
        activeTabId="one"
        onSelect={onSelect}
        onClose={onClose}
        onNewTab={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('tab', { name: 'Third note' }));
    expect(onSelect).toHaveBeenCalledWith('three');

    await user.click(screen.getByLabelText('Close Second note'));
    expect(onClose).toHaveBeenCalledWith('two');
  });

  it('adds a placeholder tab through the new-tab control', async () => {
    const user = userEvent.setup();
    const onNewTab = vi.fn();
    render(
      <TabBar
        tabs={TABS}
        activeTabId="one"
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onNewTab={onNewTab}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'New tab' }));
    expect(onNewTab).toHaveBeenCalledTimes(1);
  });

  it('moves selection with arrow keys', () => {
    const onSelect = vi.fn();
    render(
      <TabBar
        tabs={TABS}
        activeTabId="one"
        onSelect={onSelect}
        onClose={vi.fn()}
        onNewTab={vi.fn()}
      />,
    );

    const first = screen.getByRole('tab', { name: 'First note' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });

    expect(onSelect).toHaveBeenCalledWith('two');
    expect(screen.getByRole('tab', { name: 'Second note, unsaved changes' })).toHaveFocus();
  });

  it('renders an empty tab strip with only the new-tab control', () => {
    render(
      <TabBar
        tabs={[]}
        activeTabId={null}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onNewTab={vi.fn()}
      />,
    );

    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'New tab' })).toBeInTheDocument();
  });
});
