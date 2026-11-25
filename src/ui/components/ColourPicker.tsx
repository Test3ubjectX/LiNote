import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import type { ColourSwatch } from './colourPalette';

interface ColourPickerProps {
  readonly label: string;
  readonly value: string;
  readonly icon: ReactNode;
  readonly options: readonly ColourSwatch[];
  readonly disabled?: boolean;
  /** The selection carries several different colours. */
  readonly mixed?: boolean;
  /** The selection currently carries this mark. */
  readonly hasMark: boolean;
  readonly onChange: (value: string) => void;
  readonly onClear: () => void;
}

const PANEL_WIDTH = 236;
const VIEWPORT_MARGIN = 8;

function sameColour(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * Toolbar colour control: the trigger shows the current colour, and the panel
 * offers a palette plus an explicit "no colour" swatch. A native colour input can
 * only choose a colour, so clearing needs to be one of the choices rather than a
 * separate button whose meaning is not obvious from the glyph.
 *
 * The panel is portalled and fixed because the toolbar scrolls horizontally and
 * would clip an absolutely positioned child at its edges.
 */
export function ColourPicker({
  label,
  value,
  icon,
  options,
  disabled,
  mixed,
  hasMark,
  onChange,
  onClear,
}: ColourPickerProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    setPosition({
      left: Math.min(
        Math.max(VIEWPORT_MARGIN, rect.left),
        Math.max(VIEWPORT_MARGIN, window.innerWidth - PANEL_WIDTH - VIEWPORT_MARGIN),
      ),
      top: rect.bottom + 6,
    });
  }, [open]);

  // Disabled in plain-text mode: a panel left floating over a non-editing view
  // would look like it can still apply formatting. Adjusting state during render
  // is React's documented alternative to an effect that only mirrors a prop.
  if (disabled && open) setOpen(false);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
      triggerRef.current?.focus();
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      close();
    }

    function handleViewportChange() {
      close();
    }

    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, close]);

  function choose(colour: string) {
    onChange(colour);
    // The toolbar returns focus to the editor after applying a command, so the
    // panel must not pull it back to the trigger.
    close();
  }

  function clear() {
    onClear();
    close();
  }

  const panel = (
    <div
      ref={panelRef}
      className="colour-popover"
      role="dialog"
      aria-label={`${label} options`}
      style={{ left: position.left, top: position.top, width: PANEL_WIDTH }}
    >
      <p className="colour-popover-title">{label}</p>
      <div className="colour-options">
        <button
          type="button"
          className="colour-option colour-option-none"
          aria-label={`No ${label.toLowerCase()}`}
          aria-pressed={!hasMark}
          title="No colour"
          onClick={clear}
        >
          <span className="colour-option-swatch colour-swatch-none" aria-hidden="true" />
        </button>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className="colour-option"
            aria-label={`${label}: ${option.label}`}
            aria-pressed={hasMark && sameColour(value, option.value)}
            title={option.label}
            onClick={() => choose(option.value)}
          >
            <span
              className="colour-option-swatch"
              style={{ background: option.value }}
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
      <label className="colour-custom">
        <span>Custom colour</span>
        <input
          type="color"
          className="colour-input"
          aria-label={`Custom ${label.toLowerCase()}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    </div>
  );

  return (
    <span className="colour-control">
      <button
        type="button"
        ref={triggerRef}
        className="colour-trigger"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-mixed={mixed}
        title={mixed ? `${label}: mixed values` : label}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        {icon}
        <span className="colour-trigger-swatch" style={{ background: value }} aria-hidden="true" />
      </button>
      {open && createPortal(panel, document.body)}
    </span>
  );
}
