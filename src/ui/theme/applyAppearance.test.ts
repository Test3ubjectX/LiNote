import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE, applyAppearanceToDocument } from './appearanceSettings';

afterEach(() => {
  const root = document.documentElement;
  root.removeAttribute('data-theme');
  root.style.removeProperty('--accent');
  root.style.removeProperty('--accent-contrast');
});

describe('applyAppearanceToDocument', () => {
  it('writes the resolved theme and accent tokens before the first render', () => {
    applyAppearanceToDocument({ ...DEFAULT_APPEARANCE, mode: 'dark', accent: 'violet' }, 'dark');

    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#b79cff');
    expect(document.documentElement.style.getPropertyValue('--accent-contrast')).toBe('#101318');
  });

  it('resolves a custom accent against the requested theme', () => {
    applyAppearanceToDocument(
      { ...DEFAULT_APPEARANCE, mode: 'light', accent: 'custom', customAccent: '#123456' },
      'light',
    );

    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#123456');
    expect(document.documentElement.style.getPropertyValue('--accent-contrast')).toBe('#ffffff');
  });
});
