import type { DefaultAppController } from './useDefaultApp';

/**
 * The user's choice of default text handler. The package never claims either MIME
 * type on install (D-061), so this section is the only place LiNote asks; it
 * reports each type separately because one can be set while the other is not.
 */
export function DefaultAppSettings({ defaultApp }: { readonly defaultApp: DefaultAppController }) {
  const { status, busy, problem, error, makeDefault } = defaultApp;
  const bothSet = status?.plainText === true && status.markdown;

  return (
    <fieldset className="settings-group">
      <legend>Default app</legend>
      {status === null && <p className="settings-hint">Reading file associations…</p>}
      {status !== null && !status.available && (
        <p className="settings-hint">{status.unavailableReason}</p>
      )}
      {status?.available && (
        <>
          <div className="settings-association">
            <span className="settings-row-label">Plain text</span>
            <span className="settings-association-state" data-set={status.plainText}>
              {status.plainText ? 'LiNote' : 'Another app'}
            </span>
          </div>
          <div className="settings-association">
            <span className="settings-row-label">Markdown</span>
            <span className="settings-association-state" data-set={status.markdown}>
              {status.markdown ? 'LiNote' : 'Another app'}
            </span>
          </div>
          {!bothSet && (
            <button
              type="button"
              className="button-secondary settings-action"
              disabled={busy}
              onClick={makeDefault}
            >
              {busy ? 'Setting the default…' : 'Make LiNote the default'}
            </button>
          )}
          <p className="settings-hint">
            {bothSet
              ? 'LiNote opens text and Markdown documents.'
              : 'Plain text covers .txt files, extensionless notes, logs and configuration files.'}
          </p>
        </>
      )}
      {problem && <p className="settings-hint settings-problem">{problem}</p>}
      {error && (
        <p className="settings-hint settings-problem" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
