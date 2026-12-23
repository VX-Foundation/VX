import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scanOfficialOptionalLibraryCoupling } from './architecture/official-optional-libraries-audit.mjs';

const root = process.cwd();
const baselinePath = resolve(root, 'quality/official-optional-libraries/phase0-coupling-baseline.json');
const contractPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');

function fail(code, message) {
  console.error(`${code}: ${message}`);
  process.exitCode = 1;
  throw new Error(message);
}

function readJson(path, code) {
  if (!existsSync(path)) fail(code, `Missing required file: ${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

function requirePath(path, code = 'VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING') {
  if (!existsSync(resolve(root, path))) fail(code, `Required Phase 0 evidence is missing: ${path}`);
}

const baseline = readJson(baselinePath, 'VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING');
const contract = readJson(contractPath, 'VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING');
const actual = scanOfficialOptionalLibraryCoupling(root);

if (baseline.version !== 1 || baseline.phase !== 'P0') {
  fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', 'Phase 0 coupling baseline must be version 1 and phase P0.');
}
if (baseline.architectureDecision?.pureVxDefault !== true || baseline.architectureDecision?.automaticFrameworkDetectionAllowed !== false) {
  fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', 'The Phase 0 decision must keep Pure VX as default and forbid future automatic framework detection.');
}
if (baseline.architectureDecision?.singleExternalFrameworkPerApplication !== true) {
  fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', 'The architecture decision must enforce one external framework adapter per application.');
}

const expectedSpecific = baseline.frameworkSpecificFiles ?? [];
const expectedProtocol = baseline.protocolTouchpoints ?? [];
const expectedSpecificByPath = new Map(expectedSpecific.map((entry) => [entry.path, entry]));
const governedSpecificAdditions = new Set(
  (contract.phases ?? [])
    .filter((entry) => entry.id !== 'P0')
    .flatMap((entry) => ['implementation', 'tests', 'docs', 'appsDocs', 'examples'].flatMap((key) => entry[key] ?? []))
);
const governedProductChoiceSpecificAdditions = new Set(
  (contract.phases ?? [])
    .filter((entry) => entry.id !== 'P0')
    .flatMap((entry) => entry.allowedFrameworkSpecificEvidence ?? [])
);
const nonFoundationSpecificAreas = new Set(['tests', 'docs', 'apps-docs', 'verification-scripts', 'quality', 'release', 'rfcs']);
for (const current of actual.frameworkSpecific) {
  const expected = expectedSpecificByPath.get(current.path);
  if (!expected) {
    if (governedSpecificAdditions.has(current.path) && nonFoundationSpecificAreas.has(current.area)) continue;
    if (governedProductChoiceSpecificAdditions.has(current.path) && current.area === 'cli-templates') continue;
    fail('VX_OPTIONAL_LIBRARY_AUDIT_UNMAPPED_COUPLING', `Framework-specific coupling appeared outside the frozen P0 baseline: ${current.path}. Only governed non-foundation evidence, explicit product-choice surfaces, and concrete Optional Library packages may be added.`);
  }
  if (current.area !== expected.area) {
    fail('VX_OPTIONAL_LIBRARY_AUDIT_DRIFT', `Frozen P0 coupling '${current.path}' moved from area '${expected.area}' to '${current.area}'.`);
  }
  const unexpectedFrameworks = current.frameworks.filter((framework) => !expected.frameworks.includes(framework));
  if (unexpectedFrameworks.length > 0) {
    fail('VX_OPTIONAL_LIBRARY_AUDIT_UNMAPPED_COUPLING', `Frozen P0 coupling '${current.path}' gained framework knowledge: ${unexpectedFrameworks.join(', ')}.`);
  }
}
const expectedProtocolByPath = new Map(expectedProtocol.map((entry) => [entry.path, entry]));
for (const current of actual.protocolTouchpoints) {
  const expected = expectedProtocolByPath.get(current.path);
  if (expected && current.area !== expected.area) {
    fail('VX_OPTIONAL_LIBRARY_AUDIT_DRIFT', `Frozen P0 protocol touchpoint '${current.path}' moved from area '${expected.area}' to '${current.area}'.`);
  }
}
const governedEvidence = new Set(
  (contract.phases ?? [])
    .filter((entry) => entry.id !== 'P0')
    .flatMap((entry) => ['implementation', 'tests', 'docs', 'appsDocs', 'examples'].flatMap((key) => entry[key] ?? []))
);
const governedNeutralAdditions = new Set(
  (contract.phases ?? [])
    .filter((entry) => entry.id !== 'P0')
    .flatMap((entry) => entry.implementation ?? [])
    .filter((path) => path.startsWith('packages/') && path.endsWith('.ts'))
);
const nonFoundationProtocolAreas = new Set(['tests', 'docs', 'apps-docs', 'verification-scripts', 'quality', 'release', 'rfcs']);
const retiredBaselineEvidence = new Set(
  (contract.phases ?? [])
    .filter((entry) => entry.id !== 'P0')
    .flatMap((entry) => entry.retiredBaselineEvidence ?? [])
);
const ungovernedProtocolAdditions = actual.protocolTouchpoints
  .filter((entry) => {
    if (expectedProtocolByPath.has(entry.path)) return false;
    if (entry.path.startsWith('packages/')) return !(governedNeutralAdditions.has(entry.path) || governedEvidence.has(entry.path));
    return !(nonFoundationProtocolAreas.has(entry.area) && governedEvidence.has(entry.path));
  });
if (ungovernedProtocolAdditions.length > 0) {
  fail('VX_OPTIONAL_LIBRARY_AUDIT_DRIFT', `Neutral/external-island protocol gained ungoverned touchpoints: ${ungovernedProtocolAdditions.map((entry) => entry.path).join(', ')}.`);
}

const p11 = contract.phases?.find((entry) => entry.id === 'P11');
const allowedP11CliSpecific = new Set(p11?.allowedFrameworkSpecificEvidence ?? []);
const allowedFrameworkSpecific = new Set((contract.phases ?? []).flatMap((entry) => entry.allowedFrameworkSpecificEvidence ?? []));
const cliSpecific = actual.frameworkSpecific.filter((entry) => entry.area === 'cli-templates');
const ungovernedCliSpecific = cliSpecific.filter((entry) => !allowedFrameworkSpecific.has(entry.path));
if (ungovernedCliSpecific.length > 0) {
  fail('VX_OPTIONAL_LIBRARY_AUDIT_PURE_VX_BASELINE_BROKEN', `CLI/create-vx gained ungoverned framework-specific knowledge: ${ungovernedCliSpecific.map((entry) => entry.path).join(', ')}`);
}
if (p11) {
  for (const path of allowedP11CliSpecific) {
    if (!p11.implementation?.includes(path)) fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', `P11 allowed CLI framework-choice surface '${path}' must be declared as implementation evidence.`);
  }
}
for (const path of ['packages/cli/templates/basic/package.json', 'packages/cli/templates/starter/package.json', 'packages/cli/templates/fullstack/package.json']) {
  const manifest = readJson(resolve(root, path), 'VX_OPTIONAL_LIBRARY_AUDIT_PURE_VX_BASELINE_BROKEN');
  const dependencies = { ...(manifest.dependencies ?? {}), ...(manifest.devDependencies ?? {}), ...(manifest.peerDependencies ?? {}) };
  for (const forbidden of ['react', 'react-dom', 'vue', 'svelte', '@vitejs/plugin-react', '@vitejs/plugin-vue', '@sveltejs/vite-plugin-svelte']) {
    if (forbidden in dependencies) fail('VX_OPTIONAL_LIBRARY_AUDIT_PURE_VX_BASELINE_BROKEN', `${path} must remain Pure VX at the P0 baseline; found '${forbidden}'.`);
  }
}

for (const pkg of ['compiler', 'bundler', 'runtime', 'server', 'core', 'router', 'tooling', 'widgets', 'dev-server', 'interop', 'devtools', 'types']) {
  const path = `packages/${pkg}/package.json`;
  const manifest = readJson(resolve(root, path), 'VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING');
  const dependencies = { ...(manifest.dependencies ?? {}), ...(manifest.optionalDependencies ?? {}), ...(manifest.peerDependencies ?? {}) };
  for (const forbidden of ['react', 'react-dom', 'vue', 'svelte', '@vitejs/plugin-react', '@vitejs/plugin-vue', '@sveltejs/vite-plugin-svelte']) {
    if (forbidden in dependencies) fail('VX_OPTIONAL_LIBRARY_AUDIT_PURE_VX_BASELINE_BROKEN', `${path} directly depends on external framework technology '${forbidden}'.`);
  }
}

requirePath('packages/pwa/package.json');
for (const contractEntry of baseline.contractsToPreserve ?? []) {
  if (!contractEntry.id || !contractEntry.preserve || !contractEntry.futureOwner) {
    fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', 'Every preserved contract must name id, futureOwner and preserve semantics.');
  }
  if (!Array.isArray(contractEntry.evidence) || contractEntry.evidence.length === 0) {
    fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', `Contract '${contractEntry.id}' has no implementation evidence.`);
  }
  for (const path of contractEntry.evidence) {
    if (!existsSync(resolve(root, path)) && retiredBaselineEvidence.has(path)) continue;
    requirePath(path);
  }
}

const requiredAreas = ['compiler', 'bundler', 'dev-server', 'runtime', 'SSR', 'hydration', 'HMR', 'resolver', 'interop', 'types', 'CLI/templates', 'DevTools', 'tests', 'documentation', 'release/quality verification'];
assert.deepEqual(baseline.areasAudited, requiredAreas, 'Phase 0 audit scope drifted.');

// legacyDiagnostics is a historical P0 inventory. Later extraction phases are allowed
// to retire those diagnostics; new framework coupling is still rejected above.

const requiredEvidence = ['implementation', 'tests', 'docs', 'appsDocs', 'examples', 'diagnostics', 'devtools', 'releaseGate'];
if (contract.version !== 1 || contract.effectiveFrom !== 'P0') fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', 'Official Optional Libraries phase delivery contract must start at P0.');
if (JSON.stringify(contract.requiredEvidence) !== JSON.stringify(requiredEvidence)) fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', 'Phase delivery evidence list is incomplete or reordered.');
const phase = contract.phases?.find((entry) => entry.id === 'P0');
if (!phase) fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', 'P0 phase delivery evidence is missing.');
for (const key of ['implementation', 'tests', 'docs', 'appsDocs', 'examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', `P0.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (!Array.isArray(phase.diagnostics) || phase.diagnostics.length === 0) fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', 'P0 diagnostics evidence is required.');
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 40) {
  fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', 'P0 must explicitly record why runtime DevTools implementation is not applicable to an audit-only phase.');
}
const rootManifest = readJson(resolve(root, 'package.json'), 'VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING');
for (const script of phase.releaseGate ?? []) {
  if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
}

console.log(`VX Official Optional Libraries P0 verified: historical baseline ${expectedSpecific.length} framework-specific files; current foundation ${actual.frameworkSpecific.length} files, ${actual.protocolTouchpoints.length} protocol touchpoints, ${baseline.contractsToPreserve.length} preservation contracts, Pure VX source templates intact.`);
