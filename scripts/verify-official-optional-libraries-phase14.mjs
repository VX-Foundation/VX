import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase14-devtools-external-framework-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
function readJson(path) { if (!existsSync(path)) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`); return JSON.parse(readFileSync(path, 'utf8')); }
function requirePath(path) { if (!existsSync(resolve(root, path))) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `Required P14 evidence is missing: ${path}`); }

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P14' || evidence.contract !== 'ExternalFrameworkDevTools' || evidence.protocolVersion !== 1) {
  fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', 'P14 evidence identity or protocol version drifted.');
}
for (const rule of [
  'pureVXDisplaysNone','activeIntegrationComesFromValidatedMetadata','adapterIdentityIsOpaque','adapterCodeIsNotExecutedForInspection',
  'islandLifecycleUsesCommonRuntimeEvents','serverOnlyLazyHydratedAndMountedAreDistinguished','hydrationCostIsAggregated',
  'externalDiagnosticsUseCommonProtocol','devtoolsDoesNotImportFrameworkInternals'
]) if (evidence.rules?.[rule] !== true) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `P14 rule '${rule}' drifted.`);
const phase15Delivered = delivery.phases?.some((entry) => entry.id === 'P15') === true;
if (evidence.rules?.phase15SecurityHardeningNotImplemented !== !phase15Delivered) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', 'P14 Phase 15 boundary evidence is not monotonic with the delivered phase set.');
for (const field of ['mode','adapterId','integrationVersion','adapterAbiVersion','extensions']) if (!evidence.manifestFields?.includes(field)) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `P14 manifest field '${field}' is missing.`);
for (const status of ['server-only','lazy','scheduled','hydrated','mounted','error','disposed']) if (!evidence.islandStatuses?.includes(status)) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `P14 island status '${status}' is missing.`);

const phase = delivery.phases?.find((entry) => entry.id === 'P14');
if (!phase) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', 'P14 delivery evidence is missing.');
for (const key of ['implementation','tests','docs','appsDocs','examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `P14.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (phase.devtools?.applicable !== true) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', 'P14 must mark DevTools as applicable.');

const protocol = readFileSync(resolve(root, 'packages/devtools/src/protocol.ts'), 'utf8');
const store = readFileSync(resolve(root, 'packages/devtools/src/store.ts'), 'utf8');
const overlay = ['overlay.ts', 'overlay-ui.ts', 'overlay-tabs-data.ts'].map((file) => readFileSync(resolve(root, 'packages/devtools/src', file), 'utf8')).join(' ');
const inspector = readFileSync(resolve(root, 'packages/devtools/src/external-framework.ts'), 'utf8');
const bundler = readFileSync(resolve(root, 'packages/bundler/src/interop.ts'), 'utf8');
const runtime = readFileSync(resolve(root, 'packages/runtime/src/external-islands.ts'), 'utf8');
for (const token of ["'external-framework'", 'externalFramework: readonly DevtoolsEvent[]', "mode: 'none' | 'active'"]) if (!protocol.includes(token)) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `DevTools protocol is missing '${token}'.`);
if (!store.includes("event.category === 'external-framework'")) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', 'DevTools store does not retain the External Framework timeline.');
if (!overlay.includes("id: 'external-framework', label: 'External") || !overlay.includes("section('External Framework")) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', 'External Framework tab is missing.');
for (const token of ['integrationVersion','adapterAbiVersion','server-only','hydrated','mounted','diagnostics']) if (!inspector.includes(token)) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `External Framework inspector is missing '${token}'.`);
const helperStart = bundler.indexOf('export function describeExternalFrameworkForDevtools');
const helperEnd = bundler.indexOf('/** Resolves only external components', helperStart);
if (helperStart < 0 || helperEnd <= helperStart) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', 'Metadata-only External Framework manifest helper is missing.');
const helper = bundler.slice(helperStart, helperEnd);
if (/(?:await import|importProjectModule|createExternalFrameworkVitePlugin)/.test(helper)) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', 'DevTools integration metadata must not execute adapter code.');
for (const token of ["'external-framework', 'register'", "status: 'mounted'", 'VX_EXTERNAL_ISLAND_ACTIVATION_FAILED']) if (!runtime.includes(token)) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `Runtime External Framework telemetry is missing '${token}'.`);

const forbidden = /@vx-foundation\/(?:react|vue|svelte)/;
for (const path of ['packages/devtools/src/external-framework.ts','packages/devtools/src/overlay.ts','packages/runtime/src/devtools.ts']) {
  if (forbidden.test(readFileSync(resolve(root, path), 'utf8'))) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `${path} imports a concrete optional integration.`);
}

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase14')) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P14.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase14')) fail('VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P14.');

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase14.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) { process.stderr.write(tests.stderr || ''); process.stdout.write(tests.stdout || ''); fail('VX_EXTERNAL_DEVTOOLS_PHASE14_TEST_FAILURE', 'P14 behavior suite failed.'); }
console.log('VX Official Optional Libraries P14 verified: DevTools reports neutral integration metadata, External Island states, hydration cost, and common diagnostics without framework internals.');
