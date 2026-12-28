#!/usr/bin/env node
// Verifies release/package-tiers.json: every workspace package has exactly one tier, and a core
// package depends on an experimental one only where the dependency is recorded as known debt.
// The debt list may only shrink: an entry that no longer exists must be removed.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tiers = JSON.parse(readFileSync(join(root, 'release', 'package-tiers.json'), 'utf8'));
const errors = [];

const manifests = new Map();
for (const directory of readdirSync(join(root, 'packages'))) {
  const file = join(root, 'packages', directory, 'package.json');
  if (!existsSync(file)) continue;
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  manifests.set(manifest.name, manifest);
}

const tierOf = new Map();
for (const tier of ['core', 'experimental']) {
  for (const name of tiers.tiers[tier] ?? []) {
    if (tierOf.has(name)) errors.push(`${name} is listed in more than one tier.`);
    if (!manifests.has(name)) errors.push(`${name} is listed as ${tier} but is not a workspace package.`);
    tierOf.set(name, tier);
  }
}
for (const name of manifests.keys()) {
  if (!tierOf.has(name)) errors.push(`${name} has no tier. Add it to release/package-tiers.json.`);
}

const found = new Set();
for (const [name, manifest] of manifests) {
  if (tierOf.get(name) !== 'core') continue;
  const dependencies = { ...manifest.dependencies, ...manifest.peerDependencies, ...manifest.optionalDependencies };
  for (const dependency of Object.keys(dependencies)) {
    if (tierOf.get(dependency) === 'experimental') found.add(`${name} -> ${dependency}`);
  }
}
const allowed = new Set(tiers.knownCoreToExperimental ?? []);
for (const edge of found) {
  if (!allowed.has(edge)) errors.push(`Core package depends on an experimental package: ${edge}.`);
}
for (const edge of allowed) {
  if (!found.has(edge)) errors.push(`Stale debt entry, remove it from knownCoreToExperimental: ${edge}.`);
}

if (errors.length > 0) {
  for (const error of errors) console.error(`[package-tiers] ${error}`);
  process.exit(1);
}
console.log(`[package-tiers] ${tiers.tiers.core.length} core and ${tiers.tiers.experimental.length} experimental packages verified; ${allowed.size} known core-to-experimental dependencies remain.`);
