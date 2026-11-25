import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import type { MenuDefinition } from '../menus/menuDefinitions';

interface MenuDropdownProps {
  readonly menu: MenuDefinition;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly onClose: () => void;
}

export function MenuDropdown({ menu, open, onToggle, onClose }: MenuDropdownProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerElement = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const firstEnabled = panel?.querySelector<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)',
    );
    // A menu whose commands are all disabled has nothing to receive focus, so the
    // trigger keeps it. Focusing the panel instead would draw a focus ring around
    // the whole popover and announce an element the user cannot act on.
    firstEnabled?.focus();
  }, [open]);

  function closeAndFocusTrigger() {
    onClose();
    triggerElement.current?.focus();
  }

  function handlePanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAndFocusTrigger();
      return;
    }
    if (event.key === 'Tab') {
      onClose();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;

    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ??
        [],
    );
    if (items.length === 0) return;

    const currentIndex = items.findIndex((item) => item === document.activeElement);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % items.length;
    if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = items.length - 1;
    event.preventDefault();
    items[nextIndex]?.focus();
  }

  const triggerId = `menu-trigger-${menu.id}`;
  const panelId = `menu-panel-${menu.id}`;

  return (
    <div className="menu-root">
      <button
        type="button"
        id={triggerId}
        ref={triggerElement}
        className="menu-trigger"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (open && event.key === 'Escape') {
            event.preventDefault();
            onClose();
            return;
          }
          if (open && event.key === 'Tab') {
            onClose();
            return;
          }
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (!open) onToggle();
          }
        }}
      >
        {menu.label}
      </button>

      {open && (
        <div
          id={panelId}
          ref={panelRef}
          className="menu-panel"
          role="menu"
          aria-labelledby={triggerId}
          tabIndex={-1}
          onKeyDown={handlePanelKeyDown}
        >
          {menu.entries.map((entry) =>
            entry.kind === 'separator' ? (
              <div key={entry.id} className="menu-separator" role="separator" />
            ) : (
              <button
                key={entry.id}
                type="button"
                className="menu-item"
                role="menuitem"
                disabled={entry.disabled}
                onClick={() => {
                  entry.onSelect?.();
                  onClose();
                }}
              >
                <span>{entry.label}</span>
                {entry.shortcut && <span className="menu-shortcut">{entry.shortcut}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
