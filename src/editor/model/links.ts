const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/** True only for absolute, non-executable URLs. Used by schema parsing and import. */
export function isSafeLinkHref(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const url = new URL(trimmed);
    if (!ALLOWED_PROTOCOLS.has(url.protocol)) return false;
    if (url.protocol === 'mailto:') return url.pathname.length > 0;
    return url.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Normalises user input into a safe absolute URL. Bare hosts get https:// so the
 * link dialog stays friendly, but executable, relative, and file schemes are
 * rejected rather than silently rewritten.
 */
export function normalizeLinkHref(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  if (!isSafeLinkHref(candidate)) return null;
  return new URL(candidate).href;
}
