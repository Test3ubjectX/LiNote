#!/usr/bin/env node
// Guards the release workflow's publish job. Run 45875582434 failed there because
// `gh release create` was called from a job without a checkout, so gh looked for a
// .git directory and aborted with "not a git repository"; the run built every
// package and then published nothing. These checks keep that invocation and the
// asset list honest, because the failure only shows up after a full 20-minute build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const workflow = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8');

const publishJob = workflow.slice(workflow.indexOf('\n  publish:'));
const createStep = publishJob.slice(publishJob.indexOf('gh release create'));

test('a manual run builds the tag it names, not the branch', () => {
  assert.match(
    workflow,
    /ref: \$\{\{ inputs\.tag \|\| github\.ref \}\}/,
    'actions/checkout must check out inputs.tag so manual runs build the tagged source',
  );
});

test('the publish job names the repository instead of relying on a checkout', () => {
  assert.ok(publishJob.length > 0, 'publish job is missing');
  assert.doesNotMatch(publishJob, /actions\/checkout/, 'the publish job needs no checkout');
  assert.match(
    publishJob,
    /--repo "\$GITHUB_REPOSITORY"/,
    'gh release create must pass --repo; without a checkout gh cannot resolve it',
  );
  assert.match(
    createStep,
    /"\$\{args\[@\]\}"/,
    'gh release create must use the prepared arguments',
  );
});

test('the publish job has write permission and a token', () => {
  assert.match(publishJob, /permissions:\n\s+contents: write/);
  assert.match(publishJob, /GH_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/);
  assert.match(
    workflow.slice(0, workflow.indexOf('\n  publish:')),
    /\npermissions:\n\s+contents: read/,
    'the workflow default must stay read-only',
  );
});

test('the release uploads every documented asset', () => {
  for (const asset of [
    'release/*.deb',
    'release/*.rpm',
    'release/*.AppImage',
    'release/install.sh',
    'release/SHA256SUMS',
    'release/update.json',
  ]) {
    assert.ok(createStep.includes(asset), `${asset} is not attached to the release`);
  }
  assert.match(publishJob, /--verify-tag/, 'a release must never invent its tag');
});
