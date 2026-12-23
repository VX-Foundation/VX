import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase6-svelte-extraction-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
function readJson(path) { if (!existsSync(path)) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`); return JSON.parse(readFileSync(path, 'utf8')); }
function requirePath(path) { if (!existsSync(resolve(root, path))) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Required P6 evidence is missing: ${path}`); }

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P6' || evidence.library !== '@vx-foundation/svelte' || evidence.adapterAbiVersion !== 1) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P6 Svelte extraction evidence identity drifted.');
if (JSON.stringify(evidence.ownedExtensions) !== JSON.stringify(['.svelte'])) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P6 Svelte source ownership drifted.');
const expectedCapabilities = ['compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics'];
if (JSON.stringify(evidence.capabilities) !== JSON.stringify(expectedCapabilities)) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P6 Svelte adapter capability ownership drifted.');
for (const rule of [
  'oneManualIntegrationInstall', 'applicationMustNotManuallyOwnSvelteRuntime', 'applicationMustNotManuallyOwnSvelteVitePlugin',
  'svelteRuntimeBridgeLivesOutsideFoundation', 'svelteViteToolchainLivesOutsideFoundation', 'svelteServerHelperLivesOutsideFoundation',
  'adapterMetadataIsExplicit', 'sourceExtensionStillUsesLegacySelectorUntilP8', 'bundlerUsageSwitchStillExistsUntilP9',
  'closedFrameworkUnionStillExistsUntilP7', 'routerOwnershipRemainsVX', 'formsOwnershipRemainsVX', 'renderFabricOwnershipRemainsVX',
  'globalLifecycleOwnershipRemainsVX', 'adapterOwnsCompilation', 'adapterOwnsTransformation', 'adapterOwnsSsrHook',
  'adapterOwnsHydrationHook', 'adapterOwnsHmrHook', 'adapterOwnsSourceMaps', 'adapterOwnsDiagnostics', 'svelteCompilerLivesInsideOptionalLibrary'
]) if (evidence.rules?.[rule] !== true) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', `P6 rule '${rule}' drifted.`);

const phase = delivery.phases?.find((entry) => entry.id === 'P6');
if (!phase) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P6 delivery evidence is missing.');
for (const key of ['implementation', 'tests', 'docs', 'appsDocs', 'examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', `P6.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (!Array.isArray(phase.retiredBaselineEvidence) || !phase.retiredBaselineEvidence.includes('packages/interop/src/svelte.ts')) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P6 must record the retired P0 interop Svelte evidence path.');
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'P6 must explicitly defer the final common DevTools panel to Phase 14.');

const manifest = readJson(resolve(root, 'packages/svelte/package.json'));
const metadata = manifest.vx?.optionalLibrary;
if (manifest.name !== '@vx-foundation/svelte' || metadata?.kind !== 'external-framework' || metadata?.adapter?.abiVersion !== 1 || metadata?.adapter?.entrypoint !== './adapter') fail('VX_SVELTE_INTEGRATION_METADATA_INVALID', '@vx-foundation/svelte metadata does not satisfy the P2/P1 contract.');
for (const dependency of ['svelte', '@sveltejs/vite-plugin-svelte', 'typescript']) if (typeof manifest.dependencies?.[dependency] !== 'string') fail('VX_SVELTE_DEPENDENCY_OWNERSHIP_BROKEN', `@vx-foundation/svelte must own '${dependency}'.`);
for (const entry of ['./adapter', './client', './server', './vite', './testing']) if (!manifest.exports?.[entry]) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', `@vx-foundation/svelte is missing public entry '${entry}'.`);
for (const path of ['packages/svelte/src/compiler.ts', 'packages/svelte/src/hmr.ts', 'packages/svelte/src/ssr-runtime.ts', 'packages/svelte/src/source-contract.ts']) requirePath(path);
const adapterSource = readFileSync(resolve(root, 'packages/svelte/src/adapter.ts'), 'utf8');
for (const capability of expectedCapabilities) if (!adapterSource.includes(`'${capability}'`)) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Svelte adapter is missing capability '${capability}'.`);
for (const token of ["import('./compiler.js')", "import('./ssr-runtime.js')", "import('./hmr.js')"]) if (!adapterSource.includes(token)) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Svelte adapter lazy capability owner is missing '${token}'.`);
const compilerSource = readFileSync(resolve(root, 'packages/svelte/src/compiler.ts'), 'utf8');
for (const token of ["from 'svelte/compiler'", 'generate: target', 'identitySourceMap', 'VX_SVELTE_COMPILE_ERROR']) if (!compilerSource.includes(token)) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Svelte compiler capability is missing '${token}'.`);
if (existsSync(resolve(root, 'packages/interop/src/svelte.ts'))) fail('VX_SVELTE_LEGACY_BRIDGE_REMAINS', 'packages/interop/src/svelte.ts must be removed in P6.');
const interopManifest = readJson(resolve(root, 'packages/interop/package.json'));
if (interopManifest.exports?.['./svelte']) fail('VX_SVELTE_LEGACY_BRIDGE_REMAINS', '@vx-foundation/interop must no longer publish ./svelte.');
const runtimeClient = readFileSync(resolve(root, 'packages/runtime/src/client.ts'), 'utf8');
if (runtimeClient.includes('@vx-foundation/interop/svelte') || runtimeClient.includes('createSvelteIsland')) fail('VX_SVELTE_LEGACY_BRIDGE_REMAINS', 'Runtime must no longer reexport the concrete Svelte bridge.');
const bundler = readFileSync(resolve(root, 'packages/bundler/src/interop.ts'), 'utf8');
if (delivery.phases?.some((entry) => entry.id === 'P9')) {
  for (const token of ['`${host.adapter.id}/vite`', '`${descriptor.framework}/client`', 'createExternalFrameworkVitePlugin', 'createExternalIsland', 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED']) if (!bundler.includes(token)) fail('VX_SVELTE_BUNDLER_OWNERSHIP_BROKEN', `Neutral P9 bundler path is missing '${token}'.`);
} else {
  for (const token of ['@vx-foundation/svelte/vite', '@vx-foundation/svelte/client', 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED']) if (!bundler.includes(token)) fail('VX_SVELTE_BUNDLER_OWNERSHIP_BROKEN', `Bundler svelte path is missing '${token}'.`);
}
if (delivery.phases?.some((entry) => entry.id === 'P9')) { if (bundler.includes('usage.svelte')) fail('VX_SVELTE_PHASE_BOUNDARY_BROKEN', 'Delivered P9 must retire usage.svelte.'); } else if (!bundler.includes('usage.svelte')) fail('VX_SVELTE_PHASE_BOUNDARY_BROKEN', 'P6 must not prematurely perform the P9 bundler selector cleanup.');
const resolver = readFileSync(resolve(root, 'packages/compiler/src/components/resolver.ts'), 'utf8');
const phase8Delivered = delivery.phases?.some((entry) => entry.id === 'P8');
if (phase8Delivered) {
  if (/\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i.test(resolver)) fail('VX_SVELTE_PHASE_BOUNDARY_BROKEN', 'Delivered P8 requires a neutral compiler selector.');
} else if (!resolver.includes("return 'svelte'")) fail('VX_SVELTE_PHASE_BOUNDARY_BROKEN', 'P6 must not prematurely perform the P8 compiler selector cleanup.');
const framework = readFileSync(resolve(root, 'packages/interop/src/framework.ts'), 'utf8');
const phase7 = delivery.phases?.find((entry) => entry.id === 'P7');
if (phase7) {
  if (/\b(?:react|vue|svelte)\b/i.test(framework) || !framework.includes('readonly framework: string')) fail('VX_SVELTE_PHASE_BOUNDARY_BROKEN', 'Once P7 is registered, the P6 gate requires the closed interop framework union to be retired neutrally.');
  requirePath('quality/official-optional-libraries/phase7-neutral-interop-contract.json');
} else if (!framework.includes("'react' | 'vue' | 'svelte'")) {
  fail('VX_SVELTE_PHASE_BOUNDARY_BROKEN', 'Before P7 is registered, P6 must not prematurely perform the neutral interop cleanup.');
}

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase6')) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P6.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase6')) fail('VX_SVELTE_INTEGRATION_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P6.');
const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase6.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) { process.stderr.write(tests.stderr || ''); process.stdout.write(tests.stdout || ''); fail('VX_SVELTE_INTEGRATION_TEST_FAILURE', 'P6 behavior suite failed.'); }
console.log('VX Official Optional Libraries P6 verified: @vx-foundation/svelte owns the Svelte runtime/compiler/toolchain boundary and legacy bridge retirement while P7/P8/P9 remain deferred.');
