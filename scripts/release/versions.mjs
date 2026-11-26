#!/usr/bin/env node
// One release version, three files. The Rust workspace, the Tauri bundle and
// package.json each carry a version; a release is only valid when all three agree.
// Run `npm run version:check` before building and `npm run version:set -- 0.2.0`
// to bump every file at once.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:[0-9A-Za-z-]+)(?:\.[0-9A-Za-z-]+)*))?$/;

export const VERSION_FILES = Object.freeze({
  packageJson: 'package.json',
  tauriConfig: 'src-tauri/tauri.conf.json',
  cargoWorkspace: 'Cargo.toml',
});

/** Returns a human-readable problem, or null when the version is a valid release version. */
export function validateVersion(version) {
  if (typeof version !== 'string') return 'Version must be a string.';
  if (!VERSION_PATTERN.test(version)) {
    return `“${version}” is not a semver release version (expected MAJOR.MINOR.PATCH, e.g. 0.2.0).`;
  }
  return null;
}

/**
 * Compares two release versions. Prerelease identifiers follow semver ordering:
 * 0.2.0-beta.2 < 0.2.0. Returns a negative number, zero, or a positive number.
 */
export function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] - b[key];
  }
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;
  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const one = a.prerelease[index];
    const two = b.prerelease[index];
    if (one === undefined) return -1;
    if (two === undefined) return 1;
    if (one === two) continue;
    const oneNumeric = /^\d+$/.test(one);
    const twoNumeric = /^\d+$/.test(two);
    if (oneNumeric && twoNumeric) return Number(one) - Number(two);
    if (oneNumeric) return -1;
    if (twoNumeric) return 1;
    return one < two ? -1 : 1;
  }
  return 0;
}

function parseVersion(version) {
  const match = VERSION_PATTERN.exec(version);
  if (!match) throw new Error(`Not a release version: ${version}`);
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

export function readVersions(root = process.cwd()) {
  const packageJson = JSON.parse(readFileSync(join(root, VERSION_FILES.packageJson), 'utf8'));
  const tauriConfig = JSON.parse(readFileSync(join(root, VERSION_FILES.tauriConfig), 'utf8'));
  return {
    packageJson: packageJson.version,
    tauriConfig: tauriConfig.version,
    cargoWorkspace: readCargoWorkspaceVersion(
      readFileSync(join(root, VERSION_FILES.cargoWorkspace), 'utf8'),
    ),
  };
}

function readCargoWorkspaceVersion(contents) {
  const section = /\[workspace\.package\]([\s\S]*?)(?:\n\[|$)/.exec(contents);
  const version = section && /^version\s*=\s*"([^"]+)"/m.exec(section[1]);
  return version ? version[1] : null;
}

/** Every entry that disagrees with the others, or is missing or malformed. */
export function findVersionProblems(versions) {
  const problems = [];
  for (const [file, version] of Object.entries(versions)) {
    const problem = validateVersion(version);
    if (problem) problems.push(`${file}: ${problem}`);
  }
  const valid = Object.values(versions).filter((version) => version && !validateVersion(version));
  if (new Set(valid).size > 1) {
    // The majority version is the intended one; a single stale file is the common
    // mistake. A tie falls back to package.json, which release tooling reads first.
    const counts = new Map();
    for (const version of valid) counts.set(version, (counts.get(version) ?? 0) + 1);
    const expected = [...counts.entries()].sort(
      ([versionA, countA], [versionB, countB]) =>
        countB - countA ||
        Number(versionB === versions.packageJson) - Number(versionA === versions.packageJson),
    )[0][0];
    for (const [file, version] of Object.entries(versions)) {
      if (version !== expected) {
        problems.push(`${file} is ${version}, expected ${expected}.`);
      }
    }
  }
  return problems;
}

/**
 * Rewrites the version line in each file, keeping the rest of the file byte for byte.
 * Returns the previous version.
 */
export function writeVersions(root, version) {
  const problem = validateVersion(version);
  if (problem) throw new Error(problem);
  const previous = readVersions(root);
  replaceVersion(root, VERSION_FILES.packageJson, previous.packageJson, version, true);
  replaceVersion(root, VERSION_FILES.tauriConfig, previous.tauriConfig, version, true);
  replaceCargoWorkspaceVersion(root, previous.cargoWorkspace, version);
  return previous;
}

function replaceVersion(root, file, previous, next, json) {
  const path = join(root, file);
  const contents = readFileSync(path, 'utf8');
  const pattern = json
    ? new RegExp(`("version"\\s*:\\s*")${escapeRegExp(previous)}(")`)
    : new RegExp(`(^version\\s*=\\s*")${escapeRegExp(previous)}(")`, 'm');
  if (!pattern.test(contents)) {
    throw new Error(`${file} does not contain version ${previous}.`);
  }
  writeFileSync(path, contents.replace(pattern, `$1${next}$2`));
}

function replaceCargoWorkspaceVersion(root, previous, next) {
  const path = join(root, VERSION_FILES.cargoWorkspace);
  const contents = readFileSync(path, 'utf8');
  const section = /\[workspace\.package\][\s\S]*?(?:\n\[|$)/.exec(contents);
  if (!section) throw new Error('Cargo.toml has no [workspace.package] section.');
  const updated = section[0].replace(
    new RegExp(`(^version\\s*=\\s*")${escapeRegExp(previous)}(")`, 'm'),
    `$1${next}$2`,
  );
  writeFileSync(path, contents.replace(section[0], updated));
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function main(argv) {
  const args = argv.slice(2);
  const root = resolve(process.cwd());
  if (args[0] === '--set') {
    const version = args[1];
    if (!version) {
      console.error('Usage: node scripts/release/versions.mjs --set <version>');
      return 2;
    }
    try {
      const previous = writeVersions(root, version);
      console.log(
        `Release version set to ${version} in package.json, tauri.conf.json and Cargo.toml (was ${previous.packageJson} in package.json).`,
      );
      return 0;
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      return 1;
    }
  }

  const versions = readVersions(root);
  const problems = findVersionProblems(versions);
  for (const [file, version] of Object.entries(versions)) {
    console.log(`${file.padEnd(16)} ${version ?? 'missing'}`);
  }
  if (problems.length > 0) {
    console.error('\nVersion check failed:');
    for (const problem of problems) console.error(`- ${problem}`);
    return 1;
  }
  console.log(`\nVersions agree on ${versions.packageJson}.`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv);
}
