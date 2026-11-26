#!/usr/bin/env node
// Builds the notify-only update manifest published with a release. The release
// workflow calls this; local builds leave the application's manifest URL empty.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { validateVersion } from './versions.mjs';

const MAX_NOTES_CHARS = 600;

/** Returns a problem description, or null when the input can be published. */
export function validateReleaseUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return 'The release URL is not a valid absolute URL.';
  }
  if (parsed.protocol !== 'https:') return 'The release URL must use HTTPS.';
  if (parsed.username || parsed.password) return 'The release URL must not contain credentials.';
  if (parsed.toString().length > 2048) return 'The release URL is too long.';
  return null;
}

/** Produces the manifest object; throws with a user-facing reason when refused. */
export function buildManifest({ version, url, releasedAt, notes }) {
  const versionProblem = validateVersion(version);
  if (versionProblem) throw new Error(versionProblem);
  const urlProblem = validateReleaseUrl(url);
  if (urlProblem) throw new Error(urlProblem);
  const timestamp = releasedAt ?? new Date().toISOString();
  if (Number.isNaN(Date.parse(timestamp))) {
    throw new Error(`“${timestamp}” is not an ISO timestamp.`);
  }
  return {
    schema: 1,
    version,
    releasedAt: new Date(timestamp).toISOString(),
    url,
    notes: (notes ?? '').trim().slice(0, MAX_NOTES_CHARS),
  };
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) continue;
    const [name, inline] = arg.slice(2).split('=', 2);
    options[name] = inline ?? argv[index + 1];
    if (inline === undefined) index += 1;
  }
  return options;
}

function main(argv) {
  const options = parseArgs(argv.slice(2));
  if (!options.version || !options.url) {
    console.error(
      'Usage: node scripts/release/manifest.mjs --version 0.1.0 --url https://…/releases/tag/v0.1.0 [--notes-file FILE] [--notes TEXT] [--released-at ISO] [--out FILE]',
    );
    return 2;
  }
  const notes = options['notes-file'] ? readFileSync(options['notes-file'], 'utf8') : options.notes;
  let manifest;
  try {
    manifest = buildManifest({
      version: options.version,
      url: options.url,
      releasedAt: options['released-at'],
      notes,
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  const serialized = `${JSON.stringify(manifest, null, 2)}\n`;
  if (options.out) {
    writeFileSync(options.out, serialized);
    console.log(`Wrote ${options.out} for version ${manifest.version}.`);
  } else {
    process.stdout.write(serialized);
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv);
}
