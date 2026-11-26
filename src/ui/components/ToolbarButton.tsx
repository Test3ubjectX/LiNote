import type { ReactNode } from 'react';
import { IconButton } from './IconButton';

interface ToolbarButtonProps {
  readonly label: string;
  readonly icon: ReactNode;
  readonly pressed?: boolean | 'mixed';
  readonly disabled?: boolean;
  readonly tooltip?: string;
  readonly onClick?: () => void;
}

/** A compact stateful control in the formatting toolbar. */
export function ToolbarButton({
  label,
  icon,
  pressed,
  disabled,
  tooltip,
  onClick,
}: ToolbarButtonProps) {
  return (
    <IconButton
      label={label}
      tooltip={tooltip ?? label}
      className="toolbar-button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
    </IconButton>
  );
}
