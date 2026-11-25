import { useEffect, useState } from 'react';
import { backend, describeError, isTauriRuntime, type AppInfo } from '../../lib/backend';

export function BackendPanel() {
  const runtime = isTauriRuntime();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(runtime);

  useEffect(() => {
    if (!runtime) return;
    let cancelled = false;
    backend
      .getAppInfo()
      .then((value) => {
        if (!cancelled) setInfo(value);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(describeError(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [runtime]);

  return (
    <section className="card" aria-labelledby="backend-heading" data-testid="backend-panel">
      <header className="card-header">
        <h2 id="backend-heading">Backend bridge</h2>
        <span className={runtime ? 'badge badge-ok' : 'badge'}>
          {runtime ? 'Tauri' : 'Browser'}
        </span>
      </header>
      {!runtime && (
        <p className="muted">
          Running in a browser preview, so the Rust backend and application database are not
          available. Start the desktop app with <code>npm run tauri:dev</code> to exercise this
          panel.
        </p>
      )}
      {loading && <p className="muted">Contacting the Rust backend…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {info && (
        <dl className="facts">
          <div>
            <dt>Application</dt>
            <dd>
              {info.name} {info.version}
            </dd>
          </div>
          <div>
            <dt>Backend</dt>
            <dd>{info.backend}</dd>
          </div>
          <div>
            <dt>Database schema</dt>
            <dd>v{info.schemaVersion}</dd>
          </div>
          <div>
            <dt>Database location</dt>
            <dd className="mono">{info.databasePath}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
