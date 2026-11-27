#!/usr/bin/env node
// Guards the file-association contract: the package advertises exactly the
// formats LiNote can open, through the MIME types the desktop entry carries, and
// the binary actually accepts paths from a launcher.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');

const config = JSON.parse(read('src-tauri/tauri.conf.json'));
const associations = config.bundle?.fileAssociations ?? [];
const lib = read('src-tauri/src/lib.rs');

test('the package advertises only the formats LiNote can open', () => {
  const byExtension = new Map(
    associations.flatMap((entry) => entry.ext.map((extension) => [extension, entry])),
  );
  assert.deepEqual([...byExtension.keys()].sort(), ['md', 'txt']);

  assert.equal(byExtension.get('txt')?.mimeType, 'text/plain');
  assert.equal(byExtension.get('md')?.mimeType, 'text/markdown');
  for (const entry of associations) {
    assert.equal(entry.role, 'Editor', `${entry.name} is not an editor association`);
    assert.ok(entry.name, 'every association needs a name for the desktop entry');
  }
});

test('LiNote does not claim to be the default handler', () => {
  for (const entry of associations) {
    assert.notEqual(
      entry.rank,
      'Default',
      "the package must not take over the user's default editor",
    );
  }
});

test('both Linux packages depend on the tool the default-app control calls', () => {
  for (const packageName of ['deb', 'rpm']) {
    const depends = config.bundle?.linux?.[packageName]?.depends ?? [];
    assert.ok(
      depends.includes('xdg-utils'),
      `${packageName} must depend on xdg-utils for the Settings control`,
    );
  }
});

test('the default-app control uses fixed arguments and no shell', () => {
  const source = read('src-tauri/src/default_app.rs');
  assert.match(source, /Command::new\("xdg-mime"\)/, 'the control calls xdg-mime directly');
  assert.doesNotMatch(source, /Command::new\("(?:sh|bash|zsh)"\)/, 'no command may run a shell');
});

test('the running binary accepts paths from a launcher', () => {
  assert.match(lib, /std::env::args_os\(\)\.skip\(1\)/, 'first launch must read the command line');
  assert.match(
    lib,
    /open_paths::collect\(args\.iter\(\)\.skip\(1\)/,
    'a second launch must forward its paths to the running instance',
  );
  assert.match(lib, /take_pending_opens/, 'the frontend needs a command to drain the queue');
});

test('both Linux packages pass the chosen file to the binary', () => {
  const debTemplate = config.bundle?.linux?.deb?.desktopTemplate;
  const rpmTemplate = config.bundle?.linux?.rpm?.desktopTemplate;
  assert.ok(debTemplate, 'the DEB needs a desktop template with a field code');
  assert.equal(rpmTemplate, debTemplate, 'the two packages must ship the same entry');

  const template = read(`src-tauri/${debTemplate}`);
  assert.match(template, /^Exec=\{\{exec\}\} %f$/m, 'Exec must receive the file path');
  assert.match(template, /MimeType=\{\{mime_type\}\}/, 'MimeType must come from the bundle');
  assert.match(template, /^StartupWMClass=\{\{exec\}\}$/m, 'the taskbar needs the app id');
});

test('the release workflow checks the AppImage entry', () => {
  const workflow = read('.github/workflows/release.yml');
  assert.match(workflow, /name: Verify the Linux desktop entry/);
  assert.match(workflow, /Exec=linote %f/, 'the AppImage entry must carry %f');
  assert.match(workflow, /MimeType=text\/plain;text\/markdown/);
});
