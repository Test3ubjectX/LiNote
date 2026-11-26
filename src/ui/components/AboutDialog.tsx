import { useEffect, useId, useRef, useState } from 'react';

import { backend, describeError, isTauriRuntime } from '../../lib/backend';
import type { AppInfo } from '../../lib/backend';

interface AboutDialogProps {
  readonly onClose: () => void;
  /** Injected by tests; the application uses the real backend. */
  readonly loadInfo?: () => Promise<AppInfo>;
  readonly desktopAvailable?: boolean;
}

const loadAppInfo = () => backend.getAppInfo();

/** Shows the installed build and where its local data lives. Read-only diagnostics. */
export function AboutDialog({
  onClose,
  loadInfo,
  desktopAvailable = isTauriRuntime(),
}: AboutDialogProps) {
  const loader = loadInfo ?? loadAppInfo;
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    closeRef.current?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  useEffect(() => {
    if (!desktopAvailable) return;
    let active = true;
    loader()
      .then((loaded) => {
        if (active) setInfo(loaded);
      })
      .catch((cause) => {
        if (active) setError(describeError(cause, 'The application details could not be read.'));
      });
    return () => {
      active = false;
    };
  }, [desktopAvailable, loader]);

  const shownError =
    error ??
    (desktopAvailable ? null : 'Application details are available in the desktop application.');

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
        data-testid="about-dialog"
      >
        <h2 id={titleId} className="file-dialog-title">
          About LiNote
        </h2>
        <p className="file-dialog-description">
          A lightweight, local-first notepad. Notes, settings and backups stay on this computer;
          there is no account, cloud service or telemetry.
        </p>
        <p className="file-dialog-description">
          Free software under the GNU General Public License v3.0 or later.
        </p>
        {shownError && (
          <p className="link-dialog-error" role="alert">
            {shownError}
          </p>
        )}
        {info && (
          <dl className="about-meta">
            <dt>Version</dt>
            <dd>{info.version}</dd>
            <dt>Data folder</dt>
            <dd className="about-path">{dataFolder(info.databasePath)}</dd>
            <dt>Database</dt>
            <dd>SQLite, schema {info.schemaVersion}</dd>
          </dl>
        )}
        <div className="file-dialog-actions">
          <button ref={closeRef} type="button" className="button-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/** The database file lives directly in the application data folder. */
function dataFolder(databasePath: string): string {
  const separator = databasePath.lastIndexOf('/');
  return separator > 0 ? databasePath.slice(0, separator) : databasePath;
}
