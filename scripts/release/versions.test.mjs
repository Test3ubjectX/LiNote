import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import {
  compareVersions,
  findVersionProblems,
  readVersions,
  validateVersion,
  writeVersions,
} from './versions.mjs';

const roots = [];

function fixture({ pkg = '0.1.0', tauri = '0.1.0', cargo = '0.1.0' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'linote-versions-'));
  roots.push(root);
  mkdirSync(join(root, 'src-tauri'));
  writeFileSync(
    join(root, 'package.json'),
    `${JSON.stringify({ name: 'linote', private: true, version: pkg }, null, 2)}\n`,
  );
  writeFileSync(
    join(root, 'src-tauri', 'tauri.conf.json'),
    `{\n  "productName": "LiNote",\n  "version": "${tauri}",\n  "bundle": { "targets": ["deb"] }\n}\n`,
  );
  writeFileSync(
    join(root, 'Cargo.toml'),
    `[workspace]\nmembers = ["src-tauri"]\n\n[workspace.package]\nversion = "${cargo}"\nedition = "2021"\n\n[profile.release]\nopt-level = "s"\n`,
  );
  return root;
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test('accepts release versions and rejects everything else', () => {
  for (const version of ['0.1.0', '1.0.0', '10.20.30', '0.2.0-beta.1', '1.0.0-rc.1']) {
    assert.equal(validateVersion(version), null, version);
  }
  for (const version of ['0.0.0 ', 'v1.0.0', '1.0', '01.0.0', '1.0.0+meta', '', null]) {
    assert.notEqual(validateVersion(version), null, String(version));
  }
});

test('orders prereleases before the release that follows them', () => {
  assert.ok(compareVersions('0.2.0', '0.1.9') > 0);
  assert.ok(compareVersions('0.2.0-beta.2', '0.2.0-beta.1') > 0);
  assert.ok(compareVersions('0.2.0', '0.2.0-rc.1') > 0);
  assert.ok(compareVersions('0.2.0-alpha', '0.2.0-beta') < 0);
  assert.ok(compareVersions('0.2.0-beta.10', '0.2.0-beta.9') > 0);
  assert.equal(compareVersions('0.2.0', '0.2.0'), 0);
});

test('reads all three version files', () => {
  const root = fixture({ pkg: '0.3.0', tauri: '0.3.0', cargo: '0.3.0' });
  assert.deepEqual(readVersions(root), {
    packageJson: '0.3.0',
    tauriConfig: '0.3.0',
    cargoWorkspace: '0.3.0',
  });
  assert.deepEqual(findVersionProblems(readVersions(root)), []);
});

test('reports every file that disagrees', () => {
  const root = fixture({ pkg: '0.0.0', tauri: '0.1.0', cargo: '0.1.0' });
  const problems = findVersionProblems(readVersions(root));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /packageJson is 0\.0\.0, expected 0\.1\.0/);
});

test('reports a malformed version in any file', () => {
  const root = fixture({ pkg: '0.1.0', tauri: 'latest', cargo: '0.1.0' });
  const problems = findVersionProblems(readVersions(root));
  assert.ok(problems.some((problem) => problem.includes('tauriConfig')));
});

test('rewrites only the version lines and keeps everything else', () => {
  const root = fixture();
  const before = readFileSync(join(root, 'Cargo.toml'), 'utf8');
  writeVersions(root, '0.2.0');

  assert.deepEqual(readVersions(root), {
    packageJson: '0.2.0',
    tauriConfig: '0.2.0',
    cargoWorkspace: '0.2.0',
  });
  const after = readFileSync(join(root, 'Cargo.toml'), 'utf8');
  assert.equal(after, before.replace('version = "0.1.0"', 'version = "0.2.0"'));
  assert.match(
    readFileSync(join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'),
    /"targets": \["deb"\]/,
  );
});

test('refuses to write an invalid version', () => {
  const root = fixture();
  assert.throws(() => writeVersions(root, '1.0'), /not a semver release version/);
  assert.equal(readVersions(root).packageJson, '0.1.0');
});
