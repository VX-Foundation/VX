import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase5-vue-extraction-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');

function fail(code, message) {
  console.error(`${code}: ${message}`);
  process.exitCode = 1;
  throw new Error(message);
}
function readJson(path) {
  if (!existsSync(path)) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}
function requirePath(path) {
  if (!existsSync(resolve(root, path))) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Required P5 evidence is missing: ${path}`);
}

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P5' || evidence.library !== '@vx-foundation/vue' || evidence.adapterAbiVersion !== 1) {
  fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P5 Vue extraction evidence identity drifted.');
}
if (JSON.stringify(evidence.ownedExtensions) !== JSON.stringify(['.vue'])) {
  fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P5 Vue source ownership drifted.');
}
const expectedCapabilities = ['compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics'];
if (JSON.stringify(evidence.capabilities) !== JSON.stringify(expectedCapabilities)) {
  fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P5 Vue adapter capability ownership drifted.');
}
for (const rule of [
  'oneManualIntegrationInstall', 'applicationMustNotManuallyOwnVueRuntime', 'applicationMustNotManuallyOwnVueVitePlugin',
  'vueRuntimeBridgeLivesOutsideFoundation', 'vueViteToolchainLivesOutsideFoundation', 'vueServerHelperLivesOutsideFoundation',
  'adapterMetadataIsExplicit', 'sourceExtensionStillUsesLegacySelectorUntilP8', 'bundlerUsageSwitchStillExistsUntilP9',
  'routerOwnershipRemainsVX', 'formsOwnershipRemainsVX', 'renderFabricOwnershipRemainsVX', 'globalLifecycleOwnershipRemainsVX',
  'adapterOwnsCompilation', 'adapterOwnsTransformation', 'adapterOwnsSsrHook', 'adapterOwnsHydrationHook',
  'adapterOwnsHmrHook', 'adapterOwnsSourceMaps', 'adapterOwnsDiagnostics', 'sfcCompilerLivesInsideOptionalLibrary',
  'scopedStyleMetadataIsPreserved'
]) if (evidence.rules?.[rule] !== true) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', `P5 rule '${rule}' drifted.`);

const phase = delivery.phases?.find((entry) => entry.id === 'P5');
if (!phase) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P5 delivery evidence is missing.');
for (const key of ['implementation', 'tests', 'docs', 'appsDocs', 'examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', `P5.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (!Array.isArray(phase.retiredBaselineEvidence) || !phase.retiredBaselineEvidence.includes('packages/interop/src/vue.ts')) {
  fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P5 must record the retired P0 interop Vue evidence path.');
}
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) {
  fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P5 must explicitly defer the final common DevTools panel to Phase 14.');
}

const manifest = readJson(resolve(root, 'packages/vue/package.json'));
const metadata = manifest.vx?.optionalLibrary;
if (manifest.name !== '@vx-foundation/vue' || metadata?.kind !== 'external-framework' || metadata?.adapter?.abiVersion !== 1 || metadata?.adapter?.entrypoint !== './adapter') {
  fail('VX_VUE_INTEGRATION_METADATA_INVALID', '@vx-foundation/vue metadata does not satisfy the P2/P1 contract.');
}
for (const dependency of ['vue', '@vitejs/plugin-vue', 'typescript']) {
  if (typeof manifest.dependencies?.[dependency] !== 'string') fail('VX_VUE_DEPENDENCY_OWNERSHIP_BROKEN', `@vx-foundation/vue must own '${dependency}'.`);
}
for (const entry of ['./adapter', './client', './server', './vite', './testing']) {
  if (!manifest.exports?.[entry]) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', `@vx-foundation/vue is missing public entry '${entry}'.`);
}
for (const path of ['packages/vue/src/compiler.ts', 'packages/vue/src/hmr.ts', 'packages/vue/src/ssr-runtime.ts', 'packages/vue/src/source-contract.ts']) requirePath(path);
const adapterSource = readFileSync(resolve(root, 'packages/vue/src/adapter.ts'), 'utf8');
for (const capability of expectedCapabilities) {
  if (!adapterSource.includes(`'${capability}'`)) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Vue adapter is missing capability '${capability}'.`);
}
for (const token of ["import('./compiler.js')", "import('./ssr-runtime.js')", "import('./hmr.js')"]) {
  if (!adapterSource.includes(token)) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Vue adapter lazy capability owner is missing '${token}'.`);
}
const compilerSource = readFileSync(resolve(root, 'packages/vue/src/compiler.ts'), 'utf8');
for (const token of ["from 'vue/compiler-sfc'", 'compileScript', 'compileTemplate', 'rewriteDefault', 'stableScopeId', 'identitySourceMap']) {
  if (!compilerSource.includes(token)) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Vue SFC compiler capability is missing '${token}'.`);
}
if (existsSync(resolve(root, 'packages/interop/src/vue.ts'))) fail('VX_VUE_LEGACY_BRIDGE_REMAINS', 'packages/interop/src/vue.ts must be removed in P5.');
const interopManifest = readJson(resolve(root, 'packages/interop/package.json'));
if (interopManifest.exports?.['./vue']) fail('VX_VUE_LEGACY_BRIDGE_REMAINS', '@vx-foundation/interop must no longer publish ./vue.');
const runtimeClient = readFileSync(resolve(root, 'packages/runtime/src/client.ts'), 'utf8');
if (runtimeClient.includes('@vx-foundation/interop/vue') || runtimeClient.includes('createVueIsland')) fail('VX_VUE_LEGACY_BRIDGE_REMAINS', 'Runtime must no longer reexport the concrete Vue bridge.');
const bundler = readFileSync(resolve(root, 'packages/bundler/src/interop.ts'), 'utf8');
if (delivery.phases?.some((entry) => entry.id === 'P9')) {
  for (const token of ['`${host.adapter.id}/vite`', '`${descriptor.framework}/client`', 'createExternalFrameworkVitePlugin', 'createExternalIsland', 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED']) if (!bundler.includes(token)) fail('VX_VUE_BUNDLER_OWNERSHIP_BROKEN', `Neutral P9 bundler path is missing '${token}'.`);
} else {
  for (const token of ['@vx-foundation/vue/vite', '@vx-foundation/vue/client', 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED']) if (!bundler.includes(token)) fail('VX_VUE_BUNDLER_OWNERSHIP_BROKEN', `Bundler vue path is missing '${token}'.`);
}
if (delivery.phases?.some((entry) => entry.id === 'P9')) { if (bundler.includes('usage.vue')) fail('VX_VUE_PHASE_BOUNDARY_BROKEN', 'Delivered P9 must retire usage.vue.'); } else if (!bundler.includes('usage.vue')) fail('VX_VUE_PHASE_BOUNDARY_BROKEN', 'P5 must not prematurely perform the P9 bundler selector cleanup.');
const resolver = readFileSync(resolve(root, 'packages/compiler/src/components/resolver.ts'), 'utf8');
const phase8Delivered = delivery.phases?.some((entry) => entry.id === 'P8');
if (phase8Delivered) {
  if (/\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i.test(resolver)) fail('VX_VUE_PHASE_BOUNDARY_BROKEN', 'Delivered P8 requires a neutral compiler selector.');
} else if (!resolver.includes("return 'vue'")) fail('VX_VUE_PHASE_BOUNDARY_BROKEN', 'P5 must not prematurely perform the P8 compiler selector cleanup.');
const phase6Delivered = delivery.phases?.some((entry) => entry.id === 'P6');
if (!phase6Delivered && !existsSync(resolve(root, 'packages/interop/src/svelte.ts'))) {
  fail('VX_VUE_PHASE_BOUNDARY_BROKEN', 'P5 must not perform the P6 Svelte extraction before P6 is explicitly delivered.');
}
if (phase6Delivered) {
  if (existsSync(resolve(root, 'packages/interop/src/svelte.ts'))) fail('VX_VUE_PHASE_BOUNDARY_BROKEN', 'Delivered P6 must retire the legacy Svelte bridge.');
  requirePath('packages/svelte/package.json');
  if (delivery.phases?.some((entry) => entry.id === 'P9')) { if (!bundler.includes('`${host.adapter.id}/vite`')) fail('VX_VUE_PHASE_BOUNDARY_BROKEN', 'Delivered P9 must route all tooling generically.'); } else if (!bundler.includes('@vx-foundation/svelte/vite')) fail('VX_VUE_PHASE_BOUNDARY_BROKEN', 'Delivered P6 must route Svelte tooling through the official optional package.');
}

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) {
  if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
}
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase5')) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P5.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase5')) fail('VX_VUE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P5.');

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase5.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) {
  process.stderr.write(tests.stderr || '');
  process.stdout.write(tests.stdout || '');
  fail('VX_VUE_INTEGRATION_TEST_FAILURE', 'P5 behavior suite failed.');
}
console.log('VX Official Optional Libraries P5 verified: @vx-foundation/vue owns the Vue runtime/SFC toolchain boundary, one-install dependency ownership and legacy bridge retirement while the P6 boundary is honored and P8/P9 remain deferred.');
