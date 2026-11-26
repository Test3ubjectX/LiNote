#!/usr/bin/env node
// Guards the licence metadata that ends up in packages and in the About dialog.
// The project is GPL-3.0-or-later (D-057); every manifest must agree, and the
// LICENSE file must be the verbatim GPL v3 text rather than a paraphrase.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** SHA-256 of https://www.gnu.org/licenses/gpl-3.0.txt, cross-checked against
 *  the Fedora `ansible-packaging` COPYING file. Any edit changes this digest. */
const GPL3_SHA256 = '3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986';

const read = (path) => readFileSync(join(root, path), 'utf8');

/** Returns the body of a TOML table, or an empty string when it is absent. */
function tomlSection(contents, name) {
  const header = `[${name}]`;
  const start = contents.indexOf(header);
  if (start === -1) return '';
  const body = contents.slice(start + header.length);
  const next = body.search(/^\[/m);
  return next === -1 ? body : body.slice(0, next);
}

test('LICENSE is the verbatim GNU GPL version 3 text', () => {
  const license = read('LICENSE');
  assert.match(license, /^ {20}GNU GENERAL PUBLIC LICENSE\n {23}Version 3, 29 June 2007\n/);
  assert.match(license, /Everyone is permitted to copy and distribute verbatim copies/);
  assert.equal(createHash('sha256').update(license).digest('hex'), GPL3_SHA256);
});

test('every manifest declares GPL-3.0-or-later', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.license, 'GPL-3.0-or-later');

  const tauri = JSON.parse(read('src-tauri/tauri.conf.json'));
  assert.equal(tauri.bundle.license, 'GPL-3.0-or-later');
  assert.equal(tauri.bundle.licenseFile, '../LICENSE');

  assert.equal(
    /^license\s*=\s*"([^"]+)"/m.exec(tomlSection(read('Cargo.toml'), 'workspace.package'))?.[1],
    'GPL-3.0-or-later',
  );
  for (const crate of ['src-tauri/Cargo.toml', 'crates/linote-store/Cargo.toml']) {
    assert.match(tomlSection(read(crate), 'package'), /^license\.workspace\s*=\s*true$/m, crate);
  }
});

test('the bundled licence file resolves to the repository LICENSE', () => {
  const tauri = JSON.parse(read('src-tauri/tauri.conf.json'));
  const bundled = read(`src-tauri/${tauri.bundle.licenseFile}`);
  assert.equal(bundled, read('LICENSE'));
});

test('the Debian copyright file is DEP-5 and quotes LICENSE verbatim', () => {
  const copyright = read('packaging/debian/copyright').split('\n');
  assert.equal(
    copyright[0],
    'Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/',
  );
  assert.ok(copyright.includes('License: GPL-3+'));
  assert.ok(copyright.includes('Files: *'));

  const start = copyright.indexOf('License: GPL-3+');
  assert.notEqual(start, -1);
  const licenceBlock = copyright.slice(start + 1);
  const unquoted = licenceBlock
    .map((line) => (line === ' .' ? '' : line.slice(1)))
    .join('\n')
    .replace(/\n+$/, '');
  assert.equal(unquoted, read('LICENSE').replace(/\n+$/, ''));
});

test('every Linux bundle ships the licence text', () => {
  const tauri = JSON.parse(read('src-tauri/tauri.conf.json'));
  const { deb, rpm, appimage } = tauri.bundle.linux;
  assert.equal(deb.files['/usr/share/doc/li-note/copyright'], '../packaging/debian/copyright');
  assert.equal(rpm.files['/usr/share/licenses/li-note/LICENSE'], '../LICENSE');
  assert.equal(appimage.files['usr/share/doc/li-note/copyright'], '../packaging/debian/copyright');
  assert.equal(appimage.files['usr/share/licenses/li-note/LICENSE'], '../LICENSE');
});

test('the About dialog names the same licence', () => {
  assert.match(
    read('src/ui/components/AboutDialog.tsx'),
    /GNU General Public License v3\.0 or later/,
  );
});
