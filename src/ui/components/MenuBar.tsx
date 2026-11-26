import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { MenuDropdown } from './MenuDropdown';
import type { MenuDefinition } from '../menus/menuDefinitions';
import { SettingsMenu } from '../settings/SettingsMenu';
import type { SettingsMenuSettings } from '../settings/SettingsMenu';

interface MenuBarProps {
  readonly menus: readonly MenuDefinition[];
  readonly settingsOpen: boolean;
  readonly onSettingsOpenChange: (open: boolean) => void;
  readonly settings: SettingsMenuSettings;
}

export function MenuBar({ menus, settingsOpen, onSettingsOpenChange, settings }: MenuBarProps) {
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

  function handleSettingsOpenChange(open: boolean) {
    onSettingsOpenChange(open);
    if (open) setOpenMenuId(null);
  }

  function handleMenuToggle(id: string) {
    if (openMenuId === id) {
      setOpenMenuId(null);
      return;
    }
    onSettingsOpenChange(false);
    setOpenMenuId(id);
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
            onToggle={() => handleMenuToggle(menu.id)}
            onClose={() => setOpenMenuId(null)}
          />
        ))}
      </div>
      <SettingsMenu open={settingsOpen} onOpenChange={handleSettingsOpenChange} {...settings} />
    </div>
  );
}
