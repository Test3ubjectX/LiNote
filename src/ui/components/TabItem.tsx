import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';
import type { WorkspaceTab } from '../workspace/useWorkspace';

interface TabItemProps {
  readonly tab: WorkspaceTab;
  readonly active: boolean;
  readonly renaming: boolean;
  readonly canRename: boolean;
  readonly dragging: boolean;
  readonly dropSide: 'before' | 'after' | null;
  readonly onSelect: (id: string) => void;
  readonly onClose: (id: string) => void;
  readonly onStartRename: (id: string) => void;
  readonly onRenameCommit: (id: string, title: string) => void;
  readonly onRenameCancel: () => void;
  readonly onContextMenu: (id: string, x: number, y: number) => void;
  readonly onDragStart: (id: string) => void;
  readonly onDragOver: (event: DragEvent<HTMLDivElement>, index: number) => void;
  readonly onDrop: (event: DragEvent<HTMLDivElement>) => void;
  readonly onDragEnd: () => void;
  readonly index: number;
}

function RenameField({
  title,
  onCommit,
  onCancel,
}: {
  readonly title: string;
  readonly onCommit: (title: string) => void;
  readonly onCancel: () => void;
}) {
  const [value, setValue] = useState(title);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    const input = inputRef.current;
    input?.focus();
    input?.select();
  }, []);

  function commit() {
    if (cancelled.current) return;
    const trimmed = value.trim();
    if (!trimmed) {
      onCancel();
      return;
    }
    onCommit(trimmed);
  }

  return (
    <input
      ref={inputRef}
      className="tab-rename-input"
      aria-label="Note title"
      value={value}
      maxLength={200}
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          cancelled.current = true;
          onCancel();
        }
      }}
    />
  );
}

export function TabItem({
  tab,
  active,
  renaming,
  canRename,
  dragging,
  dropSide,
  onSelect,
  onClose,
  onStartRename,
  onRenameCommit,
  onRenameCancel,
  onContextMenu,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  index,
}: TabItemProps) {
  return (
    <div
      className="tab"
      data-active={active}
      data-testid={`tab-${tab.id}`}
      data-tab-id={tab.id}
      data-dragging={dragging}
      data-drop-side={dropSide ?? undefined}
      draggable={!renaming}
      onDragStart={(event) => {
        const target = event.target;
        if (target instanceof HTMLElement && target.closest('.tab-close')) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', tab.id);
        onDragStart(tab.id);
      }}
      onDragOver={(event) => onDragOver(event, index)}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      onAuxClick={(event) => {
        if (event.button === 1) {
          event.preventDefault();
          onClose(tab.id);
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onContextMenu(tab.id, event.clientX, event.clientY);
      }}
    >
      {renaming ? (
        <RenameField
          title={tab.title}
          onCommit={(title) => onRenameCommit(tab.id, title)}
          onCancel={onRenameCancel}
        />
      ) : (
        <button
          type="button"
          role="tab"
          id={`tab-button-${tab.id}`}
          className="tab-select"
          aria-selected={active}
          aria-controls="editor-panel"
          aria-label={
            tab.session.dirty || tab.session.externalDirty
              ? `${tab.title}, unsaved changes`
              : tab.title
          }
          tabIndex={active ? 0 : -1}
          onClick={() => onSelect(tab.id)}
          onDoubleClick={() => {
            if (canRename) onStartRename(tab.id);
          }}
        >
          {(tab.session.dirty || tab.session.externalDirty) && (
            <span className="tab-unsaved-dot" aria-hidden="true" />
          )}
          <span className="tab-title">{tab.title}</span>
        </button>
      )}
      {!renaming && (
        <IconButton
          label={`Close ${tab.title}`}
          tooltip={`Close ${tab.title}`}
          className="tab-close"
          onClick={() => onClose(tab.id)}
        >
          <X size={13} aria-hidden="true" />
        </IconButton>
      )}
    </div>
  );
}
