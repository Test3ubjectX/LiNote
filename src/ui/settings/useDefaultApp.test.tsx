import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDefaultApp } from './useDefaultApp';

const api = vi.hoisted(() => ({
  status: vi.fn(),
  makeDefault: vi.fn(),
  runtime: { tauri: true },
}));

vi.mock('../../lib/backend', () => ({
  isTauriRuntime: () => api.runtime.tauri,
  describeError: (cause: unknown, fallback = 'Unexpected error') =>
    typeof cause === 'string' ? cause : cause instanceof Error ? cause.message : fallback,
  backend: {
    defaultAppStatus: api.status,
    makeDefaultApp: api.makeDefault,
  },
}));

const PARTIAL = {
  plainText: true,
  markdown: false,
  available: true,
  unavailableReason: null,
} as const;

describe('useDefaultApp', () => {
  beforeEach(() => {
    api.runtime.tauri = true;
    api.status.mockReset().mockResolvedValue(PARTIAL);
    api.makeDefault.mockReset();
  });

  it('reads the current associations on mount', async () => {
    const { result } = renderHook(() => useDefaultApp());

    await waitFor(() => expect(result.current.status).toEqual(PARTIAL));
    expect(api.status).toHaveBeenCalledTimes(1);
    expect(result.current.available).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it('updates the rows from the verified result of a change', async () => {
    api.makeDefault.mockResolvedValue({
      status: { plainText: true, markdown: true, available: true, unavailableReason: null },
      problem: null,
    });
    const { result } = renderHook(() => useDefaultApp());
    await waitFor(() => expect(result.current.status).toEqual(PARTIAL));

    act(() => result.current.makeDefault());

    await waitFor(() => expect(result.current.status?.markdown).toBe(true));
    expect(result.current.problem).toBeNull();
    expect(result.current.busy).toBe(false);
    expect(api.makeDefault).toHaveBeenCalledTimes(1);
  });

  it('keeps a partial result visible and says what is left', async () => {
    const problem = 'The desktop did not record the change.';
    api.makeDefault.mockResolvedValue({ status: PARTIAL, problem });
    const { result } = renderHook(() => useDefaultApp());
    await waitFor(() => expect(result.current.status).toEqual(PARTIAL));

    act(() => result.current.makeDefault());

    await waitFor(() => expect(result.current.problem).toBe(problem));
    expect(result.current.status).toEqual(PARTIAL);
  });

  it('turns a rejected command into a readable message and re-reads the state', async () => {
    api.makeDefault.mockRejectedValue('The desktop refused the change.');
    const { result } = renderHook(() => useDefaultApp());
    await waitFor(() => expect(result.current.status).toEqual(PARTIAL));

    act(() => result.current.makeDefault());

    await waitFor(() => expect(result.current.error).toBe('The desktop refused the change.'));
    expect(result.current.busy).toBe(false);
    // One read on mount, one after the failure.
    expect(api.status).toHaveBeenCalledTimes(2);
  });

  it('reports busy while the desktop answers', async () => {
    let resolve: ((value: unknown) => void) | null = null;
    api.makeDefault.mockImplementation(
      () =>
        new Promise((settle) => {
          resolve = settle;
        }),
    );
    const { result } = renderHook(() => useDefaultApp());
    await waitFor(() => expect(result.current.status).toEqual(PARTIAL));

    act(() => result.current.makeDefault());
    await waitFor(() => expect(result.current.busy).toBe(true));

    await act(async () => {
      resolve?.({ status: PARTIAL, problem: null });
    });
    await waitFor(() => expect(result.current.busy).toBe(false));
  });

  it('stays inert in the browser preview, where no desktop exists', async () => {
    api.runtime.tauri = false;
    const { result } = renderHook(() => useDefaultApp());

    expect(result.current.available).toBe(false);
    expect(result.current.status?.available).toBe(false);
    expect(result.current.status?.unavailableReason).toMatch(/desktop application/);

    act(() => result.current.makeDefault());
    expect(api.makeDefault).not.toHaveBeenCalled();
    expect(api.status).not.toHaveBeenCalled();
  });
});
