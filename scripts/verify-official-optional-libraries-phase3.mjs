import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase3-external-framework-state-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
const phase2Path = resolve(root, 'quality/official-optional-libraries/phase2-registry-contract.json');

function fail(code, message) {
  console.error(`${code}: ${message}`);
  process.exitCode = 1;
  throw new Error(message);
}

function readJson(path, code = 'VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING') {
  if (!existsSync(path)) fail(code, `Missing required file: ${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

function requirePath(path) {
  if (!existsSync(resolve(root, path))) {
    fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', `Required Phase 3 evidence is missing: ${path}`);
  }
}

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
const phase2 = readJson(phase2Path);
if (
  evidence.version !== 1 ||
  evidence.phase !== 'P3' ||
  evidence.stateVersion !== 1 ||
  evidence.policy !== 'ExternalFrameworkApplicationState' ||
  evidence.conflictDiagnostic !== 'VX_EXTERNAL_FRAMEWORK_CONFLICT'
) {
  fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', 'Phase 3 application-state evidence identity drifted.');
}
if (JSON.stringify(evidence.modes) !== JSON.stringify(['pure-vx', 'external-framework'])) {
  fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', 'Phase 3 application mode vocabulary drifted.');
}
for (const [rule, expected] of Object.entries({
  zeroExternalFrameworksYieldsPureVX: true,
  oneExternalFrameworkIsAllowed: true,
  multipleExternalFrameworksAreRejected: true,
  capabilityLibrariesDoNotCountAsExternalFrameworks: true,
  registryRemainsMultiRecord: true,
  selectionOccursAfterMetadataValidation: true,
  selectionExecutesAdapterCode: false,
  sourceExtensionAutodetection: false,
  concreteFrameworkNamesForbiddenInPolicy: true,
  conflictOrderingIsDeterministic: true,
  resolvedStateIsImmutable: true
})) {
  if (evidence.rules?.[rule] !== expected) {
    fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', `Phase 3 rule '${rule}' drifted.`);
  }
}
if (phase2.rules?.multipleExternalFrameworkRecordsAllowedUntilP3 !== true) {
  fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', 'Phase 2 registry must remain capable of representing multiple eligible external-framework records; P3 owns application exclusivity.');
}

const phase = delivery.phases?.find((entry) => entry.id === 'P3');
if (!phase) fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', 'P3 delivery evidence is missing.');
for (const key of ['implementation', 'tests', 'docs', 'appsDocs', 'examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) {
    fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', `P3.${key} must contain evidence paths.`);
  }
  for (const path of phase[key]) requirePath(path);
}
if (JSON.stringify(phase.diagnostics) !== JSON.stringify(['VX_EXTERNAL_FRAMEWORK_CONFLICT', 'VX_EXTERNAL_FRAMEWORK_STATE_INVALID'])) {
  fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', 'P3 governed diagnostic vocabulary drifted.');
}
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) {
  fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', 'P3 must explicitly record why the final External Framework DevTools panel is not yet applicable.');
}

const interopManifest = readJson(resolve(root, 'packages/interop/package.json'));
const coreManifest = readJson(resolve(root, 'packages/core/package.json'));
if (interopManifest.exports?.['./external-framework-state']?.import !== './dist/external-framework-state.js') {
  fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', '@vx-foundation/interop must publish ./external-framework-state.');
}
if (coreManifest.exports?.['./external-framework-state']?.import !== './dist/external-framework-state.js') {
  fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', '@vx-foundation/core must publish ./external-framework-state.');
}

const stateSource = readFileSync(resolve(root, 'packages/interop/src/external-framework-state.ts'), 'utf8');
const coreSource = readFileSync(resolve(root, 'packages/core/src/external-framework-state.ts'), 'utf8');
for (const token of [
  'EXTERNAL_FRAMEWORK_APPLICATION_STATE_VERSION',
  'ExternalFrameworkApplicationState',
  'ExternalFrameworkApplicationStateError',
  'resolveExternalFrameworkApplicationState',
  'discoverExternalFrameworkApplicationState',
  'VX_EXTERNAL_FRAMEWORK_CONFLICT'
]) {
  if (!stateSource.includes(token)) {
    fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', `P3 policy implementation is missing '${token}'.`);
  }
  if (token !== 'VX_EXTERNAL_FRAMEWORK_CONFLICT' && !coreSource.includes(token)) {
    fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', `Core-facing P3 export is missing '${token}'.`);
  }
}
for (const diagnostic of phase.diagnostics) {
  if (!stateSource.includes(diagnostic)) {
    fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', `P3 implementation does not contain governed diagnostic '${diagnostic}'.`);
  }
}
const lowerState = stateSource.toLowerCase();
for (const forbidden of ['react', 'vue', 'svelte', 'import(', 'invokeexternaladaptercapability', 'node:fs', 'node:child_process', 'process.env']) {
  if (lowerState.includes(forbidden)) {
    fail('VX_EXTERNAL_FRAMEWORK_STATE_NEUTRALITY_BROKEN', `P3 policy contains forbidden framework/execution coupling '${forbidden}'.`);
  }
}

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) {
  if (typeof rootManifest.scripts?.[script] !== 'string') {
    fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
  }
}
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase3')) {
  fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P3.');
}
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase3')) {
  fail('VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P3.');
}

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase3.test.mjs'], {
  cwd: root,
  encoding: 'utf8'
});
if (tests.status !== 0) {
  process.stderr.write(tests.stderr || '');
  process.stdout.write(tests.stdout || '');
  fail('VX_EXTERNAL_FRAMEWORK_STATE_TEST_FAILURE', 'Phase 3 behavior suite failed.');
}

console.log(`VX Official Optional Libraries P3 verified: state v${evidence.stateVersion}, ${evidence.modes.length} legal modes, zero-or-one external-framework policy and deterministic conflict rejection intact.`);
