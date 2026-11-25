import { useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import { Plus } from 'lucide-react';
import { AppMark } from './AppMark';
import { IconButton } from './IconButton';
import { WindowControls } from './WindowControls';
import { TabContextMenu } from './TabContextMenu';
import { TabItem } from './TabItem';
import type { WorkspaceTab } from '../workspace/useWorkspace';

interface TabBarProps {
  readonly tabs: readonly WorkspaceTab[];
  readonly activeTabId: string | null;
  readonly onSelect: (id: string) => void;
  readonly onClose: (id: string) => void;
  readonly onCloseOthers: (id: string) => void;
  readonly onCloseRight: (id: string) => void;
  readonly onRename: (id: string, title: string) => void;
  readonly onReorder: (orderedIds: string[]) => void;
  readonly onNewTab: () => void;
}

interface ContextMenuState {
  readonly tabId: string;
  readonly x: number;
  readonly y: number;
}

interface DropTarget {
  readonly index: number;
  readonly side: 'before' | 'after';
}

export function TabBar({
  tabs,
  activeTabId,
  onSelect,
  onClose,
  onCloseOthers,
  onCloseRight,
  onRename,
  onReorder,
  onNewTab,
}: TabBarProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const draggingRef = useRef<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key) || tabs.length === 0 || renamingId) return;

    const buttons = Array.from(
      stripRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
    );
    const currentIndex = buttons.findIndex((button) => button === document.activeElement);
    if (currentIndex < 0) return;

    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;

    const nextTab = tabs[nextIndex];
    if (!nextTab) return;
    event.preventDefault();
    onSelect(nextTab.id);
    buttons[nextIndex]?.focus();
    buttons[nextIndex]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>, index: number) {
    if (!draggingRef.current) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const rect = event.currentTarget.getBoundingClientRect();
    setDropTarget({
      index,
      side: event.clientX < rect.left + rect.width / 2 ? 'before' : 'after',
    });
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const dragged = draggingRef.current;
    const targetId = event.currentTarget.dataset.tabId;
    if (!dragged || !targetId) {
      draggingRef.current = null;
      setDraggingId(null);
      setDropTarget(null);
      return;
    }
    const ids = tabs.map((tab) => tab.id);
    const from = ids.indexOf(dragged);
    const targetIndex = ids.indexOf(targetId);
    if (from < 0 || targetIndex < 0) {
      draggingRef.current = null;
      setDraggingId(null);
      setDropTarget(null);
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const side = event.clientX < rect.left + rect.width / 2 && rect.width > 0 ? 'before' : 'after';
    let insertAt = targetIndex + (side === 'after' ? 1 : 0);
    ids.splice(from, 1);
    if (from < insertAt) insertAt -= 1;
    insertAt = Math.max(0, Math.min(insertAt, ids.length));
    ids.splice(insertAt, 0, dragged);

    draggingRef.current = null;
    setDraggingId(null);
    setDropTarget(null);
    if (ids.some((id, index) => id !== tabs[index]?.id)) onReorder(ids);
  }

  const contextTab = contextMenu
    ? (tabs.find((tab) => tab.id === contextMenu.tabId) ?? null)
    : null;
  const contextIndex = contextMenu ? tabs.findIndex((tab) => tab.id === contextMenu.tabId) : -1;

  function focusTab(noteId: string) {
    requestAnimationFrame(() => {
      document.getElementById(`tab-button-${noteId}`)?.focus();
    });
  }

  function closeContextMenu() {
    const noteId = contextMenu?.tabId;
    setContextMenu(null);
    if (noteId) focusTab(noteId);
  }

  return (
    // The bar is also the window's grab handle: the window is undecorated, so the
    // empty strip area drags it and a double click toggles maximise. Tabs and
    // buttons are interactive elements, which the drag region skips.
    <div className="tab-bar" data-testid="tab-bar" data-tauri-drag-region="deep">
      {/* The removed title bar carried the window icon; the mark keeps that identity
          at the start of the strip, immediately before the first tab. */}
      <AppMark />
      <div
        className="tab-strip"
        role="tablist"
        aria-label="Open notes"
        ref={stripRef}
        onKeyDown={handleKeyDown}
      >
        {tabs.map((tab, index) => (
          <TabItem
            key={tab.id}
            tab={tab}
            index={index}
            active={tab.id === activeTabId}
            renaming={tab.id === renamingId}
            canRename={tab.session.external === null}
            dragging={tab.id === draggingId}
            dropSide={dropTarget?.index === index ? dropTarget.side : null}
            onSelect={onSelect}
            onClose={(id) => {
              if (renamingId === id) setRenamingId(null);
              onClose(id);
            }}
            onStartRename={(id) => {
              setContextMenu(null);
              setRenamingId(id);
            }}
            onRenameCommit={(id, title) => {
              setRenamingId(null);
              focusTab(id);
              onRename(id, title);
            }}
            onRenameCancel={() => {
              const id = renamingId;
              setRenamingId(null);
              if (id) focusTab(id);
            }}
            onContextMenu={(id, x, y) => setContextMenu({ tabId: id, x, y })}
            onDragStart={(id) => {
              draggingRef.current = id;
              setDraggingId(id);
              setContextMenu(null);
            }}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onDragEnd={() => {
              draggingRef.current = null;
              setDraggingId(null);
              setDropTarget(null);
            }}
          />
        ))}
        {/* The new-tab control follows the last tab so it moves with the strip
            instead of sitting at the far edge of the window. */}
        <IconButton label="New tab" tooltip="New tab" className="new-tab" onClick={onNewTab}>
          <Plus size={16} aria-hidden="true" />
        </IconButton>
      </div>

      <WindowControls />

      {contextMenu && contextTab && (
        <TabContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          canCloseOthers={tabs.length > 1}
          canCloseRight={contextIndex >= 0 && contextIndex < tabs.length - 1}
          canRename={contextTab.session.external === null}
          onClose={() => {
            closeContextMenu();
            onClose(contextTab.id);
          }}
          onCloseOthers={() => {
            closeContextMenu();
            onCloseOthers(contextTab.id);
          }}
          onCloseRight={() => {
            closeContextMenu();
            onCloseRight(contextTab.id);
          }}
          onRename={() => {
            closeContextMenu();
            setRenamingId(contextTab.id);
          }}
          onDismiss={closeContextMenu}
        />
      )}
    </div>
  );
}
