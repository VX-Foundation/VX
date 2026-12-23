import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase9-bundler-adapter-pipeline-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
function readJson(path) { if (!existsSync(path)) fail('VX_BUNDLER_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`); return JSON.parse(readFileSync(path, 'utf8')); }
function requirePath(path) { if (!existsSync(resolve(root, path))) fail('VX_BUNDLER_RELEASE_CONTRACT_MISSING', `Required P9 evidence is missing: ${path}`); }
function sourceFiles(dir) { const out=[]; for (const name of readdirSync(resolve(root,dir))) { const relative=join(dir,name); const stats=statSync(resolve(root,relative)); if (stats.isDirectory()) out.push(...sourceFiles(relative)); else if (name.endsWith('.ts')) out.push(relative); } return out; }

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P9' || evidence.contract !== 'RegistryDrivenBundlerAdapterPipeline' || evidence.adapterAbiVersion !== 1) fail('VX_BUNDLER_RELEASE_CONTRACT_MISSING', 'P9 evidence identity drifted.');
for (const rule of ['bundlerContainsNoConcreteFrameworkIdentity','bundlerContainsNoConcreteFrameworkUsageSelectors','toolchainSelectionUsesOpaqueAdapterIdentity','pureVXLoadsNoExternalFrameworkToolchain','unreachableExternalSourcesLoadNoToolchain','clientWrapperUsesStandardExternalIslandFactory','viteToolchainUsesStandardExternalFrameworkFactory','optionalLibrariesOwnConcreteToolchains','compilerPhase8RemainsRegistryDriven','dependencyIsolationRemainsPhase10']) if (evidence.rules?.[rule] !== true) fail('VX_BUNDLER_RELEASE_CONTRACT_MISSING', `P9 rule '${rule}' drifted.`);
const phase = delivery.phases?.find((entry) => entry.id === 'P9');
if (!phase) fail('VX_BUNDLER_RELEASE_CONTRACT_MISSING', 'P9 delivery evidence is missing.');
for (const key of ['implementation','tests','docs','appsDocs','examples']) { if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_BUNDLER_RELEASE_CONTRACT_MISSING', `P9.${key} must contain evidence paths.`); for (const path of phase[key]) requirePath(path); }
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) fail('VX_BUNDLER_RELEASE_CONTRACT_MISSING', 'P9 must defer the final External Framework DevTools surface to Phase 14.');

const forbidden = /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte|@vitejs\/plugin-react|@vitejs\/plugin-vue|@sveltejs\/vite-plugin-svelte/i;
for (const path of sourceFiles('packages/bundler/src')) if (forbidden.test(readFileSync(resolve(root,path),'utf8'))) fail('VX_BUNDLER_EXTERNAL_AUTODETECTION_REMAINS', `${path} contains concrete external-framework knowledge.`);
const interop = readFileSync(resolve(root,'packages/bundler/src/interop.ts'),'utf8');
for (const token of ['usage.react','usage.vue','usage.svelte']) if (interop.includes(token)) fail('VX_BUNDLER_EXTERNAL_AUTODETECTION_REMAINS', `Legacy bundler selector remains: ${token}`);
for (const token of ['discoverExternalFrameworkApplicationState','`${host.adapter.id}/vite`','createExternalFrameworkVitePlugin','`${descriptor.framework}/client`','createExternalIsland']) if (!interop.includes(token)) fail('VX_BUNDLER_ADAPTER_PIPELINE_BROKEN', `Neutral bundler pipeline is missing '${token}'.`);
if (!interop.includes('if (descriptors.length === 0) return Object.freeze([])')) fail('VX_BUNDLER_ADAPTER_PIPELINE_BROKEN', 'Pure/no-reachable-external graph must load zero toolchains.');
const plugin = readFileSync(resolve(root,'packages/bundler/src/plugin.ts'),'utf8');
if (plugin.includes('isExternalFrameworkSource')) fail('VX_BUNDLER_EXTERNAL_AUTODETECTION_REMAINS', 'HMR still rediscoveres external source ownership outside the compiler graph.');
for (const name of ['react','vue','svelte']) {
  const client = readFileSync(resolve(root,`packages/${name}/src/client.ts`),'utf8');
  const vite = readFileSync(resolve(root,`packages/${name}/src/vite.ts`),'utf8');
  if (!client.includes('createExternalIsland')) fail('VX_BUNDLER_ADAPTER_PIPELINE_BROKEN', `@vx-foundation/${name}/client lacks createExternalIsland.`);
  if (!vite.includes('createExternalFrameworkVitePlugin')) fail('VX_BUNDLER_ADAPTER_PIPELINE_BROKEN', `@vx-foundation/${name}/vite lacks createExternalFrameworkVitePlugin.`);
}
const rootManifest = readJson(resolve(root,'package.json'));
for (const script of phase.releaseGate ?? []) if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_BUNDLER_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase9')) fail('VX_BUNDLER_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P9.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase9')) fail('VX_BUNDLER_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P9.');
const tests = spawnSync(process.execPath,['--test','tests/architecture/official-optional-libraries-phase9.test.mjs'],{cwd:root,encoding:'utf8'});
if (tests.status !== 0) { process.stderr.write(tests.stderr||''); process.stdout.write(tests.stdout||''); fail('VX_BUNDLER_PHASE9_TEST_FAILURE','P9 behavior suite failed.'); }
console.log('VX Official Optional Libraries P9 verified: bundler selection is adapter-identity driven, Pure VX loads no external toolchain, and concrete selectors are gone.');
