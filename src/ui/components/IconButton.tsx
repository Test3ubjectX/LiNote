import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../cx';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly label: string;
  readonly children: ReactNode;
  /** Tooltip text; defaults to the accessible label. */
  readonly tooltip?: string;
  readonly size?: 'sm' | 'md';
}

/**
 * Icon-only control. The accessible name is always explicit; the native title
 * supplies a tooltip without clipping inside the scrollable toolbars.
 */
export function IconButton({
  label,
  tooltip,
  size = 'sm',
  className,
  children,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      title={tooltip ?? label}
      className={cx('icon-button', `icon-button-${size}`, className)}
    >
      {children}
    </button>
  );
}
