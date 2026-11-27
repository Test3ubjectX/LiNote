#!/usr/bin/env node
// Guards the storefront README: its install links must name the current version,
// its screenshots must exist, and no placeholder owner may survive. The README is
// the only page most visitors read, so a stale version there is a broken install.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');

const readme = read('README.md');
const version = JSON.parse(read('package.json')).version;
const releaseUrls = [...readme.matchAll(/releases\/download\/v([0-9][^\s/)]*)\//g)];

test('README install links use the release version', () => {
  assert.ok(releaseUrls.length >= 4, 'expected the package, AppImage and installer links');
  for (const match of releaseUrls) {
    assert.equal(
      match[1],
      version,
      `README links release v${match[1]}, package.json is ${version}`,
    );
  }
  assert.doesNotMatch(readme, /OWNER|REPOSITORY/);
});

test('README links to the real repository and sections', () => {
  assert.match(readme, /^# LiNote$/m);
  assert.match(readme, /^## Install$/m);
  assert.match(readme, /^## Licence$/m);
  assert.match(readme, /github\.com\/Test3ubjectX\/LiNote\//);
});

test('README screenshots exist', () => {
  const images = [...readme.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((match) => match[1]);
  assert.ok(images.length >= 2, 'expected at least two screenshots');
  for (const image of images) {
    assert.ok(existsSync(join(root, image)), `${image} is missing`);
  }
});

test('README tells a reader how to verify build provenance', () => {
  assert.match(
    readme,
    /gh attestation verify [^\n]+ --repo Test3ubjectX\/LiNote/,
    'the README must show the attestation check next to the install commands',
  );
});

test('README install commands are single-line copy-paste blocks', () => {
  const blocks = [...readme.matchAll(/```bash\n([\s\S]*?)```/g)].map((match) => match[1].trim());
  assert.ok(blocks.length >= 4, 'expected Fedora, Debian, AppImage and installer commands');
  for (const block of blocks) {
    assert.equal(block.split('\n').length, 1, `multi-line install block:\n${block}`);
  }
});
