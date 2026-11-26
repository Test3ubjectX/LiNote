import { useId } from 'react';

interface SwitchProps {
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onChange: (checked: boolean) => void;
}

/**
 * An on/off preference. The native checkbox keeps keyboard, label and screen
 * reader behaviour; `role="switch"` describes the two states, and the track is
 * drawn beside it so it stays monochrome instead of using the accent colour.
 */
export function Switch({ label, hint, checked, disabled, onChange }: SwitchProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const hintId = `${id}-hint`;

  return (
    <label className="switch" data-disabled={disabled === true}>
      <input
        type="checkbox"
        role="switch"
        className="switch-input"
        checked={checked}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={hint ? hintId : undefined}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span className="switch-text">
        <span className="switch-label" id={labelId}>
          {label}
        </span>
        {hint && (
          <span className="switch-hint" id={hintId}>
            {hint}
          </span>
        )}
      </span>
      <span className="switch-track" aria-hidden="true" />
    </label>
  );
}
