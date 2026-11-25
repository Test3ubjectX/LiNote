import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { MenuDropdown } from './MenuDropdown';
import type { MenuDefinition } from '../menus/menuDefinitions';
import { ThemeSelector } from '../theme/ThemeSelector';

interface MenuBarProps {
  readonly menus: readonly MenuDefinition[];
  readonly appearanceOpen: boolean;
  readonly onAppearanceOpenChange: (open: boolean) => void;
}

export function MenuBar({ menus, appearanceOpen, onAppearanceOpenChange }: MenuBarProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenuId) return;

    function handlePointerDown(event: PointerEvent) {
      if (!barRef.current?.contains(event.target as Node)) setOpenMenuId(null);
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [openMenuId]);

  function handleBarKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;

    const triggers = Array.from(
      barRef.current?.querySelectorAll<HTMLButtonElement>('.menu-trigger') ?? [],
    );
    const currentIndex = triggers.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIndex < 0) return;

    event.preventDefault();
    const nextIndex =
      event.key === 'ArrowRight'
        ? (currentIndex + 1) % triggers.length
        : (currentIndex - 1 + triggers.length) % triggers.length;
    triggers[nextIndex]?.focus();
    if (openMenuId) setOpenMenuId(menus[nextIndex]?.id ?? null);
  }

  function handleAppearanceOpenChange(open: boolean) {
    onAppearanceOpenChange(open);
    if (open) setOpenMenuId(null);
  }

  return (
    <div className="menu-bar" ref={barRef} data-testid="menu-bar" data-tauri-drag-region="deep">
      <div
        className="menu-list"
        role="menubar"
        aria-label="Application menu"
        onKeyDown={handleBarKeyDown}
      >
        {menus.map((menu) => (
          <MenuDropdown
            key={menu.id}
            menu={menu}
            open={openMenuId === menu.id}
            onToggle={() => setOpenMenuId((current) => (current === menu.id ? null : menu.id))}
            onClose={() => setOpenMenuId(null)}
          />
        ))}
      </div>
      <ThemeSelector open={appearanceOpen} onOpenChange={handleAppearanceOpenChange} />
    </div>
  );
}
