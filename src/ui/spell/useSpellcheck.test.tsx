import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SpellService } from '../../lib/spell';
import { useSpellcheck } from './useSpellcheck';

function makeService(overrides: Partial<SpellService> = {}): SpellService {
  return {
    languages: async () => ({
      available: true,
      languages: ['en_US', 'en_GB'],
      selected: 'en_US',
      guidance: null,
    }),
    setLanguage: async (language) => ({ available: true, language, guidance: null }),
    check: async (words) => words.filter((word) => word === 'wrld' || word === 'mispelt'),
    suggest: async (word) => (word === 'wrld' ? ['world', 'would'] : []),
    ...overrides,
  };
}

describe('useSpellcheck', () => {
  it('reports misspellings, suggestions, and only sends candidate words', async () => {
    const service = makeService();
    const checkSpy = vi.spyOn(service, 'check');
    const { result } = renderHook(() =>
      useSpellcheck({
        text: 'Hello wrld and mispelt words',
        enabled: true,
        language: 'en_US',
        personalWords: [],
        service,
      }),
    );

    await waitFor(() => expect(result.current.available).toBe(true));
    await waitFor(() => expect(result.current.misspelled.has('wrld')).toBe(true), {
      timeout: 2_000,
    });
    expect(result.current.misspelled.has('mispelt')).toBe(true);
    expect(result.current.misspelled.has('hello')).toBe(false);
    expect(checkSpy).toHaveBeenCalled();
    const sent = checkSpy.mock.calls.flatMap(([words]) => words);
    expect(sent.every((word) => !word.includes(' '))).toBe(true);
    await expect(result.current.suggest('wrld')).resolves.toEqual(['world', 'would']);
  });

  it('honours personal words and session ignores', async () => {
    const service = makeService();
    const { result, rerender } = renderHook(
      ({ personalWords }: { personalWords: string[] }) =>
        useSpellcheck({
          text: 'wrld wrld',
          enabled: true,
          language: 'en_US',
          personalWords,
          service,
        }),
      { initialProps: { personalWords: [] } },
    );

    await waitFor(() => expect(result.current.misspelled.has('wrld')).toBe(true));
    act(() => result.current.ignoreWord('wrld'));
    await waitFor(() => expect(result.current.misspelled.size).toBe(0));

    rerender({ personalWords: [] });
    await waitFor(() => expect(result.current.misspelled.size).toBe(0));
  });

  it('stops checking when disabled and follows language changes', async () => {
    const service = makeService();
    const setLanguage = vi.spyOn(service, 'setLanguage');
    const { result, rerender } = renderHook(
      ({ enabled, language }: { enabled: boolean; language: string }) =>
        useSpellcheck({
          text: 'wrld',
          enabled,
          language,
          personalWords: [],
          service,
        }),
      { initialProps: { enabled: true, language: 'en_US' } },
    );

    await waitFor(() => expect(result.current.misspelled.has('wrld')).toBe(true));
    rerender({ enabled: false, language: 'en_US' });
    await waitFor(() => expect(result.current.misspelled.size).toBe(0));

    rerender({ enabled: true, language: 'en_GB' });
    await waitFor(() => expect(setLanguage).toHaveBeenCalledWith('en_GB'));
    await waitFor(() => expect(result.current.language).toBe('en_GB'));
  });

  it('reports unavailable dictionaries without breaking the hook', async () => {
    const service = makeService({
      languages: async () => ({
        available: false,
        languages: [],
        selected: null,
        guidance: 'Install hunspell-en.',
      }),
    });
    const { result } = renderHook(() =>
      useSpellcheck({
        text: 'wrld',
        enabled: true,
        language: '',
        personalWords: [],
        service,
      }),
    );

    await waitFor(() => expect(result.current.guidance).toContain('hunspell'));
    expect(result.current.available).toBe(false);
    expect(result.current.misspelled.size).toBe(0);
  });
});
