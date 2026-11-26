#!/usr/bin/env node
// Guards the third-party notice bundle that ships with every package. The
// coverage test reads only the lockfiles, so it runs on any machine without the
// crate sources that regeneration needs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  licenceIds,
  missingEntries,
  parseCargoLock,
  parseNpmLock,
  renderNotices,
} from './notices.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');

test('Cargo.lock parsing keeps registry crates and drops workspace members', () => {
  const lock = `version = 4

[[package]]
name = "serde"
version = "1.0.219"
source = "registry+https://github.com/rust-lang/crates.io-index"
checksum = "abc"

[[package]]
name = "linote"
version = "0.1.0"
dependencies = ["serde"]

[[package]]
name = "from-git"
version = "0.2.0"
source = "git+https://example.invalid/repo#abcdef"
`;
  assert.deepEqual(parseCargoLock(lock), [{ name: 'serde', version: '1.0.219' }]);
});

test('npm lock parsing skips development-only packages', () => {
  const packages = parseNpmLock(
    {
      packages: {
        '': { name: 'app', version: '0.1.0' },
        'node_modules/runtime': { name: 'runtime', version: '2.0.0', dev: false },
        'node_modules/tool': { name: 'tool', version: '3.0.0', dev: true },
        'node_modules/runtime/node_modules/nested': {
          name: 'nested',
          version: '1.0.0',
        },
      },
    },
    '/repo',
  );
  assert.deepEqual(
    packages.map((pkg) => `${pkg.name}@${pkg.version}`),
    ['runtime@2.0.0', 'nested@1.0.0'],
  );
  assert.equal(packages[1].directory, '/repo/node_modules/runtime/node_modules/nested');
});

test('SPDX expressions expand to the identifiers that need a text', () => {
  assert.deepEqual(licenceIds('MIT OR Apache-2.0'), ['MIT', 'Apache-2.0']);
  assert.deepEqual(licenceIds('(MIT OR Apache-2.0) AND Unicode-3.0'), [
    'MIT',
    'Apache-2.0',
    'Unicode-3.0',
  ]);
  assert.deepEqual(licenceIds('Apache-2.0 WITH LLVM-exception'), [
    'Apache-2.0 WITH LLVM-exception',
  ]);
});

test('rendered notices list every component and each text once', () => {
  const crates = [
    { name: 'serde', version: '1.0.219', license: 'MIT OR Apache-2.0' },
    { name: 'unicode-ident', version: '1.0.13', license: 'Unicode-3.0' },
  ];
  const npmPackages = [{ name: 'react', version: '19.0.0', license: 'MIT' }];
  const licenceTexts = new Map([
    ['a', { license: 'MIT', package: 'react 19.0.0', file: 'LICENSE', text: 'MIT TEXT' }],
    ['b', { license: 'MIT', package: 'serde 1.0.219', file: 'LICENSE-MIT', text: 'MIT TEXT' }],
  ]);
  const rendered = renderNotices({ crates, npmPackages, licenceTexts });

  assert.match(rendered, /^\| serde \| 1\.0\.219 \| MIT OR Apache-2\.0 \|$/m);
  assert.match(rendered, /^\| react \| 19\.0\.0 \| MIT \|$/m);
  assert.equal(rendered.match(/MIT TEXT/g)?.length, 1, 'identical texts are deduplicated');
  assert.match(rendered, /^### MIT — react 19\.0\.0 \(LICENSE\)$/m);
  assert.match(rendered, /^## Rust crates \(2\)$/m);
});

test('missingEntries reports uncovered dependencies', () => {
  const text = '| serde | 1.0.219 | MIT |\n';
  const crates = [
    { name: 'serde', version: '1.0.219' },
    { name: 'zip', version: '9.8.2' },
  ];
  assert.deepEqual(missingEntries(text, crates, []), ['zip 9.8.2']);
});

test('the committed notices cover every locked dependency', () => {
  const crates = parseCargoLock(read('Cargo.lock'));
  const lockfile = JSON.parse(read('package-lock.json'));
  const npmPackages = parseNpmLock(lockfile, root);
  const notices = read('THIRD_PARTY_NOTICES.md');

  assert.ok(crates.length > 100, 'the Rust graph is comparatively large');
  assert.deepEqual(missingEntries(notices, crates, npmPackages), []);
  assert.doesNotMatch(notices, /\| UNKNOWN \|/);
  assert.match(notices, /GPL-3\.0-or-later/);
});
