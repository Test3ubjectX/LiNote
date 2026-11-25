import type { ReactNode } from 'react';

interface ColourPickerProps {
  readonly label: string;
  readonly value: string;
  readonly icon: ReactNode;
  readonly disabled?: boolean;
  readonly mixed?: boolean;
  readonly onChange: (value: string) => void;
}

/**
 * Compact colour control for the toolbar. The native colour input supplies the
 * picker and accessible name; the label gives the control a larger hit area.
 */
export function ColourPicker({ label, value, icon, disabled, mixed, onChange }: ColourPickerProps) {
  return (
    <label
      className="colour-picker"
      title={mixed ? `${label}: mixed values` : label}
      data-disabled={disabled}
      data-mixed={mixed}
    >
      {icon}
      <input
        type="color"
        className="colour-input"
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
