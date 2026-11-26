import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildManifest, validateReleaseUrl } from './manifest.mjs';

const URL = 'https://github.com/example/linote/releases/tag/v0.2.0';

test('builds the documented schema', () => {
  const manifest = buildManifest({
    version: '0.2.0',
    url: URL,
    releasedAt: '2026-02-03T04:05:06Z',
    notes: '  Fixes the print dialog.  ',
  });
  assert.deepEqual(manifest, {
    schema: 1,
    version: '0.2.0',
    releasedAt: '2026-02-03T04:05:06.000Z',
    url: URL,
    notes: 'Fixes the print dialog.',
  });
});

test('refuses versions that are not release versions', () => {
  assert.throws(() => buildManifest({ version: 'v0.2.0', url: URL }), /not a semver/);
  assert.throws(() => buildManifest({ version: '0.2', url: URL }), /not a semver/);
});

test('refuses a release URL that is not HTTPS', () => {
  assert.match(validateReleaseUrl('http://example.org/x') ?? '', /HTTPS/);
  assert.match(validateReleaseUrl('ftp://example.org/x') ?? '', /HTTPS/);
  assert.match(validateReleaseUrl('https://user:pass@example.org/x') ?? '', /credentials/);
  assert.equal(validateReleaseUrl(URL), null);
});

test('refuses an invalid release timestamp', () => {
  assert.throws(
    () => buildManifest({ version: '0.2.0', url: URL, releasedAt: 'yesterday' }),
    /ISO timestamp/,
  );
});

test('caps release notes', () => {
  const manifest = buildManifest({ version: '0.2.0', url: URL, notes: 'x'.repeat(5000) });
  assert.equal(manifest.notes.length, 600);
});
