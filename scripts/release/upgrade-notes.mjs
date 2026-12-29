import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, root, writeJson } from './versioning.mjs';

/**
 * The breaking changes of each release, as `vx upgrade` shows them before it changes a project.
 *
 * The changelog is the only place they are written: an entry that starts with `**Breaking:**`.
 * They are copied into the `vxUpgrade` field of the manifest of `@vx-foundation/core`, because a
 * registry answers the manifest of a version without the package being downloaded. So a project
 * still on an old release can be told what the new one breaks before anything is installed.
 */
export const UPGRADE_NOTES_MANIFEST = join(root, 'packages/core/package.json');
const CHANGELOG = join(root, 'CHANGELOG.md');
const MAXIMUM_LENGTH = 320;

/** `{ "0.4.0": ["...", "..."] }` from the text of the changelog; a release without breaking changes is left out. */
export function breakingChanges(changelog) {
  const notes = {};
  let version;
  for (const line of changelog.split(/\r?\n/u)) {
    const heading = /^## \[?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?/u.exec(line);
    if (heading) { version = heading[1]; continue; }
    const entry = /^- \*\*Breaking:\*\* (.+)$/u.exec(line);
    if (!entry || !version) continue;
    (notes[version] ??= []).push(summary(entry[1]));
  }
  return notes;
}

/** The first two sentences of an entry: what changed and what it means for a project. */
function summary(text) {
  const sentences = text.split(/(?<=\.)\s+(?=[A-Z`])/u);
  let result = sentences[0];
  if (sentences[1] && `${result} ${sentences[1]}`.length <= MAXIMUM_LENGTH) result = `${result} ${sentences[1]}`;
  result = result.length > MAXIMUM_LENGTH ? `${result.slice(0, MAXIMUM_LENGTH - 1).trimEnd()}…` : result;
  return result.charAt(0).toUpperCase() + result.slice(1);
}

export function expectedUpgradeNotes() {
  return { breaking: breakingChanges(readFileSync(CHANGELOG, 'utf8')) };
}

export function writeUpgradeNotes() {
  const manifest = readJson(UPGRADE_NOTES_MANIFEST);
  manifest.vxUpgrade = expectedUpgradeNotes();
  writeJson(UPGRADE_NOTES_MANIFEST, manifest);
}
