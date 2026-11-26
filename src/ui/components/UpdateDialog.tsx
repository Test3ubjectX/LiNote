import { useEffect, useId, useRef } from 'react';

import type { UpdateStatus } from '../../lib/backend';

interface UpdateDialogProps {
  readonly status: UpdateStatus | null;
  readonly checking: boolean;
  readonly error: string | null;
  readonly onCheckNow: () => void;
  readonly onOpenRelease: () => void;
  readonly onClose: () => void;
}

/**
 * The only place an update result is shown. It offers a link to the release notes
 * and a manual check; it never offers an install action, because LiNote does not
 * download or run updates. The automatic-check switch lives in Settings.
 */
export function UpdateDialog({
  status,
  checking,
  error,
  onCheckNow,
  onOpenRelease,
  onClose,
}: UpdateDialogProps) {
  const firstRef = useRef<HTMLButtonElement>(null);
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

  const available = status?.state === 'available' && status.latestVersion !== null;

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="file-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="update-dialog"
      >
        <h2 id={titleId} className="file-dialog-title">
          Update check
        </h2>
        <div aria-live="polite">
          {checking && !status && !error && (
            <p className="file-dialog-description">Checking for a newer release…</p>
          )}
          {error && (
            <p className="link-dialog-error" role="alert">
              {error}
            </p>
          )}
          {status && !checking && <UpdateResult status={status} />}
        </div>
        <p className="link-dialog-hint">
          Checking only reads a small release file. LiNote never downloads, installs or runs
          updates; the link opens the release page in your browser.
        </p>
        <div className="file-dialog-actions">
          <button
            type="button"
            className="button-secondary"
            onClick={onCheckNow}
            disabled={checking}
          >
            Check now
          </button>
          {available && (
            <button type="button" className="button-primary" onClick={onOpenRelease}>
              View release page
            </button>
          )}
          <button ref={firstRef} type="button" className="button-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function UpdateResult({ status }: { readonly status: UpdateStatus }) {
  switch (status.state) {
    case 'available':
      return (
        <>
          <p className="file-dialog-description">
            LiNote {status.latestVersion} is available. You are using {status.currentVersion}.
          </p>
          {status.releasedAt && <p className="link-dialog-hint">Released {status.releasedAt}</p>}
          {status.notes && <p className="file-dialog-description">{status.notes}</p>}
        </>
      );
    case 'current':
      return (
        <p className="file-dialog-description">
          LiNote {status.currentVersion} is the latest known release.
        </p>
      );
    case 'unconfigured':
      return (
        <p className="file-dialog-description">
          This build has no release address configured, so it cannot check for new versions.
        </p>
      );
    case 'disabled':
      return (
        <p className="file-dialog-description">
          Automatic update checks are turned off. Use “Check now” to look once.
        </p>
      );
    case 'throttled':
      return (
        <p className="file-dialog-description">
          LiNote already checked today. Use “Check now” to look again.
        </p>
      );
    case 'unavailable':
      return (
        <>
          <p className="link-dialog-error" role="alert">
            {status.message ?? 'The update service could not be reached.'}
          </p>
          <p className="file-dialog-description">
            Nothing was changed. LiNote works normally offline.
          </p>
        </>
      );
  }
}
