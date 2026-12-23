import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase4-react-extraction-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');

function fail(code, message) {
  console.error(`${code}: ${message}`);
  process.exitCode = 1;
  throw new Error(message);
}
function readJson(path) {
  if (!existsSync(path)) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}
function requirePath(path) {
  if (!existsSync(resolve(root, path))) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', `Required P4 evidence is missing: ${path}`);
}

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P4' || evidence.library !== '@vx-foundation/react' || evidence.adapterAbiVersion !== 1) {
  fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P4 React extraction evidence identity drifted.');
}
if (JSON.stringify(evidence.ownedExtensions) !== JSON.stringify(['.tsx', '.jsx'])) {
  fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P4 React source ownership drifted.');
}
const expectedCapabilities = ['compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics'];
if (JSON.stringify(evidence.capabilities) !== JSON.stringify(expectedCapabilities)) {
  fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P4 React adapter capability ownership drifted.');
}
for (const rule of [
  'oneManualIntegrationInstall',
  'applicationMustNotManuallyOwnReactRuntime',
  'applicationMustNotManuallyOwnReactVitePlugin',
  'reactRuntimeBridgeLivesOutsideFoundation',
  'reactViteToolchainLivesOutsideFoundation',
  'reactServerHelperLivesOutsideFoundation',
  'adapterMetadataIsExplicit',
  'sourceExtensionStillUsesLegacySelectorUntilP8',
  'bundlerUsageSwitchStillExistsUntilP9',
  'routerOwnershipRemainsVX',
  'formsOwnershipRemainsVX',
  'renderFabricOwnershipRemainsVX',
  'globalLifecycleOwnershipRemainsVX',
  'adapterOwnsCompilation',
  'adapterOwnsTransformation',
  'adapterOwnsSsrHook',
  'adapterOwnsHydrationHook',
  'adapterOwnsHmrHook',
  'adapterOwnsSourceMaps',
  'adapterOwnsDiagnostics'
]) if (evidence.rules?.[rule] !== true) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', `P4 rule '${rule}' drifted.`);

const phase = delivery.phases?.find((entry) => entry.id === 'P4');
if (!phase) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P4 delivery evidence is missing.');
for (const key of ['implementation', 'tests', 'docs', 'appsDocs', 'examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', `P4.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (!Array.isArray(phase.retiredBaselineEvidence) || !phase.retiredBaselineEvidence.includes('packages/interop/src/react.ts')) {
  fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P4 must record the retired P0 interop React evidence path.');
}
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) {
  fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P4 must explicitly defer the final common DevTools panel to Phase 14.');
}

const manifest = readJson(resolve(root, 'packages/react/package.json'));
const metadata = manifest.vx?.optionalLibrary;
if (manifest.name !== '@vx-foundation/react' || metadata?.kind !== 'external-framework' || metadata?.adapter?.abiVersion !== 1 || metadata?.adapter?.entrypoint !== './adapter') {
  fail('VX_REACT_INTEGRATION_METADATA_INVALID', '@vx-foundation/react metadata does not satisfy the P2/P1 contract.');
}
for (const dependency of ['react', 'react-dom', '@vitejs/plugin-react', 'typescript']) {
  if (typeof manifest.dependencies?.[dependency] !== 'string') fail('VX_REACT_DEPENDENCY_OWNERSHIP_BROKEN', `@vx-foundation/react must own '${dependency}'.`);
}
for (const entry of ['./adapter', './client', './server', './vite', './testing']) {
  if (!manifest.exports?.[entry]) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', `@vx-foundation/react is missing public entry '${entry}'.`);
}
for (const path of ['packages/react/src/compiler.ts', 'packages/react/src/hmr.ts', 'packages/react/src/ssr-runtime.ts', 'packages/react/src/source-contract.ts']) requirePath(path);
const adapterSource = readFileSync(resolve(root, 'packages/react/src/adapter.ts'), 'utf8');
for (const capability of expectedCapabilities) {
  if (!adapterSource.includes(`'${capability}'`)) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', `React adapter is missing capability '${capability}'.`);
}
for (const token of ["import('./compiler.js')", "import('./ssr-runtime.js')", "import('./hmr.js')"]) {
  if (!adapterSource.includes(token)) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', `React adapter lazy capability owner is missing '${token}'.`);
}
const compilerSource = readFileSync(resolve(root, 'packages/react/src/compiler.ts'), 'utf8');
for (const token of ["from 'typescript'", 'ts.transpileModule', 'identitySourceMap']) {
  if (!compilerSource.includes(token)) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', `React compiler capability is missing '${token}'.`);
}
if (existsSync(resolve(root, 'packages/interop/src/react.ts'))) fail('VX_REACT_LEGACY_BRIDGE_REMAINS', 'packages/interop/src/react.ts must be removed in P4.');
const interopManifest = readJson(resolve(root, 'packages/interop/package.json'));
if (interopManifest.exports?.['./react']) fail('VX_REACT_LEGACY_BRIDGE_REMAINS', '@vx-foundation/interop must no longer publish ./react.');
const runtimeClient = readFileSync(resolve(root, 'packages/runtime/src/client.ts'), 'utf8');
if (runtimeClient.includes('@vx-foundation/interop/react') || runtimeClient.includes('createReactIsland')) fail('VX_REACT_LEGACY_BRIDGE_REMAINS', 'Runtime must no longer reexport the concrete React bridge.');
const bundler = readFileSync(resolve(root, 'packages/bundler/src/interop.ts'), 'utf8');
if (delivery.phases?.some((entry) => entry.id === 'P9')) {
  for (const token of ['`${host.adapter.id}/vite`', '`${descriptor.framework}/client`', 'createExternalFrameworkVitePlugin', 'createExternalIsland', 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED']) if (!bundler.includes(token)) fail('VX_REACT_BUNDLER_OWNERSHIP_BROKEN', `Neutral P9 bundler path is missing '${token}'.`);
} else {
  for (const token of ['@vx-foundation/react/vite', '@vx-foundation/react/client', 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED']) if (!bundler.includes(token)) fail('VX_REACT_BUNDLER_OWNERSHIP_BROKEN', `Bundler react path is missing '${token}'.`);
}
if (delivery.phases?.some((entry) => entry.id === 'P9')) { if (bundler.includes('usage.react')) fail('VX_REACT_PHASE_BOUNDARY_BROKEN', 'Delivered P9 must retire usage.react.'); } else if (!bundler.includes('usage.react')) fail('VX_REACT_PHASE_BOUNDARY_BROKEN', 'P4 must not prematurely perform the P9 bundler selector cleanup.');
const resolver = readFileSync(resolve(root, 'packages/compiler/src/components/resolver.ts'), 'utf8');
const phase8Delivered = delivery.phases?.some((entry) => entry.id === 'P8');
if (phase8Delivered) {
  if (/\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i.test(resolver)) fail('VX_REACT_PHASE_BOUNDARY_BROKEN', 'Delivered P8 requires a neutral compiler selector.');
} else if (!resolver.includes("return 'react'")) fail('VX_REACT_PHASE_BOUNDARY_BROKEN', 'P4 must not prematurely perform the P8 compiler selector cleanup.');

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) {
  if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
}
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase4')) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P4.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase4')) fail('VX_REACT_INTEGRATION_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P4.');

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase4.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) {
  process.stderr.write(tests.stderr || '');
  process.stdout.write(tests.stdout || '');
  fail('VX_REACT_INTEGRATION_TEST_FAILURE', 'P4 behavior suite failed.');
}
console.log('VX Official Optional Libraries P4 verified: @vx-foundation/react owns the React runtime/toolchain boundary, one-install dependency ownership and legacy bridge retirement while P8/P9 selectors remain deferred.');
