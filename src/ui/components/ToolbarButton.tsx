import type { ReactNode } from 'react';
import { IconButton } from './IconButton';

interface ToolbarButtonProps {
  readonly label: string;
  readonly icon: ReactNode;
  readonly pressed?: boolean;
  readonly disabled?: boolean;
  readonly onClick?: () => void;
}

/** A compact toggle in the formatting toolbar. */
export function ToolbarButton({ label, icon, pressed, disabled, onClick }: ToolbarButtonProps) {
  return (
    <IconButton
      label={label}
      tooltip={label}
      className="toolbar-button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
    </IconButton>
  );
}
