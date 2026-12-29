import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const channel = argument('--channel') ?? 'next';
assert.ok(['canary', 'next', 'release', 'stable'].includes(channel), `Unsupported release channel '${channel}'.`);
const readiness = readJson('release/v1-readiness.json');
const issues = [];
for (const criterion of readiness.criteria ?? []) {
  const relevant = channel === 'stable' || criterion.requiredForNext === true || channel === 'canary';
  if (!relevant) continue;
  if (channel !== 'stable' && criterion.requiredForNext !== true && criterion.id !== 'specification-frozen') continue;
  if (!['complete', 'automated', 'external-automated', 'evidence-gated'].includes(criterion.status)) {
    issues.push(`${criterion.id}: status is '${criterion.status}'.`);
    continue;
  }
  for (const evidence of criterion.evidence ?? []) {
    if (!existsSync(resolve(root, evidence))) issues.push(`${criterion.id}: missing evidence '${evidence}'.`);
  }
}
if (channel === 'next' || channel === 'release' || channel === 'stable') {
  verifyAutomatedRepositoryGates(issues);
}
if (channel === 'stable') {
  verifyStableEvidence(issues);
}
if (issues.length > 0) {
  for (const issue of issues) console.error(`VX 1.0 blocker: ${issue}`);
  throw new Error(`VX ${channel} readiness failed with ${issues.length} blocker(s).`);
}
console.log(`VX ${channel} readiness passed.`);

function verifyAutomatedRepositoryGates(issues) {
  for (const [name, relativePath, args] of [
    ['package-manager policy', 'scripts/verify-package-manager-config.mjs', []],
    ['toolchain catalog', 'scripts/verify-toolchain-catalog.mjs', []],
    ['lockfile synchronization', 'scripts/verify-lockfile-sync.mjs', []],
    ['official app portability', 'scripts/verify-app-portability.mjs', []],
    ['version synchronization', 'scripts/release/verify-version-sync.mjs', []],
    ['phase 22 stabilization', 'scripts/verify-phase22.mjs', []]
  ]) {
    const result = spawnSync(process.execPath, [resolve(root, relativePath), ...args], {
      cwd: root,
      encoding: 'utf8',
      env: process.env
    });
    if (result.status === 0) continue;
    const diagnostic = `${result.stderr ?? ''}
${result.stdout ?? ''}`
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .find((line) => line.length > 0 && !line.startsWith('node:internal'));
    issues.push(`${name} gate failed${diagnostic ? `: ${diagnostic}` : '.'}`);
  }
}

function verifyStableEvidence(issues) {
  for (const [name, script] of [
    ['PWA native installation device lab', 'scripts/release/evidence/verify-pwa-device-lab.mjs'],
    ['independent external audit', 'scripts/release/evidence/verify-external-audit.mjs'],
    ['reproducible public benchmarks', 'scripts/release/evidence/verify-public-benchmarks.mjs'],
    ['official production applications', 'scripts/release/evidence/verify-production-applications.mjs'],
    ['canary/next stabilization', 'scripts/release/evidence/verify-stabilization.mjs']
  ]) {
    const result = spawnSync(process.execPath, [resolve(root, script)], { cwd: root, encoding: 'utf8', env: process.env });
    if (result.status === 0) continue;
    const diagnosticLines = `${result.stderr ?? ''}\n${result.stdout ?? ''}`.split(/\r?\n/u).map((line) => line.trim());
    const diagnostic = diagnosticLines.find((line) => /^Error:\s+VX_/u.test(line)) ?? diagnosticLines.find((line) => /^VX_/u.test(line));
    issues.push(`${name} evidence failed${diagnostic ? `: ${diagnostic.replace(/^Error:\s+/u, '')}` : '.'}`);
  }
  const stableCi = spawnSync(process.execPath, [resolve(root, 'scripts/release/stable-ci-evidence.mjs'), '--verify'], { cwd: root, encoding: 'utf8', env: process.env });
  if (stableCi.status !== 0) {
    const diagnostic = `${stableCi.stderr ?? ''}\n${stableCi.stdout ?? ''}`.split(/\r?\n/u).map((line) => line.trim()).find((line) => line.includes('VX_STABLE_CI_EVIDENCE_'));
    issues.push(`protected CI evidence failed${diagnostic ? `: ${diagnostic}` : '.'}`);
  }
  const pwaEvidencePath = resolve(root, 'artifacts/pwa/phase14-browser-evidence.json');
  if (!existsSync(pwaEvidencePath)) {
    issues.push('the authoritative PWA Chromium/Firefox/WebKit evidence artifact is missing.');
  } else {
    const pwaEvidence = readJson('artifacts/pwa/phase14-browser-evidence.json');
    if (pwaEvidence.status !== 'passed') issues.push('the authoritative PWA browser evidence is not fully passing.');
    if (process.env.GITHUB_SHA && pwaEvidence.sourceRevision !== process.env.GITHUB_SHA) issues.push('the authoritative PWA browser evidence belongs to a different source revision.');
    if (!pwaEvidence.workflowRunId || pwaEvidence.workflowRunId === 'local-unbound') issues.push('the authoritative PWA browser evidence is not bound to a CI workflow run.');
    if (process.env.GITHUB_RUN_ID && pwaEvidence.workflowRunId !== process.env.GITHUB_RUN_ID) issues.push('the authoritative PWA browser evidence belongs to another workflow run.');
    if (process.env.GITHUB_RUN_ATTEMPT && pwaEvidence.workflowRunAttempt !== process.env.GITHUB_RUN_ATTEMPT) issues.push('the authoritative PWA browser evidence belongs to another workflow attempt.');
    if (process.env.GITHUB_REPOSITORY && pwaEvidence.sourceRepository !== process.env.GITHUB_REPOSITORY) issues.push('the authoritative PWA browser evidence belongs to another repository.');
  }
  const optionalGate = spawnSync(process.execPath, [resolve(root, 'scripts/verify-official-optional-libraries-phase16.mjs'), '--stable-evidence'], { cwd: root, encoding: 'utf8', env: process.env });
  if (optionalGate.status !== 0) {
    const diagnostic = `${optionalGate.stderr ?? ''}\n${optionalGate.stdout ?? ''}`.split(/\r?\n/u).map((line) => line.trim()).find((line) => line.startsWith('VX_EXTERNAL_'));
    issues.push(`authoritative optional-library release evidence failed${diagnostic ? `: ${diagnostic}` : '.'}`);
  }
}

function verifyStabilization(issues) {
  const policy = readJson('release/stabilization-policy.json');
  const log = readJson('release/stabilization-log.json');
  verifyReleaseWindow('canary', log.canary, policy.canary, issues);
  verifyReleaseWindow('next', log.next, policy.next, issues);
  const openHigh = (log.incidents ?? []).filter((incident) => incident.status !== 'closed' && ['high', 'critical'].includes(incident.severity)).length;
  if (openHigh > (policy.next?.maximumOpenSeverityHighIncidents ?? 0)) {
    issues.push(`stabilization log contains ${openHigh} open high/critical incident(s).`);
  }
}

function verifyReleaseWindow(name, entries, policy, issues) {
  if (!Array.isArray(entries) || entries.length < policy.minimumReleases) {
    issues.push(`${name} requires at least ${policy.minimumReleases} recorded releases.`);
    return;
  }
  const dates = entries.map((entry) => Date.parse(entry.publishedAt)).filter(Number.isFinite).sort((a, b) => a - b);
  if (dates.length !== entries.length) {
    issues.push(`${name} stabilization log contains an invalid publication date.`);
    return;
  }
  const elapsed = (dates.at(-1) - dates[0]) / 86_400_000;
  if (elapsed < policy.minimumCalendarDays) {
    issues.push(`${name} stabilization requires ${policy.minimumCalendarDays} calendar days; only ${elapsed.toFixed(1)} are recorded.`);
  }
  for (const entry of entries) {
    if (typeof entry.version !== 'string' || typeof entry.revision !== 'string' || typeof entry.integrity !== 'string') {
      issues.push(`${name} stabilization entry is incomplete.`);
    }
  }
}

function readJson(path) {
  return JSON.parse(readFileSync(resolve(root, path), 'utf8'));
}
function argument(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
