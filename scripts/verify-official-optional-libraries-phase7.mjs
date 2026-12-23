import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase7-neutral-interop-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
function readJson(path) { if (!existsSync(path)) fail('VX_INTEROP_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`); return JSON.parse(readFileSync(path, 'utf8')); }
function requirePath(path) { if (!existsSync(resolve(root, path))) fail('VX_INTEROP_RELEASE_CONTRACT_MISSING', `Required P7 evidence is missing: ${path}`); }

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P7' || evidence.contract !== 'NeutralInteropInfrastructure' || evidence.adapterAbiVersion !== 1) {
  fail('VX_INTEROP_RELEASE_CONTRACT_MISSING', 'P7 neutral interop evidence identity drifted.');
}
for (const rule of [
  'interopContainsNoConcreteFrameworkIdentity', 'interopContainsNoClosedFrameworkUnion', 'interopContainsNoSourceExtensionAutodetection',
  'sharedExternalFrameworkIdentityIsOpaque', 'runtimeExternalIdentityValidationIsGeneric', 'devtoolsTransportIdentityIsGeneric',
  'externalIslandLifecycleRemainsVXOwned', 'serializationBoundaryRemainsVXOwned', 'hydrationStrategyContractRemainsVXOwned',
  'adapterAbiRemainsVXOwned', 'optionalLibraryRegistryRemainsVXOwned', 'compilerLegacySelectorRemainsUntilP8',
  'bundlerLegacySelectorRemainsUntilP9', 'concreteAdaptersRemainOutsideFoundation'
]) if (evidence.rules?.[rule] !== true) fail('VX_INTEROP_RELEASE_CONTRACT_MISSING', `P7 rule '${rule}' drifted.`);

const phase = delivery.phases?.find((entry) => entry.id === 'P7');
if (!phase) fail('VX_INTEROP_RELEASE_CONTRACT_MISSING', 'P7 delivery evidence is missing.');
for (const key of ['implementation', 'tests', 'docs', 'appsDocs', 'examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_INTEROP_RELEASE_CONTRACT_MISSING', `P7.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) {
  fail('VX_INTEROP_RELEASE_CONTRACT_MISSING', 'P7 must explicitly defer the final common DevTools panel to Phase 14.');
}

const concrete = /\b(?:react|vue|svelte)\b/i;
const interopFiles = [
  'packages/interop/src/adapter.ts','packages/interop/src/browser.ts','packages/interop/src/contracts.ts','packages/interop/src/external-framework-state.ts',
  'packages/interop/src/external.ts','packages/interop/src/framework.ts','packages/interop/src/index.ts','packages/interop/src/node.ts',
  'packages/interop/src/optional-library-registry.ts','packages/interop/src/resolver.ts','packages/interop/src/runtime.ts','packages/interop/src/types.ts',
  'packages/interop/test/interop.test.ts','packages/interop/README.md','packages/interop/package.json'
];
for (const path of interopFiles) {
  const text = readFileSync(resolve(root, path), 'utf8');
  if (concrete.test(text)) fail('VX_INTEROP_NEUTRALITY_BROKEN', `${path} contains a concrete external framework identity.`);
}

const external = readFileSync(resolve(root, 'packages/interop/src/external.ts'), 'utf8');
if (/FRAMEWORK_BY_EXTENSION|detectExternalFramework|\.tsx|\.jsx|\.vue|\.svelte/.test(external)) {
  fail('VX_INTEROP_SOURCE_AUTODETECTION_REMAINS', 'packages/interop/src/external.ts still performs source-extension framework autodetection.');
}
const framework = readFileSync(resolve(root, 'packages/interop/src/framework.ts'), 'utf8');
if (!framework.includes('readonly framework: string') || /'[^']+'\s*\|\s*'[^']+'/.test(framework)) {
  fail('VX_INTEROP_CLOSED_FRAMEWORK_UNION_REMAINS', 'Interop framework lifecycle contract is not opaque/neutral.');
}
const types = readFileSync(resolve(root, 'packages/types/src/component-ir.ts'), 'utf8');
if (!types.includes('export type ExternalFrameworkId = string') || concrete.test(types)) {
  fail('VX_INTEROP_NEUTRALITY_BROKEN', 'Shared external component identity is not opaque.');
}
const runtime = readFileSync(resolve(root, 'packages/runtime/src/external-islands.ts'), 'utf8');
if (!runtime.includes('framework: string') || !runtime.includes('validExternalAdapterIdentity') || concrete.test(runtime)) {
  fail('VX_INTEROP_RUNTIME_IDENTITY_NOT_NEUTRAL', 'Runtime external-island identity validation is still concrete-framework aware.');
}
const devtools = readFileSync(resolve(root, 'packages/devtools/src/protocol.ts'), 'utf8');
if (!devtools.includes('framework: string') || concrete.test(devtools)) {
  fail('VX_INTEROP_NEUTRALITY_BROKEN', 'DevTools external identity transport still contains a closed concrete framework set.');
}
const compiler = readFileSync(resolve(root, 'packages/compiler/src/components/resolver.ts'), 'utf8');
const phase8Delivered = delivery.phases?.some((entry) => entry.id === 'P8');
if (phase8Delivered) {
  if (/\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i.test(compiler)) fail('VX_INTEROP_PHASE_BOUNDARY_BROKEN', 'Delivered P8 requires the compiler selector to be neutral.');
} else {
  for (const token of ["return 'react'", "return 'vue'", "return 'svelte'"]) if (!compiler.includes(token)) fail('VX_INTEROP_PHASE_BOUNDARY_BROKEN', `P7 must not perform P8 compiler cleanup (${token}).`);
}
const bundler = readFileSync(resolve(root, 'packages/bundler/src/interop.ts'), 'utf8');
for (const token of ['usage.react', 'usage.vue', 'usage.svelte']) { if (delivery.phases?.some((entry) => entry.id === 'P9')) { if (bundler.includes(token)) fail('VX_INTEROP_PHASE_BOUNDARY_BROKEN', `Delivered P9 must retire ${token}.`); } else if (!bundler.includes(token)) fail('VX_INTEROP_PHASE_BOUNDARY_BROKEN', `P7 must not perform P9 bundler cleanup (${token}).`); }

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_INTEROP_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase7')) fail('VX_INTEROP_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P7.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase7')) fail('VX_INTEROP_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P7.');

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase7.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) { process.stderr.write(tests.stderr || ''); process.stdout.write(tests.stdout || ''); fail('VX_INTEROP_TEST_FAILURE', 'P7 behavior suite failed.'); }
console.log('VX Official Optional Libraries P7 verified: packages/interop and shared external identity are neutral while compiler/bundler legacy selectors remain reserved for P8/P9.');
