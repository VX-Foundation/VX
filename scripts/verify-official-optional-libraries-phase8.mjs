import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase8-compiler-source-ownership-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
function readJson(path) { if (!existsSync(path)) fail('VX_COMPILER_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`); return JSON.parse(readFileSync(path, 'utf8')); }
function requirePath(path) { if (!existsSync(resolve(root, path))) fail('VX_COMPILER_RELEASE_CONTRACT_MISSING', `Required P8 evidence is missing: ${path}`); }
function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(resolve(root, dir))) {
    const relative = join(dir, name);
    const stats = statSync(resolve(root, relative));
    if (stats.isDirectory()) out.push(...sourceFiles(relative));
    else if (name.endsWith('.ts')) out.push(relative);
  }
  return out;
}

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P8' || evidence.contract !== 'RegistryDrivenCompilerSourceOwnership' || evidence.adapterAbiVersion !== 1) {
  fail('VX_COMPILER_RELEASE_CONTRACT_MISSING', 'P8 compiler source ownership evidence identity drifted.');
}
for (const rule of [
  'compilerContainsNoConcreteFrameworkIdentity','compilerContainsNoConcreteExternalSourceExtensionCatalog','sourceOwnershipComesFromOfficialOptionalLibraryMetadata',
  'sourceOwnershipDiscoveryDoesNotExecuteAdapterCode','pureVXHasNoExternalSourceOwner','unownedExternalSourceFailsClosed','activeAdapterOwnsOnlyDeclaredExtensions',
  'externalFrameworkConflictPropagatesFromPhase3','bundlerUsageSelectorsRemainUntilP9','vxSourceExtensionCannotBeClaimedByAdapter'
]) if (evidence.rules?.[rule] !== true) fail('VX_COMPILER_RELEASE_CONTRACT_MISSING', `P8 rule '${rule}' drifted.`);

const phase = delivery.phases?.find((entry) => entry.id === 'P8');
if (!phase) fail('VX_COMPILER_RELEASE_CONTRACT_MISSING', 'P8 delivery evidence is missing.');
for (const key of ['implementation','tests','docs','appsDocs','examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_COMPILER_RELEASE_CONTRACT_MISSING', `P8.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 100) {
  fail('VX_COMPILER_RELEASE_CONTRACT_MISSING', 'P8 must explicitly defer the final External Framework DevTools surface to Phase 14.');
}

const forbidden = /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i;
for (const path of sourceFiles('packages/compiler/src')) {
  if (forbidden.test(readFileSync(resolve(root, path), 'utf8'))) fail('VX_COMPILER_EXTERNAL_AUTODETECTION_REMAINS', `${path} still contains concrete external framework knowledge.`);
}
const resolver = readFileSync(resolve(root, 'packages/compiler/src/components/resolver.ts'), 'utf8');
const phase12Delivered = delivery.phases?.some((entry) => entry.id === 'P12');
for (const token of ['discoverExternalFrameworkSourceOwnership','externalSourceOwnedBy']) {
  if (!resolver.includes(token)) fail('VX_COMPILER_SOURCE_OWNERSHIP_BROKEN', `Compiler resolver is missing '${token}'.`);
}
const diagnosticToken = phase12Delivered ? 'externalFrameworkImportDiagnostic' : 'externalFrameworkNotEnabledDiagnostic';
if (!resolver.includes(diagnosticToken)) fail('VX_COMPILER_SOURCE_OWNERSHIP_BROKEN', `Compiler resolver is missing '${diagnosticToken}'.`);
const sourceContract = readFileSync(resolve(root, 'packages/compiler/src/components/external-source-contract.ts'), 'utf8');
if (!sourceContract.includes('VX_EXTERNAL_FRAMEWORK_NOT_ENABLED')) fail('VX_COMPILER_SOURCE_OWNERSHIP_BROKEN', 'Compiler source contract is missing VX_EXTERNAL_FRAMEWORK_NOT_ENABLED.');
const ownership = readFileSync(resolve(root, 'packages/compiler/src/components/external-source-ownership.ts'), 'utf8');
for (const token of ['discoverExternalFrameworkApplicationState','metadata.adapter?.extensions']) {
  if (!ownership.includes(token)) fail('VX_COMPILER_SOURCE_OWNERSHIP_BROKEN', `Compiler metadata routing is missing '${token}'.`);
}
if (/import\s*\(/.test(ownership)) fail('VX_COMPILER_SOURCE_OWNERSHIP_BROKEN', 'Compiler source ownership discovery must not execute the adapter entrypoint.');

const registry = readFileSync(resolve(root, 'packages/interop/src/optional-library-registry.ts'), 'utf8');
for (const token of ['readonly extensions?: readonly string[]','VX_OPTIONAL_LIBRARY_ADAPTER_EXTENSIONS_INVALID',"extensions.includes('.vx')"]) {
  if (!registry.includes(token)) fail('VX_COMPILER_SOURCE_OWNERSHIP_BROKEN', `Registry source ownership metadata is missing '${token}'.`);
}
for (const name of ['react','vue','svelte']) {
  const manifest = readJson(resolve(root, `packages/${name}/package.json`));
  if (!Array.isArray(manifest.vx?.optionalLibrary?.adapter?.extensions) || manifest.vx.optionalLibrary.adapter.extensions.length === 0) {
    fail('VX_COMPILER_SOURCE_OWNERSHIP_BROKEN', `@vx-foundation/${name} does not declare adapter.extensions metadata.`);
  }
}
const virtual = readFileSync(resolve(root, 'packages/compiler/src/typecheck/virtual-ts.ts'), 'utf8');
if (!virtual.includes("importedContracts?.get(statement.source)?.kind === 'interop'") || forbidden.test(virtual)) {
  fail('VX_COMPILER_EXTERNAL_AUTODETECTION_REMAINS', 'virtual-ts still infers external imports from concrete source extensions.');
}
const bundler = readFileSync(resolve(root, 'packages/bundler/src/interop.ts'), 'utf8');
for (const token of ['usage.react','usage.vue','usage.svelte']) { if (delivery.phases?.some((entry) => entry.id === 'P9')) { if (bundler.includes(token)) fail('VX_COMPILER_PHASE_BOUNDARY_BROKEN', `Delivered P9 must retire '${token}'.`); } else if (!bundler.includes(token)) fail('VX_COMPILER_PHASE_BOUNDARY_BROKEN', `P8 must preserve the P9 bundler selector '${token}'.`); }

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_COMPILER_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase8')) fail('VX_COMPILER_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P8.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase8')) fail('VX_COMPILER_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P8.');

const tests = spawnSync(process.execPath, ['--test','tests/architecture/official-optional-libraries-phase8.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) { process.stderr.write(tests.stderr || ''); process.stdout.write(tests.stdout || ''); fail('VX_COMPILER_PHASE8_TEST_FAILURE', 'P8 behavior suite failed.'); }
console.log('VX Official Optional Libraries P8 verified: compiler source ownership is registry-driven, metadata-only and fail-closed while P9 bundler selectors remain deferred.');
