import { useCallback, useEffect, useState } from 'react';

import { backend, describeError, isTauriRuntime } from '../../lib/backend';
import type { DefaultAppStatus } from '../../lib/backend';

export interface DefaultAppController {
  /** The associations as the desktop reports them; null until the first read. */
  readonly status: DefaultAppStatus | null;
  readonly busy: boolean;
  /** What still opens elsewhere after an attempt that did not finish the job. */
  readonly problem: string | null;
  readonly error: string | null;
  /** False in the browser preview, where no desktop association exists. */
  readonly available: boolean;
  makeDefault(): void;
  refresh(): void;
}

const BROWSER_PREVIEW: DefaultAppStatus = {
  plainText: false,
  markdown: false,
  available: false,
  unavailableReason: 'The default application can only be changed from the desktop application.',
};

const READ_FAILURE = 'The current default application could not be read.';

/**
 * Reads and changes the desktop's handler for text documents. The package never
 * claims the default (D-061); the user chooses it here, and every attempt is
 * verified by re-reading both associations instead of trusting the command.
 */
export function useDefaultApp(): DefaultAppController {
  const available = isTauriRuntime();
  const [status, setStatus] = useState<DefaultAppStatus | null>(available ? null : BROWSER_PREVIEW);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    backend
      .defaultAppStatus()
      .then(setStatus)
      .catch((cause) => setError(describeError(cause, READ_FAILURE)));
  }, []);

  useEffect(() => {
    if (!available) return;
    let active = true;
    backend
      .defaultAppStatus()
      .then((next) => {
        if (active) setStatus(next);
      })
      .catch((cause) => {
        if (active) setError(describeError(cause, READ_FAILURE));
      });
    return () => {
      active = false;
    };
  }, [available]);

  const refresh = useCallback(() => {
    setProblem(null);
    reload();
  }, [reload]);

  const makeDefault = useCallback(() => {
    if (!available) return;
    setBusy(true);
    setProblem(null);
    setError(null);
    backend
      .makeDefaultApp()
      .then((outcome) => {
        setStatus(outcome.status);
        setProblem(outcome.problem);
      })
      .catch((cause) => {
        setError(describeError(cause, 'The default application could not be changed.'));
        // The attempt may still have changed one association, so re-read rather
        // than leaving a stale answer on screen.
        reload();
      })
      .finally(() => setBusy(false));
  }, [available, reload]);

  return { status, busy, problem, error, available, makeDefault, refresh };
}
