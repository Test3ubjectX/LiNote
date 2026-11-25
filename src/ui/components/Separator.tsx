import { cx } from '../cx';

interface SeparatorProps {
  readonly orientation?: 'vertical' | 'horizontal';
  readonly className?: string;
}

export function Separator({ orientation = 'vertical', className }: SeparatorProps) {
  if (orientation === 'horizontal') {
    return <hr className={cx('separator separator-horizontal', className)} />;
  }
  return <span className={cx('separator separator-vertical', className)} aria-hidden="true" />;
}
