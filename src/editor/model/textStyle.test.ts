import { describe, expect, it } from 'vitest';
import {
  fontFamilyStack,
  isAlignment,
  isFontFamilyId,
  normalizeFontSize,
  normalizeHexColour,
  readableTextColour,
} from './textStyle';

describe('text style attributes', () => {
  it('normalises colours and rejects CSS injection attempts', () => {
    expect(normalizeHexColour('#ABC')).toBe('#aabbcc');
    expect(normalizeHexColour('#A1B2C3')).toBe('#a1b2c3');
    expect(normalizeHexColour('rgb(255, 0, 10)')).toBe('#ff000a');
    expect(normalizeHexColour('red; background: url(javascript:1)')).toBeNull();
    expect(normalizeHexColour('rgb(999, 0, 0)')).toBe('#ff0000');
  });

  it('bounds and normalises font sizes', () => {
    expect(normalizeFontSize('16px')).toBe('16px');
    expect(normalizeFontSize('10px')).toBe('10px');
    expect(normalizeFontSize('72px')).toBe('72px');
    expect(normalizeFontSize('9px')).toBeNull();
    expect(normalizeFontSize('100px')).toBeNull();
    expect(normalizeFontSize('16')).toBeNull();
    expect(normalizeFontSize('16px; color: red')).toBeNull();
  });

  it('validates font families and alignment values', () => {
    expect(isFontFamilyId('sans')).toBe(true);
    expect(isFontFamilyId('comic-sans')).toBe(false);
    expect(fontFamilyStack('mono')).toContain('monospace');
    expect(isAlignment('center')).toBe(true);
    expect(isAlignment('justify')).toBe(false);
  });

  it('chooses readable highlight foregrounds', () => {
    expect(readableTextColour('#fff59d')).toBe('#101318');
    expect(readableTextColour('#1c2430')).toBe('#ffffff');
    expect(readableTextColour('invalid')).toBe('#101318');
  });
});
