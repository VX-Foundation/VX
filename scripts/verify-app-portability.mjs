import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const frameworkVersion = JSON.parse(readFileSync(join(root, 'release', 'version.json'), 'utf8')).framework;
const appDirectories = readdirSync(join(root, 'apps'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const violations = [];

for (const directory of appDirectories) {
  const manifestPath = join(root, 'apps', directory, 'package.json');
  let manifest;
  try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); }
  catch { continue; }
  if (manifest.packageManager !== undefined) violations.push(`apps/${directory}: packageManager must not pin a consumer package manager.`);
  for (const manager of ['npm', 'pnpm', 'yarn', 'bun']) {
    if (manifest.engines?.[manager] !== undefined) violations.push(`apps/${directory}: engines.${manager} must not require a consumer package manager.`);
  }
  for (const [script, command] of Object.entries(manifest.scripts ?? {})) {
    if (/(^|(?:&&|\|\||;)\s*)(?:npm|pnpm|yarn|bun)(?:\s|$)/u.test(String(command))) {
      violations.push(`apps/${directory}: script '${script}' invokes a package manager directly (${command}).`);
    }
  }
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [name, range] of Object.entries(manifest[field] ?? {})) {
      if (name.startsWith('@vx-foundation/') && range !== 'workspace:*' && range !== frameworkVersion) {
        violations.push(`apps/${directory}: ${field}.${name} must use 'workspace:*' or the synchronized framework version ${frameworkVersion}, received ${range}.`);
      }
    }
  }
}

const workspace = readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8');
assert.match(workspace, /^linkWorkspacePackages:\s*true\s*$/mu, 'Internal pnpm workspace must link portable semver app dependencies to local packages.');
assert.match(workspace, /^preferWorkspacePackages:\s*true\s*$/mu, 'Internal pnpm workspace must prefer local packages during VX development.');

if (violations.length) {
  console.error(`Official app portability failed with ${violations.length} violation(s):`);
  for (const violation of violations) console.error(`- ${violation}`);
  process.exitCode = 1;
} else {
  console.log(`Official app portability passed for ${appDirectories.length} apps at VX ${frameworkVersion}.`);
}
