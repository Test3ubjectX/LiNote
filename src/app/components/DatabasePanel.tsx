import { useState } from 'react';
import {
  describeError,
  isTauriRuntime,
  runValidationCheck,
  type ValidationStep,
} from '../../lib/backend';

export function DatabasePanel() {
  const runtime = isTauriRuntime();
  const [steps, setSteps] = useState<ValidationStep[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  async function runCheck() {
    setRunning(true);
    setError(null);
    setSteps([]);
    try {
      setSteps(await runValidationCheck());
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="card" aria-labelledby="database-heading" data-testid="database-panel">
      <header className="card-header">
        <h2 id="database-heading">SQLite round trip</h2>
        <span className="badge">rusqlite · WAL</span>
      </header>
      <p className="muted">
        Runs create → read → update → delete against the real application database in your user data
        directory. Persistence across restarts is covered by <code>cargo test</code>.
      </p>
      <button type="button" onClick={() => void runCheck()} disabled={!runtime || running}>
        {running ? 'Running…' : 'Run CRUD check'}
      </button>
      {!runtime && <p className="muted">Available in the desktop application only.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {steps.length > 0 && (
        <ol className="steps" data-testid="database-steps">
          {steps.map((step) => (
            <li key={`${step.action}-${step.detail}`}>
              <strong>{step.action}</strong> — {step.detail}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
