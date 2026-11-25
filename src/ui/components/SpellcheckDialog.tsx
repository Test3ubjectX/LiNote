import { useEffect, useId, useRef } from 'react';

interface SpellcheckDialogProps {
  readonly enabled: boolean;
  readonly language: string;
  readonly languages: readonly string[];
  readonly available: boolean;
  readonly guidance: string | null;
  readonly onToggle: (enabled: boolean) => void;
  readonly onLanguageChange: (language: string) => void;
  readonly onClose: () => void;
}

export function SpellcheckDialog({
  enabled,
  language,
  languages,
  available,
  guidance,
  onToggle,
  onLanguageChange,
  onClose,
}: SpellcheckDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  useEffect(() => {
    firstRef.current?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="file-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="spell-dialog"
      >
        <h2 id={titleId} className="file-dialog-title">
          Spell checking
        </h2>
        <p className="file-dialog-description">
          Spell checking is local and offline. Only individual words are passed to the installed
          Hunspell dictionary in LiNote&apos;s Rust backend; document text is never sent anywhere.
        </p>
        <label className="spell-setting">
          <input
            ref={firstRef}
            type="checkbox"
            checked={enabled}
            disabled={!available && !enabled}
            onChange={(event) => onToggle(event.target.checked)}
          />
          Enable spell checking
        </label>
        <label className="spell-setting">
          Language
          <select
            className="link-dialog-input"
            value={language}
            disabled={!available || languages.length === 0}
            onChange={(event) => onLanguageChange(event.target.value)}
          >
            {languages.length === 0 && <option value="">No dictionaries installed</option>}
            {languages.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        {!available && guidance && <p className="link-dialog-hint">{guidance}</p>}
        <p className="link-dialog-hint">
          Fedora: <code>sudo dnf install hunspell-en</code>. Debian/Ubuntu:{' '}
          <code>sudo apt install hunspell-en-us</code>. Dictionaries are not bundled with LiNote.
        </p>
        <div className="file-dialog-actions">
          <button type="button" className="button-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
