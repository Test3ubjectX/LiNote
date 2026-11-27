import { useEffect, useRef } from 'react';
import type { MouseEvent } from 'react';
import { Check, Monitor, Moon, Settings, Sun } from 'lucide-react';
import type { EditingMode } from '../../lib/persistence/types';
import { ACCENT_PRESETS, accentContrastColour } from '../theme/appearanceSettings';
import type { ThemeMode } from '../theme/appearanceSettings';
import { useTheme } from '../theme/useTheme';
import { Switch } from '../components/Switch';
import { DefaultAppSettings } from './DefaultAppSettings';
import type { DefaultAppController } from './useDefaultApp';

export interface SettingsMenuSettings {
  readonly defaultMode: EditingMode;
  readonly onDefaultModeChange: (mode: EditingMode) => void;
  readonly lineNumbers: boolean;
  readonly onLineNumbersChange: (enabled: boolean) => void;
  readonly cursorPosition: boolean;
  readonly onCursorPositionChange: (enabled: boolean) => void;
  readonly wordCount: boolean;
  readonly onWordCountChange: (enabled: boolean) => void;
  readonly defaultApp: DefaultAppController;
  readonly spellEnabled: boolean;
  readonly spellAvailable: boolean;
  readonly spellLanguage: string;
  readonly spellLanguages: readonly string[];
  readonly spellGuidance: string | null;
  readonly onToggleSpell: (enabled: boolean) => void;
  readonly onSpellLanguageChange: (language: string) => void;
  readonly updatesEnabled: boolean;
  readonly onUpdatesEnabledChange: (enabled: boolean) => void;
}

interface SettingsMenuProps extends SettingsMenuSettings {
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

const MODE_OPTIONS: ReadonlyArray<{ mode: EditingMode; label: string; hint: string }> = [
  { mode: 'plain', label: 'Plain', hint: 'No formatting; opens fast for quick notes' },
  { mode: 'rich', label: 'Rich', hint: 'Formatting from the first keystroke' },
];

/**
 * One cogwheel for the settings that affect the whole application: appearance,
 * how new notes start, row numbers, and spell checking. Document actions stay in
 * the menu bar, so this panel never hides file operations.
 */
export function SettingsMenu({
  open,
  onOpenChange,
  defaultMode,
  onDefaultModeChange,
  lineNumbers,
  onLineNumbersChange,
  cursorPosition,
  onCursorPositionChange,
  wordCount,
  onWordCountChange,
  defaultApp,
  spellEnabled,
  spellAvailable,
  spellLanguage,
  spellLanguages,
  spellGuidance,
  onToggleSpell,
  onSpellLanguageChange,
  updatesEnabled,
  onUpdatesEnabledChange,
}: SettingsMenuProps) {
  const { preferences, resolvedTheme, setMode, setAccent, setCustomAccent } = useTheme();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onOpenChangeRef = useRef(onOpenChange);

  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  // A pointer click should not leave a focus ring on a segmented option; the
  // keyboard keeps focus so arrow keys still move through the group.
  function blurOnPointer(event: MouseEvent<HTMLInputElement>) {
    if (event.detail === 0) return;
    event.currentTarget.blur();
    // Keep sequential focus inside the open panel for mouse-then-keyboard use.
    panelRef.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!open) return;

    // Focus the panel itself once, not its first radio: opening with the mouse
    // should not paint a focus ring around a control. Tab enters the controls
    // from here, and changing a setting never re-runs this effect.
    panelRef.current?.focus({ preventScroll: true });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onOpenChangeRef.current(false);
      triggerRef.current?.focus();
    }

    function handlePointerDown(event: PointerEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) onOpenChangeRef.current(false);
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open]);

  return (
    <div className="settings" ref={wrapperRef}>
      <button
        type="button"
        ref={triggerRef}
        className="settings-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? 'settings-panel' : undefined}
        aria-label="Settings"
        title="Settings"
        onClick={() => onOpenChange(!open)}
      >
        <Settings size={16} aria-hidden="true" />
      </button>

      {open && (
        <div
          id="settings-panel"
          ref={panelRef}
          className="settings-panel"
          role="dialog"
          aria-label="Settings"
          tabIndex={-1}
        >
          <p className="settings-title">Settings</p>

          <fieldset className="settings-group">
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
                      onClick={blurOnPointer}
                    />
                    <Icon size={14} aria-hidden="true" />
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="settings-group">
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
                      onClick={blurOnPointer}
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
                    onClick={blurOnPointer}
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

          <fieldset className="settings-group">
            <legend>Writing</legend>
            <div className="settings-row">
              <span className="settings-row-label" id="settings-default-mode-label">
                Default text mode
              </span>
              <div
                className="theme-options settings-mode-options"
                role="radiogroup"
                aria-labelledby="settings-default-mode-label"
              >
                {MODE_OPTIONS.map((option) => (
                  <label
                    key={option.mode}
                    className="theme-option"
                    data-checked={defaultMode === option.mode}
                    title={option.hint}
                  >
                    <input
                      type="radio"
                      name="linote-default-mode"
                      value={option.mode}
                      checked={defaultMode === option.mode}
                      onChange={() => onDefaultModeChange(option.mode)}
                      onClick={blurOnPointer}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <Switch
              label="Row numbers"
              hint="Number every line in plain mode and every paragraph in rich mode."
              checked={lineNumbers}
              onChange={onLineNumbersChange}
            />
          </fieldset>

          <DefaultAppSettings defaultApp={defaultApp} />

          <fieldset className="settings-group">
            <legend>Status bar</legend>
            <Switch
              label="Cursor position"
              hint="Show the line and column in the status bar."
              checked={cursorPosition}
              onChange={onCursorPositionChange}
            />
            <Switch
              label="Word and character count"
              hint="Show live totals for the active note."
              checked={wordCount}
              onChange={onWordCountChange}
            />
          </fieldset>

          <fieldset className="settings-group">
            <legend>Spelling</legend>
            <Switch
              label="Check spelling while typing"
              hint={
                spellAvailable
                  ? 'Offline, using the dictionary installed on this computer.'
                  : 'No dictionary was found; install Hunspell and reopen LiNote.'
              }
              checked={spellEnabled}
              disabled={!spellAvailable && !spellEnabled}
              onChange={onToggleSpell}
            />
            <label className="settings-select-row">
              <span className="settings-row-label">Language</span>
              <select
                className="settings-select"
                value={spellLanguage}
                disabled={!spellAvailable || spellLanguages.length === 0}
                onChange={(event) => onSpellLanguageChange(event.target.value)}
              >
                {spellLanguages.length === 0 && <option value="">No dictionaries</option>}
                {spellLanguages.map((language) => (
                  <option key={language} value={language}>
                    {language}
                  </option>
                ))}
              </select>
            </label>
            {!spellAvailable && spellGuidance && <p className="settings-hint">{spellGuidance}</p>}
          </fieldset>

          <fieldset className="settings-group">
            <legend>Updates</legend>
            <Switch
              label="Check for new versions automatically"
              hint="Notify only. LiNote never downloads or installs updates."
              checked={updatesEnabled}
              onChange={onUpdatesEnabledChange}
            />
          </fieldset>
        </div>
      )}
    </div>
  );
}
