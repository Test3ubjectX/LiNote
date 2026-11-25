import { useEffect, useRef } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

interface TabContextMenuProps {
  readonly x: number;
  readonly y: number;
  readonly canCloseOthers: boolean;
  readonly canCloseRight: boolean;
  readonly canRename: boolean;
  readonly onClose: () => void;
  readonly onCloseOthers: () => void;
  readonly onCloseRight: () => void;
  readonly onRename: () => void;
  readonly onDismiss: () => void;
}

export function TabContextMenu({
  x,
  y,
  canCloseOthers,
  canCloseRight,
  canRename,
  onClose,
  onCloseOthers,
  onCloseRight,
  onRename,
  onDismiss,
}: TabContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();

    function handlePointer(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) onDismiss();
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onDismiss();
    }
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onDismiss]);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
    );
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = current;
    if (event.key === 'ArrowDown') next = (current + 1) % items.length;
    if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = items.length - 1;
    event.preventDefault();
    items[next]?.focus();
  }

  const left = Math.min(x, Math.max(8, window.innerWidth - 232));
  const top = Math.min(y, Math.max(8, window.innerHeight - 176));

  return (
    <div
      ref={menuRef}
      className="tab-context-menu"
      role="menu"
      aria-label="Tab actions"
      style={{ left, top }}
      onKeyDown={handleKeyDown}
    >
      <button type="button" role="menuitem" onClick={onClose}>
        Close
      </button>
      <button type="button" role="menuitem" onClick={onCloseOthers} disabled={!canCloseOthers}>
        Close other tabs
      </button>
      <button type="button" role="menuitem" onClick={onCloseRight} disabled={!canCloseRight}>
        Close tabs to the right
      </button>
      <div className="menu-separator" role="separator" />
      <button type="button" role="menuitem" onClick={onRename} disabled={!canRename}>
        Rename…
      </button>
    </div>
  );
}
