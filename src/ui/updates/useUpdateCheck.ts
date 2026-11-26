import { useCallback, useEffect, useRef, useState } from 'react';

import { backend, describeError, isTauriRuntime } from '../../lib/backend';
import type { UpdateStatus } from '../../lib/backend';
import { loadUpdatesEnabled, persistUpdatesEnabled } from './updatePreferences';

/** Deferred so a check never competes with restoring the workspace. */
const AUTO_CHECK_DELAY_MS = 3000;

export interface UpdateCheckController {
  /** Whether the update dialog is showing. */
  readonly open: boolean;
  readonly checking: boolean;
  readonly status: UpdateStatus | null;
  readonly error: string | null;
  readonly enabled: boolean;
  /** False in the browser preview, where the backend cannot be reached. */
  readonly available: boolean;
  openDialog(): void;
  checkNow(): void;
  close(): void;
  setEnabled(enabled: boolean): void;
  openRelease(): void;
}

/**
 * Notify-only update checking. An automatic check runs once per launch after the
 * workspace settles, opens the dialog only for a release the user has not seen, and
 * stays silent on network failures. Nothing is downloaded or installed.
 */
export function useUpdateCheck(): UpdateCheckController {
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabledState] = useState(true);
  const autoChecked = useRef(false);

  useEffect(() => {
    let active = true;
    void loadUpdatesEnabled().then((value) => {
      if (active) setEnabledState(value);
    });
    return () => {
      active = false;
    };
  }, []);

  const run = useCallback(async (manual: boolean) => {
    if (!isTauriRuntime()) {
      if (manual) {
        setError('Update checks are available in the desktop application.');
      }
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const result = await backend.checkForUpdate(manual);
      setStatus(result);
      // An automatic check announces a release once; a manual check always shows
      // its result in the dialog the user already opened.
      if (!manual && result.state === 'available' && result.newlyNotified) {
        setOpen(true);
      }
    } catch (cause) {
      if (manual) {
        setError(describeError(cause, 'The update check could not complete.'));
      }
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!isTauriRuntime() || autoChecked.current) return;
    autoChecked.current = true;
    const timer = window.setTimeout(() => {
      void run(false);
    }, AUTO_CHECK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [run]);

  const openDialog = useCallback(() => {
    setOpen(true);
    setStatus(null);
    setError(null);
    void run(true);
  }, [run]);

  const checkNow = useCallback(() => {
    setStatus(null);
    void run(true);
  }, [run]);

  const close = useCallback(() => setOpen(false), []);

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    void persistUpdatesEnabled(next);
  }, []);

  const openRelease = useCallback(() => {
    const url = status?.releaseUrl;
    if (!url) return;
    void backend.openReleaseUrl(url).catch((cause) => {
      setError(describeError(cause, 'The release page could not be opened.'));
    });
  }, [status]);

  return {
    open,
    checking,
    status,
    error,
    enabled,
    available: isTauriRuntime(),
    openDialog,
    checkNow,
    close,
    setEnabled,
    openRelease,
  };
}
