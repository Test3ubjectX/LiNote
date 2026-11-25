import { useEffect, useState } from 'react';
import type { PendingCloseRecord } from '../../lib/persistence/types';

interface UndoToastProps {
  readonly pendingCloses: readonly PendingCloseRecord[];
  readonly onUndo: (pendingId: string) => void;
}

export function UndoToast({ pendingCloses, onUndo }: UndoToastProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const next = [...pendingCloses]
      .filter((record) => record.expiresAtMs > Date.now())
      .sort((left, right) => left.expiresAtMs - right.expiresAtMs)[0];
    if (!next) return;
    const timer = setTimeout(
      () => setTick((value) => value + 1),
      next.expiresAtMs - Date.now() + 30,
    );
    return () => clearTimeout(timer);
  }, [pendingCloses]);

  const latest = pendingCloses[pendingCloses.length - 1];
  if (!latest) return null;

  return (
    <div className="undo-toast" role="status" aria-live="polite">
      <span>
        Closed “{latest.title}”
        {pendingCloses.length > 1 ? ` and ${pendingCloses.length - 1} more` : ''}
      </span>
      <button type="button" className="undo-toast-button" onClick={() => onUndo(latest.id)}>
        Undo
      </button>
    </div>
  );
}
