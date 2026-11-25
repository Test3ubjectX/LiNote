import { describe, expect, it } from 'vitest';
import { isSafeLinkHref, normalizeLinkHref } from './links';

describe('link safety', () => {
  it('accepts http, https, and mailto links', () => {
    expect(isSafeLinkHref('https://example.com')).toBe(true);
    expect(isSafeLinkHref('http://example.com/path?q=1')).toBe(true);
    expect(isSafeLinkHref('mailto:user@example.com')).toBe(true);
  });

  it('rejects executable, file, and relative schemes', () => {
    expect(isSafeLinkHref('javascript:alert(1)')).toBe(false);
    expect(isSafeLinkHref('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeLinkHref('file:///etc/passwd')).toBe(false);
    expect(isSafeLinkHref('/relative/path')).toBe(false);
    expect(isSafeLinkHref('example.com')).toBe(false);
    expect(isSafeLinkHref('')).toBe(false);
    expect(isSafeLinkHref(null)).toBe(false);
  });

  it('normalises bare hosts to https and rejects dangerous input', () => {
    expect(normalizeLinkHref('example.com')).toBe('https://example.com/');
    expect(normalizeLinkHref(' https://example.com/path ')).toBe('https://example.com/path');
    expect(normalizeLinkHref('mailto:user@example.com')).toBe('mailto:user@example.com');
    expect(normalizeLinkHref('javascript:alert(1)')).toBeNull();
    expect(normalizeLinkHref('file:///etc/passwd')).toBeNull();
    expect(normalizeLinkHref('   ')).toBeNull();
  });
});
