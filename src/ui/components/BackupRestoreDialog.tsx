import { useEffect, useRef } from 'react';
import type { BackupSummary } from '../../lib/backup';

interface BackupRestoreDialogProps {
  readonly summary: BackupSummary;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/** Explicit confirmation before replacing the internal workspace. */
export function BackupRestoreDialog({ summary, onConfirm, onCancel }: BackupRestoreDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const created = new Date(summary.manifest.createdAtMs);

  useEffect(() => {
    cancelRef.current?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onCancel]);

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        className="file-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Restore LiNote backup"
        data-testid="restore-dialog"
      >
        <h2 className="file-dialog-title">Restore this backup?</h2>
        <p className="file-dialog-description">
          Restoring replaces the current LiNote internal workspace, including notes, tabs,
          formatting, file associations, appearance, and settings. The current database is kept as a
          recovery copy in LiNote&apos;s application data folder.
        </p>
        <ul className="file-dialog-details">
          <li>Created: {Number.isNaN(created.getTime()) ? 'Unknown' : created.toLocaleString()}</li>
          <li>LiNote version: {summary.manifest.appVersion}</li>
          <li>Database schema: {summary.manifest.schemaVersion}</li>
          <li>Backup format version: {summary.manifest.formatVersion}</li>
        </ul>
        <div className="file-dialog-actions">
          <button ref={cancelRef} type="button" className="button-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="button-danger" onClick={onConfirm}>
            Replace workspace
          </button>
        </div>
      </div>
    </div>
  );
}
