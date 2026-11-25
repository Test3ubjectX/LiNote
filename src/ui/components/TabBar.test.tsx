import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TabBar } from './TabBar';
import { createDocumentEditorState } from '../../editor/editorState';
import { createEmptyDocument } from '../../editor/model/document';
import type { WorkspaceTab } from '../workspace/useWorkspace';

function makeTab(id: string, title: string, dirty = false): WorkspaceTab {
  const document = createEmptyDocument();
  return {
    id,
    title,
    session: {
      state: createDocumentEditorState(document),
      baseline: document,
      revision: 0,
      mode: 'rich',
      draft: '',
      projection: '',
      dirty,
      zoom: 100,
      plainAnchor: 0,
      plainCaret: 0,
      scrollTop: 0,
      viewDirty: false,
      saveStatus: dirty ? 'unsaved' : 'saved',
      external: null,
      externalDirty: false,
    },
  };
}

const TABS: WorkspaceTab[] = [
  makeTab('one', 'First note'),
  makeTab('two', 'Second note', true),
  makeTab('three', 'Third note'),
];

function setupWithTabs(tabs: WorkspaceTab[], activeId = tabs[0]?.id ?? null) {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  const onCloseOthers = vi.fn();
  const onCloseRight = vi.fn();
  const onRename = vi.fn();
  const onReorder = vi.fn();
  const onNewTab = vi.fn();
  render(
    <TabBar
      tabs={tabs}
      activeTabId={activeId}
      onSelect={onSelect}
      onClose={onClose}
      onCloseOthers={onCloseOthers}
      onCloseRight={onCloseRight}
      onRename={onRename}
      onReorder={onReorder}
      onNewTab={onNewTab}
    />,
  );
  return { onSelect, onClose, onCloseOthers, onCloseRight, onRename, onReorder, onNewTab };
}

function setup(activeId = 'one') {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  const onCloseOthers = vi.fn();
  const onCloseRight = vi.fn();
  const onRename = vi.fn();
  const onReorder = vi.fn();
  const onNewTab = vi.fn();
  render(
    <TabBar
      tabs={TABS}
      activeTabId={activeId}
      onSelect={onSelect}
      onClose={onClose}
      onCloseOthers={onCloseOthers}
      onCloseRight={onCloseRight}
      onRename={onRename}
      onReorder={onReorder}
      onNewTab={onNewTab}
    />,
  );
  return { onSelect, onClose, onCloseOthers, onCloseRight, onRename, onReorder, onNewTab };
}

describe('TabBar', () => {
  it('renders active, inactive, unsaved, and close states', () => {
    setup();
    const first = screen.getByRole('tab', { name: 'First note' });
    const second = screen.getByRole('tab', { name: 'Second note, unsaved changes' });
    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(second).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByLabelText('Close First note')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New tab' })).toBeInTheDocument();
  });

  it('shows the app mark before the first tab', () => {
    setup();

    const mark = document.querySelector('.tab-bar-mark');
    const strip = screen.getByRole('tablist', { name: 'Open notes' });
    const firstTab = within(strip).getAllByRole('tab')[0] as HTMLElement;

    expect(mark).not.toBeNull();
    expect(mark?.tagName.toLowerCase()).toBe('svg');
    expect(mark?.getAttribute('aria-hidden')).toBe('true');
    const relation = mark ? mark.compareDocumentPosition(firstTab) : 0;
    expect(relation & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the new-tab control inside the strip, after the last tab', () => {
    setup();

    const strip = screen.getByRole('tablist', { name: 'Open notes' });
    const newTab = within(strip).getByRole('button', { name: 'New tab' });
    const tabs = within(strip).getAllByRole('tab');
    const lastTab = tabs[tabs.length - 1] as HTMLElement;

    expect(newTab).toBeInTheDocument();
    expect(
      Boolean(lastTab.compareDocumentPosition(newTab) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
  });

  it('selects, closes, and creates tabs', async () => {
    const user = userEvent.setup();
    const { onSelect, onClose, onNewTab } = setup();

    await user.click(screen.getByRole('tab', { name: 'Third note' }));
    expect(onSelect).toHaveBeenCalledWith('three');

    await user.click(screen.getByLabelText('Close Second note'));
    expect(onClose).toHaveBeenCalledWith('two');

    await user.click(screen.getByRole('button', { name: 'New tab' }));
    expect(onNewTab).toHaveBeenCalledTimes(1);
  });

  it('closes with middle click and keyboard arrows', () => {
    const { onClose, onSelect } = setup();
    const first = screen.getByRole('tab', { name: 'First note' });

    fireEvent(first, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    expect(onClose).toHaveBeenCalledWith('one');

    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenCalledWith('two');
    expect(screen.getByRole('tab', { name: 'Second note, unsaved changes' })).toHaveFocus();
  });

  it('renames through double-click with Enter and Escape', async () => {
    const user = userEvent.setup();
    const { onRename } = setup();

    await user.dblClick(screen.getByRole('tab', { name: 'Third note' }));
    const input = screen.getByLabelText('Note title');
    await user.clear(input);
    await user.type(input, 'Renamed note{Enter}');
    expect(onRename).toHaveBeenCalledWith('three', 'Renamed note');

    await user.dblClick(screen.getByRole('tab', { name: 'Third note' }));
    const cancelled = screen.getByLabelText('Note title');
    await user.clear(cancelled);
    await user.keyboard('{Escape}');
    expect(screen.queryByLabelText('Note title')).not.toBeInTheDocument();
  });

  it('exposes context-menu actions', async () => {
    const user = userEvent.setup();
    const { onCloseOthers, onCloseRight } = setup();

    fireEvent.contextMenu(screen.getByTestId('tab-two'), { clientX: 20, clientY: 20 });
    expect(screen.getByRole('menu', { name: 'Tab actions' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Close other tabs' }));
    expect(onCloseOthers).toHaveBeenCalledWith('two');

    fireEvent.contextMenu(screen.getByTestId('tab-two'), { clientX: 20, clientY: 20 });
    await user.click(screen.getByRole('menuitem', { name: 'Close tabs to the right' }));
    expect(onCloseRight).toHaveBeenCalledWith('two');
  });

  it('reorders tabs by drag and drop', () => {
    const { onReorder } = setup();
    const dataTransfer = {
      effectAllowed: 'none',
      dropEffect: 'none',
      setData: vi.fn(),
      getData: vi.fn(),
    };

    fireEvent.dragStart(screen.getByTestId('tab-one'), { dataTransfer });
    fireEvent.dragOver(screen.getByTestId('tab-three'), {
      dataTransfer,
      clientX: 10,
    });
    fireEvent.drop(screen.getByTestId('tab-three'), { dataTransfer });

    expect(onReorder).toHaveBeenCalledWith(['two', 'three', 'one']);
  });

  it('marks external-file tabs dirty and disables renaming', async () => {
    const user = userEvent.setup();
    const base = makeTab('four', 'note.md');
    const externalTab: WorkspaceTab = {
      ...base,
      session: {
        ...base.session,
        external: {
          path: '/tmp/note.md',
          format: 'md',
          fingerprint: '1-2-abc',
          mtimeMs: 2,
          sizeBytes: 1,
          savedAtMs: 3,
          savedRevision: 0,
        },
        externalDirty: true,
      },
    };
    const { onRename } = setupWithTabs([externalTab]);

    expect(screen.getByRole('tab', { name: 'note.md, unsaved changes' })).toBeInTheDocument();
    await user.dblClick(screen.getByRole('tab', { name: 'note.md, unsaved changes' }));
    expect(screen.queryByLabelText('Note title')).not.toBeInTheDocument();

    fireEvent.contextMenu(screen.getByTestId('tab-four'), { clientX: 20, clientY: 20 });
    expect(screen.getByRole('menuitem', { name: 'Rename…' })).toBeDisabled();
    expect(onRename).not.toHaveBeenCalled();
  });

  it('renders only the new-tab control when no notes are open', () => {
    render(
      <TabBar
        tabs={[]}
        activeTabId={null}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onCloseOthers={vi.fn()}
        onCloseRight={vi.fn()}
        onRename={vi.fn()}
        onReorder={vi.fn()}
        onNewTab={vi.fn()}
      />,
    );

    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'New tab' })).toBeInTheDocument();
  });
});
