import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  createMemoryStorage,
  createPreviewRepository,
} from '../../lib/persistence/previewRepository';
import { useWritingPreferences } from './useWritingPreferences';

describe('writing preferences', () => {
  it('defaults to plain text without row numbers and with status detail shown', async () => {
    const repository = createPreviewRepository(createMemoryStorage());
    const { result } = renderHook(() => useWritingPreferences(repository));

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.defaultMode).toBe('plain');
    expect(result.current.lineNumbers).toBe(false);
    expect(result.current.cursorPosition).toBe(true);
    expect(result.current.wordCount).toBe(true);
  });

  it('persists writing and status-bar choices across sessions', async () => {
    const repository = createPreviewRepository(createMemoryStorage());
    const first = renderHook(() => useWritingPreferences(repository));
    await waitFor(() => expect(first.result.current.loaded).toBe(true));

    act(() => {
      first.result.current.setDefaultMode('rich');
      first.result.current.setLineNumbers(true);
      first.result.current.setCursorPosition(false);
      first.result.current.setWordCount(false);
    });

    const second = renderHook(() => useWritingPreferences(repository));
    await waitFor(() => expect(second.result.current.loaded).toBe(true));
    expect(second.result.current.defaultMode).toBe('rich');
    expect(second.result.current.lineNumbers).toBe(true);
    expect(second.result.current.cursorPosition).toBe(false);
    expect(second.result.current.wordCount).toBe(false);
  });

  it('ignores unknown stored values instead of failing to load', async () => {
    const repository = createPreviewRepository(createMemoryStorage());
    await repository.saveSetting('writing.defaultMode', 'markdown');
    await repository.saveSetting('writing.lineNumbers', 'yes');
    await repository.saveSetting('writing.cursorPosition', 'no');
    await repository.saveSetting('writing.wordCount', 'off');

    const { result } = renderHook(() => useWritingPreferences(repository));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.defaultMode).toBe('plain');
    expect(result.current.lineNumbers).toBe(false);
    expect(result.current.cursorPosition).toBe(true);
    expect(result.current.wordCount).toBe(true);
  });
});
