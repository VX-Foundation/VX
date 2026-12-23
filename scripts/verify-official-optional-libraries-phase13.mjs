import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase13-ssr-islands-hydration-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
function readJson(path) { if (!existsSync(path)) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`); return JSON.parse(readFileSync(path, 'utf8')); }
function requirePath(path) { if (!existsSync(resolve(root, path))) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `Required P13 evidence is missing: ${path}`); }

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P13' || evidence.contract !== 'ExternalFrameworkSSRIslandsHydration' || evidence.boundaryVersion !== 1) {
  fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', 'P13 evidence identity or boundary version drifted.');
}
for (const rule of [
  'vxOwnsRoutingAndGlobalLifecycle','vxOwnsIslandRegistrationAndScheduling','vxOwnsSerializationBoundary','vxOwnsHydrationStrategy',
  'optionalLibrariesOwnOnlyBoundaryRendering','externalSSRReturnsInnerHTMLOnly','serverRenderedDOMIsPreservedForHydration',
  'hydrationUsesNativeAdapterHydrationPath','serverOnlyStrategyDoesNotRegisterClientHydration','hostOwnershipIsValidatedBeforeActivation',
  'phase14DevtoolsNotImplemented'
]) if (evidence.rules?.[rule] !== true) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `P13 rule '${rule}' drifted.`);
for (const [key, value] of Object.entries({ clientFactory:'createExternalIsland', clientMount:'mountExternal', serverRender:'renderExternal' })) {
  if (evidence.standardEntrypoints?.[key] !== value) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `P13 standard entrypoint '${key}' drifted.`);
}
for (const code of ['VX_EXTERNAL_ISLAND_HOST_MISMATCH','VX_EXTERNAL_HYDRATION_BOUNDARY_INVALID','VX_EXTERNAL_SSR_RESULT_INVALID']) {
  if (!evidence.diagnostics?.includes(code)) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `P13 diagnostic '${code}' is missing.`);
}

const phase = delivery.phases?.find((entry) => entry.id === 'P13');
if (!phase) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', 'P13 delivery evidence is missing.');
for (const key of ['implementation','tests','docs','appsDocs','examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `P13.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) {
  fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', 'P13 must defer the dedicated External Framework DevTools inspector to Phase 14.');
}

const externalContract = readFileSync(resolve(root, 'packages/interop/src/external.ts'), 'utf8');
for (const token of ['EXTERNAL_ISLAND_BOUNDARY_VERSION = 1','assertExternalIslandHost','VX_EXTERNAL_ISLAND_HOST_MISMATCH','VX_EXTERNAL_HYDRATION_BOUNDARY_INVALID']) {
  if (!externalContract.includes(token)) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `P13 common boundary is missing '${token}'.`);
}
const hydration = readFileSync(resolve(root, 'packages/runtime/src/external-islands.ts'), 'utf8');
const start = hydration.indexOf('export function activateExternalHydrationIsland');
const end = hydration.indexOf('\nfunction assertExternalModule', start);
const activation = hydration.slice(start, end);
if (activation.includes('replaceChildren(')) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', 'P13 SSR hydration still deletes server DOM.');
if (!activation.includes("{ hydrate: true }")) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', 'P13 SSR hydration does not request the adapter hydration path.');

const serverRuntime = readFileSync(resolve(root, 'packages/runtime/src/server-platform/render.ts'), 'utf8');
const serverMarkup = readFileSync(resolve(root, 'packages/runtime/src/server-platform/render-markup.ts'), 'utf8');
const serverLifecycle = `${serverRuntime}\n${serverMarkup}`;
for (const token of ['export function renderExternalIsland','assertExternalSerializable(props)','strategy === \'none\' || context.hydration === \'none\'','return renderIsland(context, moduleId, props, html, strategy)']) {
  if (!serverLifecycle.includes(token)) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `P13 VX-owned server lifecycle is missing '${token}'.`);
}
const bundler = readFileSync(resolve(root, 'packages/bundler/src/interop.ts'), 'utf8');
for (const token of ["target: 'client' | 'server'",'/server`','renderExternal as __vxRenderExternalComponent','VX_EXTERNAL_SSR_RESULT_INVALID']) {
  if (!bundler.includes(token)) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `P13 target-specific wrapper is missing '${token}'.`);
}

const forbidden = /@vx-foundation\/(?:router|runtime|server|core|bundler|render(?:-fabric)?)(?:\/|['"])/;
for (const name of ['react','vue','svelte']) {
  for (const file of ['adapter.ts','client.ts','server.ts','ssr-runtime.ts']) {
    const text = readFileSync(resolve(root, `packages/${name}/src/${file}`), 'utf8');
    if (forbidden.test(text)) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `${name}/${file} attempts to import a VX global lifecycle owner.`);
  }
  if (!readFileSync(resolve(root, `packages/${name}/src/client.ts`), 'utf8').includes('as mountExternal')) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `${name} client lacks standardized mountExternal.`);
  if (!readFileSync(resolve(root, `packages/${name}/src/server.ts`), 'utf8').includes('as renderExternal')) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `${name} server lacks standardized renderExternal.`);
}

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase13')) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P13.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase13')) fail('VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P13.');

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase13.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) { process.stderr.write(tests.stderr || ''); process.stdout.write(tests.stdout || ''); fail('VX_EXTERNAL_LIFECYCLE_PHASE13_TEST_FAILURE', 'P13 behavior suite failed.'); }
console.log('VX Official Optional Libraries P13 verified: VX owns SSR/island registration, serialization, scheduling and teardown while optional libraries own only framework-local render/hydrate/mount/update/unmount below the boundary.');
