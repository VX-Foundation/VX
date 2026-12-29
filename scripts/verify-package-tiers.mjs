#!/usr/bin/env node
// Verifies release/package-tiers.json and the marks made from it.
//
// Every workspace package has exactly one tier: stable, internal or experimental (docs/STABILITY.md).
// The framework, stable and internal packages, depends on an experimental package only where the
// dependency is recorded as known debt, and that list may only shrink.
//
// The tier is also written where a user sees it: the `vx.stability` field of the manifest of each
// package, which is published and read by `vx doctor`, and one line at the top of its README.
// `--write` writes both; without it the script fails when one differs from the tiers file.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const write = process.argv.includes('--write');
const tiers = JSON.parse(readFileSync(join(root, 'release', 'package-tiers.json'), 'utf8'));
const errors = [];

const TIERS = ['stable', 'internal', 'experimental'];
const POLICY = 'https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md';
const NOTICE = {
  stable: 'Part of the public API of VX. Changes follow the version rule: a breaking change is marked in the changelog and handled by `vx upgrade`.',
  internal: 'Comes with `@vx-foundation/core` and is not meant to be imported by a project. It can change in any release.',
  experimental: 'Published for evaluation. Its API can change or be removed in any release.'
};
const noticeLine = (tier) => `> **Stability: ${tier}.** ${NOTICE[tier]} See the [stability policy](${POLICY}).`;
const isNotice = (line) => line.startsWith('> **Stability: ') || /^> VX \d+\.\d+ is an unstable release line\./u.test(line);

const packages = new Map();
for (const directory of readdirSync(join(root, 'packages'))) {
  const file = join(root, 'packages', directory, 'package.json');
  if (!existsSync(file)) continue;
  packages.set(JSON.parse(readFileSync(file, 'utf8')).name, { directory: join(root, 'packages', directory), file });
}
const manifestOf = (name) => JSON.parse(readFileSync(packages.get(name).file, 'utf8'));

const tierOf = new Map();
for (const tier of TIERS) {
  for (const name of tiers.tiers[tier] ?? []) {
    if (tierOf.has(name)) errors.push(`${name} is listed in more than one tier.`);
    if (!packages.has(name)) errors.push(`${name} is listed as ${tier} but is not a workspace package.`);
    tierOf.set(name, tier);
  }
}
for (const tier of Object.keys(tiers.tiers)) if (!TIERS.includes(tier)) errors.push(`Unknown tier '${tier}'. Expected ${TIERS.join(', ')}.`);
for (const name of packages.keys()) {
  if (!tierOf.has(name)) errors.push(`${name} has no tier. Add it to release/package-tiers.json.`);
}

const found = new Set();
for (const name of packages.keys()) {
  const tier = tierOf.get(name);
  if (tier !== 'stable' && tier !== 'internal') continue;
  const manifest = manifestOf(name);
  const dependencies = { ...manifest.dependencies, ...manifest.peerDependencies, ...manifest.optionalDependencies };
  for (const dependency of Object.keys(dependencies)) {
    if (tierOf.get(dependency) === 'experimental') found.add(`${name} -> ${dependency}`);
  }
}
const allowed = new Set(tiers.knownFrameworkToExperimental ?? []);
for (const edge of found) {
  if (!allowed.has(edge)) errors.push(`A ${tierOf.get(edge.split(' -> ')[0])} package depends on an experimental package: ${edge}.`);
}
for (const edge of allowed) {
  if (!found.has(edge)) errors.push(`Stale debt entry, remove it from knownFrameworkToExperimental: ${edge}.`);
}

// The marks a user sees.
for (const [name, location] of packages) {
  const tier = tierOf.get(name);
  if (!tier) continue;
  const manifest = manifestOf(name);
  if (manifest.vx?.stability !== tier) {
    if (write) {
      manifest.vx = { stability: tier, ...manifest.vx, stability: tier };
      writeFileSync(location.file, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    } else errors.push(`${name}: package.json has vx.stability '${manifest.vx?.stability}', expected '${tier}'. Run 'node scripts/verify-package-tiers.mjs --write'.`);
  }
  const readmePath = join(location.directory, 'README.md');
  if (!existsSync(readmePath)) {
    // A package that is never published has no page where the line would be read.
    if (manifest.private !== true) errors.push(`${name} is published and has no README.md to carry its stability line.`);
    continue;
  }
  const readme = readFileSync(readmePath, 'utf8');
  const expected = withNotice(readme, noticeLine(tier));
  if (expected !== readme) {
    if (write) writeFileSync(readmePath, expected, 'utf8');
    else errors.push(`${name}: README.md does not carry the stability line of a ${tier} package. Run 'node scripts/verify-package-tiers.mjs --write'.`);
  }
}

/** The README with exactly one stability line: in place of an older notice, or else right after the title. */
function withNotice(readme, notice) {
  const ending = readme.includes('\r\n') ? '\r\n' : '\n';
  const lines = readme.split(/\r?\n/u);
  const existing = lines.findIndex(isNotice);
  if (existing >= 0) {
    lines[existing] = notice;
    return lines.filter((line, index) => index === existing || !isNotice(line)).join(ending);
  }
  const title = lines.findIndex((line) => line.startsWith('# '));
  lines.splice(title + 1, 0, '', notice);
  return lines.join(ending);
}

if (errors.length > 0) {
  for (const error of errors) console.error(`[package-tiers] ${error}`);
  process.exit(1);
}
console.log(`[package-tiers] ${TIERS.map((tier) => `${(tiers.tiers[tier] ?? []).length} ${tier}`).join(', ')} packages verified${write ? ' and marked' : ''}; ${allowed.size} known dependencies on experimental packages remain.`);
