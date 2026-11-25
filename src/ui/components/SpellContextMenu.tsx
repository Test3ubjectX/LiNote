import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';

interface SpellContextMenuProps {
  readonly x: number;
  readonly y: number;
  readonly word: string;
  readonly suggestions: readonly string[];
  readonly onReplace: (suggestion: string) => void;
  readonly onIgnore: () => void;
  readonly onAddToDictionary: () => void;
  readonly onClose: () => void;
}

/** Context menu for a misspelled word. It never changes text until the user acts. */
export function SpellContextMenu({
  x,
  y,
  word,
  suggestions,
  onReplace,
  onIgnore,
  onAddToDictionary,
  onClose,
}: SpellContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    function handlePointer(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    }
    function handleKey(event: KeyboardEvent | globalThis.KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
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

  const left = Math.min(x, Math.max(8, window.innerWidth - 252));
  const top = Math.min(y, Math.max(8, window.innerHeight - 260));

  return (
    <div
      ref={menuRef}
      className="tab-context-menu spell-context-menu"
      role="menu"
      aria-label={`Spelling suggestions for ${word}`}
      style={{ left, top }}
      onKeyDown={handleKeyDown}
    >
      <div className="spell-menu-header">{word}</div>
      {suggestions.length === 0 ? (
        <button type="button" role="menuitem" disabled>
          No suggestions
        </button>
      ) : (
        suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            role="menuitem"
            onClick={() => onReplace(suggestion)}
          >
            {suggestion}
          </button>
        ))
      )}
      <div className="menu-separator" role="separator" />
      <button type="button" role="menuitem" onClick={onIgnore}>
        Ignore “{word}”
      </button>
      <button type="button" role="menuitem" onClick={onAddToDictionary}>
        Add to dictionary
      </button>
    </div>
  );
}
