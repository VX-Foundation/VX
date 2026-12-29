import assert from 'node:assert/strict';
import { appendFile, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { VERSION_CONSTANTS, readVersionManifest, replaceRequired, root } from './versioning.mjs';

const canonical = readVersionManifest();
const channel = argument('--channel') ?? canonical.channel;
assert.ok(['canary', 'next', 'release'].includes(channel), 'Channel must be canary, next or release. Stable versions are prepared through reviewed Changesets.');
const sequence = Number(argument('--sequence') ?? process.env['GITHUB_RUN_NUMBER'] ?? 0);
assert.ok(Number.isSafeInteger(sequence) && sequence >= 0, 'Sequence must be a non-negative integer.');
const revision = String(argument('--revision') ?? process.env['GITHUB_SHA'] ?? 'local').toLowerCase().replace(/[^a-z0-9]/gu, '').slice(0, 12) || 'local';
const rootManifestPath = join(root, 'package.json');
const rootManifest = JSON.parse(await readFile(rootManifestPath, 'utf8'));
assert.equal(rootManifest.version, canonical.framework, `Root version '${rootManifest.version}' is not synchronized with release/version.json (${canonical.framework}).`);
const base = canonical.framework;
if (channel === 'release') {
  // A 0.x release is published exactly as the repository records it, so nothing is rewritten.
  // 1.0.0 and later carry the stable promise and go through the stable channel and its evidence.
  assert.match(base, /^0\.\d+\.\d+$/u, `The release channel publishes 0.x versions; ${base} must go through the stable channel.`);
  if (process.env['GITHUB_OUTPUT']) await appendFile(process.env['GITHUB_OUTPUT'], `version=${base}\ntag=vx-v${base}\n`);
  console.log(`VX public packages are published at ${base}, as recorded in release/version.json.`);
  process.exit(0);
}
const version = channel === 'next' ? `${base}-next.${sequence}` : `${base}-canary.${revision}.${sequence}`;
rootManifest.version = version;
await writeFile(rootManifestPath, `${JSON.stringify(rootManifest, null, 2)}\n`);
for (const directory of await workspacePackageDirectories()) {
  const path = join(directory, 'package.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  if (manifest.private === true) continue;
  manifest.version = version;
  await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`);
}
// A package states its own version in code too; an adapter whose stated version differs from its
// manifest is refused when a project loads it, so both move together.
for (const constant of VERSION_CONSTANTS) replaceRequired(join(root, constant.path), constant.pattern, constant.text(version));
if (process.env['GITHUB_OUTPUT']) await appendFile(process.env['GITHUB_OUTPUT'], `version=${version}\ntag=vx-v${version}\n`);
console.log(`VX public packages prepared at ${version} from canonical line ${base}.`);

async function workspacePackageDirectories() {
  const output = [];
  for (const group of ['packages', 'apps']) {
    for (const entry of await readdir(join(root, group), { withFileTypes: true })) {
      if (entry.isDirectory()) output.push(join(root, group, entry.name));
    }
  }
  return output;
}
function argument(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
