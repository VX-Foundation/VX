import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase1-adapter-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');

function fail(code, message) {
  console.error(`${code}: ${message}`);
  process.exitCode = 1;
  throw new Error(message);
}

function readJson(path, code = 'VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING') {
  if (!existsSync(path)) fail(code, `Missing required file: ${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

function requirePath(path) {
  if (!existsSync(resolve(root, path))) fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', `Required Phase 1 evidence is missing: ${path}`);
}

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
const expectedCapabilities = ['compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics'];
if (evidence.version !== 1 || evidence.phase !== 'P1' || evidence.abiVersion !== 1 || evidence.contract !== 'ExternalFrameworkAdapter') {
  fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', 'Phase 1 ABI evidence must identify P1, contract ExternalFrameworkAdapter and ABI version 1.');
}
if (JSON.stringify(evidence.capabilities) !== JSON.stringify(expectedCapabilities)) {
  fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', 'Phase 1 capability vocabulary drifted.');
}
for (const [rule, expected] of Object.entries({
  abiMustMatchExactly: true,
  extensionsMustBeExplicit: true,
  capabilitiesMustBeExplicit: true,
  declaredCapabilityRequiresHook: true,
  hookRequiresDeclaredCapability: true,
  hostGrantRequiredBeforeCapabilityUse: true,
  adapterDefinitionIsImmutable: true,
  concreteFrameworkNamesForbiddenInAbi: true,
  hostFilesystemCapability: false,
  hostProcessCapability: false,
  hostEnvironmentCapability: false,
  compilerInternalsCapability: false,
  hookInvocationRequiresGrant: true,
  hookResultsValidated: true
})) {
  if (evidence.rules?.[rule] !== expected) fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', `Phase 1 rule '${rule}' drifted.`);
}

const phase = delivery.phases?.find((entry) => entry.id === 'P1');
if (!phase) fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', 'P1 delivery evidence is missing.');
for (const key of ['implementation', 'tests', 'docs', 'appsDocs', 'examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', `P1.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (!Array.isArray(phase.diagnostics) || phase.diagnostics.length < 8) fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', 'P1 diagnostics evidence is incomplete.');
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 80) {
  fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', 'P1 must explicitly record why runtime DevTools implementation is not yet applicable.');
}

const interopManifest = readJson(resolve(root, 'packages/interop/package.json'));
const coreManifest = readJson(resolve(root, 'packages/core/package.json'));
if (interopManifest.exports?.['./adapter']?.import !== './dist/adapter.js') fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', '@vx-foundation/interop must publish ./adapter.');
if (coreManifest.exports?.['./external-framework-adapter']?.import !== './dist/external-framework-adapter.js') fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', '@vx-foundation/core must publish ./external-framework-adapter.');
if (coreManifest.dependencies?.['@vx-foundation/interop'] !== 'workspace:*') fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', '@vx-foundation/core must consume the neutral ABI through @vx-foundation/interop.');

const abiSource = readFileSync(resolve(root, 'packages/interop/src/adapter.ts'), 'utf8');
const coreSource = readFileSync(resolve(root, 'packages/core/src/external-framework-adapter.ts'), 'utf8');
for (const token of ['EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION', 'ExternalFrameworkAdapter', 'defineExternalFrameworkAdapter', 'assertExternalAdapterCapability', 'invokeExternalAdapterCapability']) {
  if (!abiSource.includes(token)) fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', `Neutral ABI is missing '${token}'.`);
  if (!coreSource.includes(token)) fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', `Core-facing ABI export is missing '${token}'.`);
}
const lowerAbi = abiSource.toLowerCase();
for (const forbidden of ['react', 'vue', 'svelte', "node:fs", "node:child_process", 'process.env', 'packages/compiler/src']) {
  if (lowerAbi.includes(forbidden)) fail('VX_EXTERNAL_ADAPTER_NEUTRALITY_BROKEN', `Neutral ABI contains forbidden coupling '${forbidden}'.`);
}
for (const diagnostic of phase.diagnostics) {
  if (!abiSource.includes(diagnostic)) fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', `ABI implementation does not contain governed diagnostic '${diagnostic}'.`);
}

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) {
  if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
}
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase1')) fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P1.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase1')) fail('VX_EXTERNAL_ADAPTER_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P1.');

const tests = spawnSync(process.execPath, ['--experimental-strip-types', '--test', 'tests/architecture/official-optional-libraries-phase1.test.mts'], {
  cwd: root,
  encoding: 'utf8'
});
if (tests.status !== 0) {
  process.stderr.write(tests.stderr || '');
  process.stdout.write(tests.stdout || '');
  fail('VX_EXTERNAL_ADAPTER_TEST_FAILURE', 'Phase 1 behavior suite failed.');
}

console.log(`VX Official Optional Libraries P1 verified: ABI ${evidence.abiVersion}, ${evidence.capabilities.length} explicit capabilities, neutral/fail-closed contract and release evidence intact.`);
