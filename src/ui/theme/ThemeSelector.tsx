import { useEffect, useRef } from 'react';
import { Check, ChevronDown, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { ACCENT_PRESETS, accentContrastColour } from './appearanceSettings';
import type { ThemeMode } from './appearanceSettings';
import { useTheme } from './useTheme';

interface ThemeSelectorProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  icon: typeof Sun;
}> = [
  { mode: 'light', label: 'Light', icon: Sun },
  { mode: 'dark', label: 'Dark', icon: Moon },
  { mode: 'system', label: 'System', icon: Monitor },
];

export function ThemeSelector({ open, onOpenChange }: ThemeSelectorProps) {
  const { preferences, resolvedTheme, setMode, setAccent, setCustomAccent } = useTheme();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    panelRef.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onOpenChange(false);
      triggerRef.current?.focus();
    }

    function handlePointerDown(event: PointerEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) onOpenChange(false);
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open, onOpenChange]);

  return (
    <div className="appearance" ref={wrapperRef}>
      <button
        type="button"
        ref={triggerRef}
        className="appearance-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? 'appearance-panel' : undefined}
        onClick={() => onOpenChange(!open)}
        title="Appearance settings"
      >
        <Palette size={15} aria-hidden="true" />
        <span className="appearance-trigger-label">Appearance</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>

      {open && (
        <div
          id="appearance-panel"
          ref={panelRef}
          className="appearance-panel"
          role="dialog"
          aria-label="Appearance settings"
        >
          <p className="appearance-title">Appearance</p>

          <fieldset className="appearance-group">
            <legend>Theme</legend>
            <div className="theme-options">
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const checked = preferences.mode === option.mode;
                return (
                  <label
                    key={option.mode}
                    className="theme-option"
                    data-checked={checked}
                    title={`${option.label} theme`}
                  >
                    <input
                      type="radio"
                      name="linote-theme"
                      value={option.mode}
                      checked={checked}
                      onChange={() => setMode(option.mode)}
                    />
                    <Icon size={14} aria-hidden="true" />
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="appearance-group">
            <legend>Accent colour</legend>
            <div className="accent-options">
              {ACCENT_PRESETS.map((preset) => {
                const checked = preferences.accent === preset.id;
                return (
                  <label
                    key={preset.id}
                    className="accent-option"
                    data-checked={checked}
                    title={`${preset.label} accent`}
                  >
                    <input
                      type="radio"
                      name="linote-accent"
                      value={preset.id}
                      checked={checked}
                      aria-label={`${preset.label} accent`}
                      onChange={() => setAccent(preset.id)}
                    />
                    <span
                      className="accent-swatch"
                      style={{
                        background: resolvedTheme === 'dark' ? preset.dark : preset.light,
                        color: accentContrastColour(
                          resolvedTheme === 'dark' ? preset.dark : preset.light,
                        ),
                      }}
                    >
                      {checked && <Check size={12} aria-hidden="true" />}
                    </span>
                  </label>
                );
              })}
              <div className="accent-custom">
                <label
                  className="accent-option"
                  data-checked={preferences.accent === 'custom'}
                  title="Custom accent"
                >
                  <input
                    type="radio"
                    name="linote-accent"
                    value="custom"
                    checked={preferences.accent === 'custom'}
                    aria-label="Custom accent"
                    onChange={() => setAccent('custom')}
                  />
                  <span
                    className="accent-swatch"
                    style={{
                      background: preferences.customAccent,
                      color: accentContrastColour(preferences.customAccent),
                    }}
                  >
                    {preferences.accent === 'custom' && <Check size={12} aria-hidden="true" />}
                  </span>
                </label>
                <input
                  type="color"
                  className="accent-colour-input"
                  aria-label="Custom accent colour"
                  value={preferences.customAccent}
                  onChange={(event) => setCustomAccent(event.target.value)}
                />
              </div>
            </div>
          </fieldset>
        </div>
      )}
    </div>
  );
}
