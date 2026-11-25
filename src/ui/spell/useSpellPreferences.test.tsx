import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  createMemoryStorage,
  createPreviewRepository,
} from '../../lib/persistence/previewRepository';
import { useSpellPreferences } from './useSpellPreferences';

describe('spell preferences', () => {
  it('loads defaults and persists enable, language, and personal words', async () => {
    const storage = createMemoryStorage();
    const repository = createPreviewRepository(storage);
    const first = renderHook(() => useSpellPreferences(repository));

    await waitFor(() => expect(first.result.current.loaded).toBe(true));
    expect(first.result.current.enabled).toBe(true);

    act(() => {
      first.result.current.setEnabled(false);
      first.result.current.setLanguage('en_GB');
      first.result.current.addWord('LiNote');
      first.result.current.addWord('linote');
    });
    await waitFor(() => expect(first.result.current.personalWords).toHaveLength(1));

    const second = renderHook(() => useSpellPreferences(repository));
    await waitFor(() => expect(second.result.current.loaded).toBe(true));
    expect(second.result.current.enabled).toBe(false);
    expect(second.result.current.language).toBe('en_GB');
    expect(second.result.current.personalWords).toEqual(['LiNote']);
  });
});
