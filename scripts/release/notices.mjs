#!/usr/bin/env node
// Generates THIRD_PARTY_NOTICES.md from the resolved dependency graph so every
// package can ship the attribution that MIT, Apache-2.0 and the other dependency
// licences require next to the binary.
//
// Inputs: Cargo.lock (every registry crate the binary links), package-lock.json
// (every package Vite bundles) and the licence files those packages ship. The
// crate sources must already be present, which they are after `cargo fetch` or a
// build. When a package ships no licence file, its declared expression is still
// listed and the canonical text is referenced by SPDX URL.
//
// Usage:
//   node scripts/release/notices.mjs            # write THIRD_PARTY_NOTICES.md
//   node scripts/release/notices.mjs --check    # verify it covers the lockfiles
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_OUT = join(root, 'THIRD_PARTY_NOTICES.md');

/** Licence files larger than this are not licence texts (for example a vendored
 *  binary or a full source tree); they are skipped rather than embedded. */
const MAX_LICENCE_BYTES = 64 * 1024;
const LICENCE_FILE = /^(licen[cs]e|copying|copyright|notice)([-._].*)?$/i;

/** Parses the `[[package]]` blocks of Cargo.lock. Workspace members have no
 *  `source`, and git dependencies are not published under a crate licence, so
 *  both are excluded; only registry crates end up in the shipped binary. */
export function parseCargoLock(text) {
  const packages = [];
  for (const block of text.split(/^\[\[package\]\]$/m).slice(1)) {
    const field = (name) => new RegExp(`^${name}\\s*=\\s*"([^"]*)"`, 'm').exec(block)?.[1];
    const name = field('name');
    const version = field('version');
    const source = field('source') ?? '';
    if (!name || !version || !source.startsWith('registry+')) continue;
    packages.push({ name, version });
  }
  return packages;
}

/** Returns the non-dev packages Vite can bundle, with their on-disk directory.
 *  A lockfile entry may be absent after a partial install; the package is then
 *  still listed, without a licence text. */
export function parseNpmLock(lockfile, installRoot) {
  const packages = [];
  for (const [key, meta] of Object.entries(lockfile.packages ?? {})) {
    if (!key.startsWith('node_modules/') || meta.dev === true) continue;
    const name = meta.name ?? key.slice('node_modules/'.length).replace(/.*node_modules\//, '');
    if (!name || !meta.version) continue;
    packages.push({
      name,
      version: meta.version,
      license: typeof meta.license === 'string' ? meta.license : (meta.license?.type ?? ''),
      directory: join(installRoot, key),
    });
  }
  return packages;
}

/** Finds the directory the crate was unpacked into. Cargo keeps one directory
 *  per registry index, so several are checked before giving up. */
export function findCrateDirectory(cargoHome, name, version) {
  const srcRoot = join(cargoHome, 'registry', 'src');
  if (!existsSync(srcRoot)) return undefined;
  const wanted = `${name}-${version}`;
  for (const index of readdirSync(srcRoot)) {
    const candidate = join(srcRoot, index, wanted);
    if (existsSync(candidate) && statSync(candidate).isDirectory()) return candidate;
  }
  return undefined;
}

/** Reads the licence expression from a crate's packaged manifest. The registry
 *  copy has no comments in the `[package]` table, so a line scan is exact for
 *  this one key; full TOML parsing would add a dependency for a single field. */
export function readCrateLicense(directory) {
  if (!directory) return '';
  const manifest = join(directory, 'Cargo.toml');
  if (!existsSync(manifest)) return '';
  const text = readFileSync(manifest, 'utf8');
  return /^license\s*=\s*"([^"]+)"/m.exec(text)?.[1] ?? '';
}

/** Collects licence texts a package ships. Identical texts are deduplicated by
 *  digest so the same MIT paragraph is not repeated for hundreds of crates. */
export function readLicenceFiles(directory) {
  if (!directory || !existsSync(directory)) return [];
  const texts = [];
  for (const entry of readdirSync(directory).sort()) {
    if (!LICENCE_FILE.test(entry)) continue;
    const path = join(directory, entry);
    if (!statSync(path).isFile()) continue;
    if (statSync(path).size > MAX_LICENCE_BYTES) continue;
    const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n').trim();
    if (!text) continue;
    texts.push({ file: entry, text });
  }
  return texts;
}

/** Splits an SPDX expression into the identifiers that need a text. `WITH`
 *  clauses keep their exception with the identifier they qualify. */
export function licenceIds(expression) {
  return [
    ...new Set(
      expression
        .replace(/[()]/g, ' ')
        .split(/\s+(?:AND|OR)\s+/)
        .map((part) => part.trim())
        .filter((part) => part && part !== 'UNKNOWN'),
    ),
  ];
}

const digest = (text) => createHash('sha256').update(text).digest('hex');

/** Builds the document. `texts` is a map from licence file digest to the first
 *  package that shipped it, so each distinct text appears exactly once. */
export function renderNotices({ crates, npmPackages, licenceTexts = new Map() }) {
  const all = [...crates, ...npmPackages];
  const counts = new Map();
  for (const pkg of all) {
    for (const id of licenceIds(pkg.license || 'UNKNOWN')) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const summary = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id, count]) => `| ${id} | ${count} |`);

  const table = (packages) =>
    packages
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
      .map((pkg) => `| ${pkg.name} | ${pkg.version} | ${pkg.license || 'UNKNOWN'} |`);

  // Deduplicate by content even when a caller passes a map keyed some other way.
  const seenText = new Set();
  const uniqueTexts = [...licenceTexts.values()]
    .filter((entry) => {
      const key = digest(entry.text);
      if (seenText.has(key)) return false;
      seenText.add(key);
      return true;
    })
    .sort((a, b) => {
      const left = `${a.license}|${a.package}|${a.file}`;
      const right = `${b.license}|${b.package}|${b.file}`;
      return left.localeCompare(right);
    });

  const lines = [
    '# Third-party notices',
    '',
    'LiNote is licensed under GPL-3.0-or-later. It also contains third-party software,',
    'listed here with the licence each component declares. The texts that follow are',
    'copied verbatim from the packages LiNote links or bundles; components whose source',
    'does not include a licence file are listed with their SPDX identifier and the',
    'canonical text at https://spdx.org/licenses/.',
    '',
    'This file is generated by `node scripts/release/notices.mjs` from `Cargo.lock` and',
    '`package-lock.json`. Regenerate it after changing dependencies; do not edit by hand.',
    '',
    '## Licence summary',
    '',
    '| Licence | Components |',
    '| --- | --- |',
    ...summary,
    '',
    `## Rust crates (${crates.length})`,
    '',
    '| Crate | Version | Licence |',
    '| --- | --- | --- |',
    ...table(crates),
    '',
    `## npm packages (${npmPackages.length})`,
    '',
    '| Package | Version | Licence |',
    '| --- | --- | --- |',
    ...table(npmPackages),
    '',
    '## Licence texts',
    '',
  ];

  if (uniqueTexts.length === 0) {
    lines.push('No dependency shipped a licence file; refer to the SPDX identifiers above.', '');
  }
  for (const entry of uniqueTexts) {
    lines.push(
      `### ${entry.license} — ${entry.package} (${entry.file})`,
      '',
      '```text',
      entry.text,
      '```',
      '',
    );
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

/** Every dependency the generated file must mention, as `name version` keys. */
export function expectedEntries(crates, npmPackages) {
  return [...crates, ...npmPackages].map((pkg) => `${pkg.name} ${pkg.version}`);
}

/** Reports dependencies missing from an existing notice file. Used by --check and
 *  by the release test, which runs without the crate sources on disk. */
export function missingEntries(text, crates, npmPackages) {
  const rows = new Set(
    [...text.matchAll(/^\| ([^|]+?) \| ([^|]+?) \|/gm)].map(
      (match) => `${match[1].trim()} ${match[2].trim()}`,
    ),
  );
  return expectedEntries(crates, npmPackages).filter((entry) => !rows.has(entry));
}

function loadInputs() {
  const cargoHome = process.env.CARGO_HOME || join(homedir(), '.cargo');
  const crates = parseCargoLock(readFileSync(join(root, 'Cargo.lock'), 'utf8')).map((crate) => {
    const directory = findCrateDirectory(cargoHome, crate.name, crate.version);
    return { ...crate, directory, license: readCrateLicense(directory) };
  });

  const lockfile = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  const npmPackages = parseNpmLock(lockfile, root).map((pkg) => ({
    ...pkg,
    license: pkg.license || readNpmLicense(pkg.directory),
  }));

  const licenceTexts = new Map();
  for (const pkg of [...crates, ...npmPackages]) {
    for (const { file, text } of readLicenceFiles(pkg.directory)) {
      const key = digest(text);
      if (!licenceTexts.has(key)) {
        licenceTexts.set(key, {
          license: pkg.license || 'UNKNOWN',
          package: `${pkg.name} ${pkg.version}`,
          file,
          text,
        });
      }
    }
  }
  return { crates, npmPackages, licenceTexts };
}

function readNpmLicense(directory) {
  const manifest = join(directory, 'package.json');
  if (!existsSync(manifest)) return '';
  try {
    const meta = JSON.parse(readFileSync(manifest, 'utf8'));
    return typeof meta.license === 'string' ? meta.license : (meta.license?.type ?? '');
  } catch {
    return '';
  }
}

function main(argv) {
  const check = argv.includes('--check');
  const outIndex = argv.indexOf('--out');
  const out = outIndex === -1 ? DEFAULT_OUT : resolve(argv[outIndex + 1]);
  const { crates, npmPackages, licenceTexts } = loadInputs();

  if (check) {
    if (!existsSync(out)) {
      console.error(`Missing ${out}; run node scripts/release/notices.mjs`);
      return 1;
    }
    const missing = missingEntries(readFileSync(out, 'utf8'), crates, npmPackages);
    if (missing.length > 0) {
      console.error(`${missing.length} dependencies are absent from ${out}:`);
      for (const entry of missing.slice(0, 20)) console.error(`  ${entry}`);
      return 1;
    }
    console.log(`Notices cover all ${crates.length + npmPackages.length} dependencies.`);
    return 0;
  }

  const unlicensed = [...crates, ...npmPackages].filter((pkg) => !pkg.license);
  if (unlicensed.length > 0) {
    console.error('Dependencies with no declared licence:');
    for (const pkg of unlicensed) console.error(`  ${pkg.name} ${pkg.version}`);
    return 1;
  }

  writeFileSync(out, renderNotices({ crates, npmPackages, licenceTexts }));
  const bytes = statSync(out).size;
  console.log(
    `Wrote ${out}: ${crates.length} crates, ${npmPackages.length} npm packages, ` +
      `${licenceTexts.size} distinct licence texts, ${(bytes / 1024).toFixed(0)} KiB.`,
  );
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
