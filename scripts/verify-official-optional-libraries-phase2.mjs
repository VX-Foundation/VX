import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase2-registry-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');

function fail(code, message) {
  console.error(`${code}: ${message}`);
  process.exitCode = 1;
  throw new Error(message);
}

function readJson(path, code = 'VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING') {
  if (!existsSync(path)) fail(code, `Missing required file: ${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

function requirePath(path) {
  if (!existsSync(resolve(root, path))) fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', `Required Phase 2 evidence is missing: ${path}`);
}

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (
  evidence.version !== 1 ||
  evidence.phase !== 'P2' ||
  evidence.metadataSchemaVersion !== 1 ||
  evidence.authority !== 'vx-foundation' ||
  evidence.registry !== 'OfficialOptionalLibraryRegistry'
) {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', 'Phase 2 registry evidence identity drifted.');
}
if (JSON.stringify(evidence.libraryKinds) !== JSON.stringify(['capability', 'external-framework'])) {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', 'Phase 2 optional-library kind vocabulary drifted.');
}
for (const [rule, expected] of Object.entries({
  metadataSchemaMustMatchExactly: true,
  authorityMustMatchExactly: true,
  metadataIdMustMatchPackageName: true,
  vxCompatibilityWindowRequired: true,
  externalFrameworkRequiresAdapterMetadata: true,
  adapterAbiMustMatchExactly: true,
  adapterEntrypointMustBeExported: true,
  duplicateRegistrationRejected: true,
  registryDescriptorsImmutable: true,
  concreteFrameworkNamesForbiddenInRegistry: true,
  multipleExternalFrameworkRecordsAllowedUntilP3: true
})) {
  if (evidence.rules?.[rule] !== expected) fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', `Phase 2 rule '${rule}' drifted.`);
}
if (
  evidence.discovery?.metadataPath !== 'package.json#vx.optionalLibrary' ||
  evidence.discovery?.sourceExtensionAutodetection !== false ||
  evidence.discovery?.executesPackageCodeDuringDiscovery !== false ||
  evidence.discovery?.requiresInstalledPackage !== true ||
  evidence.discovery?.requiresOfficialScope !== '@vx-foundation/'
) {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', 'Phase 2 discovery contract drifted away from explicit installed-package metadata.');
}

const phase = delivery.phases?.find((entry) => entry.id === 'P2');
if (!phase) fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', 'P2 delivery evidence is missing.');
for (const key of ['implementation', 'tests', 'docs', 'appsDocs', 'examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', `P2.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (!Array.isArray(phase.diagnostics) || phase.diagnostics.length < 12) {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', 'P2 diagnostics evidence is incomplete.');
}
if (phase.devtools?.applicable !== false || typeof phase.devtools?.reason !== 'string' || phase.devtools.reason.length < 80) {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', 'P2 must explicitly record why runtime DevTools implementation is not yet applicable.');
}

const interopManifest = readJson(resolve(root, 'packages/interop/package.json'));
const coreManifest = readJson(resolve(root, 'packages/core/package.json'));
const pwaManifest = readJson(resolve(root, 'packages/pwa/package.json'));
if (interopManifest.exports?.['./optional-library-registry']?.import !== './dist/optional-library-registry.js') {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', '@vx-foundation/interop must publish ./optional-library-registry.');
}
if (coreManifest.exports?.['./optional-library-registry']?.import !== './dist/optional-library-registry.js') {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', '@vx-foundation/core must publish ./optional-library-registry.');
}
const pwaMetadata = pwaManifest.vx?.optionalLibrary;
if (
  pwaMetadata?.schemaVersion !== 1 ||
  pwaMetadata?.authority !== 'vx-foundation' ||
  pwaMetadata?.official !== true ||
  pwaMetadata?.id !== '@vx-foundation/pwa' ||
  pwaMetadata?.kind !== 'capability'
) {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', '@vx-foundation/pwa must be the first real package carrying valid Official Optional Library metadata.');
}
if (pwaMetadata?.adapter !== undefined) {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', '@vx-foundation/pwa is a capability library and must not masquerade as an external-framework adapter.');
}

const registrySource = readFileSync(resolve(root, 'packages/interop/src/optional-library-registry.ts'), 'utf8');
const coreSource = readFileSync(resolve(root, 'packages/core/src/optional-library-registry.ts'), 'utf8');
for (const token of [
  'OFFICIAL_OPTIONAL_LIBRARY_METADATA_SCHEMA_VERSION',
  'OfficialOptionalLibraryRegistry',
  'discoverInstalledOfficialOptionalLibraries',
  'loadInstalledOfficialOptionalLibrary',
  'validateOfficialOptionalLibraryPackageManifest'
]) {
  if (!registrySource.includes(token)) fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', `Registry implementation is missing '${token}'.`);
  if (!coreSource.includes(token)) fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', `Core-facing registry export is missing '${token}'.`);
}
const lowerRegistry = registrySource.toLowerCase();
for (const forbidden of ['react', 'vue', 'svelte', 'readdirsync', 'glob(', 'walkdir']) {
  if (lowerRegistry.includes(forbidden)) fail('VX_OPTIONAL_LIBRARY_REGISTRY_AUTODETECTION_FORBIDDEN', `Registry contains forbidden framework/source-scan coupling '${forbidden}'.`);
}
for (const diagnostic of phase.diagnostics) {
  if (!registrySource.includes(diagnostic)) fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', `Registry implementation does not contain governed diagnostic '${diagnostic}'.`);
}

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) {
  if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
}
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase2')) {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P2.');
}
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase2')) {
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P2.');
}

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase2.test.mjs'], {
  cwd: root,
  encoding: 'utf8'
});
if (tests.status !== 0) {
  process.stderr.write(tests.stderr || '');
  process.stdout.write(tests.stdout || '');
  fail('VX_OPTIONAL_LIBRARY_REGISTRY_TEST_FAILURE', 'Phase 2 behavior suite failed.');
}

console.log(`VX Official Optional Libraries P2 verified: metadata schema ${evidence.metadataSchemaVersion}, ${evidence.libraryKinds.length} library kinds, installed-manifest discovery and fail-closed registry intact.`);
