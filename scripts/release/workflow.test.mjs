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
const read = (path) => readFileSync(join(root, path), 'utf8');
const workflow = read('.github/workflows/release.yml');
const ciWorkflow = read('.github/workflows/ci.yml');

const publishJob = workflow.slice(workflow.indexOf('\n  publish:'));
const createStep = publishJob.slice(publishJob.indexOf('gh release create'));

test('a manual run builds the tag it names, not the branch', () => {
  assert.match(
    workflow,
    /ref: \$\{\{ inputs\.tag \|\| github\.ref \}\}/,
    'actions/checkout must check out inputs.tag so manual runs build the tagged source',
  );
});

test('workflow actions are pinned to full commit SHAs', () => {
  for (const [name, source] of [
    ['ci.yml', ciWorkflow],
    ['release.yml', workflow],
  ]) {
    for (const match of source.matchAll(/uses:\s*(\S+)\s*(?:#\s*(\S+))?/g)) {
      const ref = match[1];
      assert.match(
        ref,
        /^[a-z-]+\/[a-z-]+@[0-9a-f]{40}$/,
        `${name}: ${ref} is not pinned to a full commit SHA`,
      );
      assert.ok(match[2], `${name}: ${ref} needs a version comment`);
    }
  }
});

test('the actions that moved to Node.js 24 are not downgraded', () => {
  // The major that first used the Node.js 24 runtime, per action. The comment pins
  // the intended major, so a downgrade that GitHub would silently force onto
  // Node.js 20 is visible in review. Only actions with a Node.js runtime are listed;
  // actions/attest never ran on Node.js 20, so its major numbering is unrelated.
  const node24Majors = new Map([
    ['checkout', 5],
    ['setup-node', 5],
    ['upload-artifact', 6],
    ['download-artifact', 7],
  ]);
  for (const [name, source] of [
    ['ci.yml', ciWorkflow],
    ['release.yml', workflow],
  ]) {
    for (const match of source.matchAll(/uses:\s*actions\/([a-z-]+)@[0-9a-f]{40}\s*#\s*v(\d+)/g)) {
      const minimum = node24Majors.get(match[1]);
      if (minimum === undefined) continue;
      assert.ok(
        Number(match[2]) >= minimum,
        `${name}: actions/${match[1]} v${match[2]} still targets Node.js 20`,
      );
    }
  }
});

test('the build job attests every file the release ships', () => {
  const buildJob = workflow.slice(workflow.indexOf('\n  build:'), workflow.indexOf('\n  publish:'));
  // GitHub signs attestations with a short-lived OIDC token, granted to this job
  // only; the workflow default stays read-only.
  assert.match(
    buildJob,
    /\n\s+permissions:\n\s+contents: read\n\s+id-token: write\n\s+attestations: write/,
    'the build job needs id-token and attestations write permissions',
  );
  const attestIndex = buildJob.indexOf('name: Attest the release artifacts');
  assert.ok(attestIndex > 0, 'the build job must attest its artifacts');
  const step = buildJob.slice(attestIndex);
  assert.match(
    step,
    /uses: actions\/attest@[0-9a-f]{40} # v4/,
    'the attestation action must be pinned to a full commit SHA',
  );
  assert.ok(
    buildJob.indexOf('name: Collect artifacts and checksums') < attestIndex,
    'attestation must run after the files are collected',
  );
  for (const subject of [
    'release/*.deb',
    'release/*.rpm',
    'release/*.AppImage',
    'release/install.sh',
  ]) {
    assert.ok(step.includes(subject), `${subject} is not attested`);
  }
  // The release page must say how to check a download; otherwise only readers of
  // RELEASE.md discover the attestation exists.
  assert.match(buildJob, /gh attestation verify <file> --repo \$GITHUB_REPOSITORY/);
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
