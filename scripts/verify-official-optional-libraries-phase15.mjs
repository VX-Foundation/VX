import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const evidencePath = resolve(root, 'quality/official-optional-libraries/phase15-security-isolation-contract.json');
const deliveryPath = resolve(root, 'quality/official-optional-libraries/phase-delivery-contract.json');
function fail(code, message) { console.error(`${code}: ${message}`); process.exitCode = 1; throw new Error(message); }
function readJson(path) { if (!existsSync(path)) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `Missing required file: ${path}`); return JSON.parse(readFileSync(path, 'utf8')); }
function requirePath(path) { if (!existsSync(resolve(root, path))) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `Required P15 evidence is missing: ${path}`); }

const evidence = readJson(evidencePath);
const delivery = readJson(deliveryPath);
if (evidence.version !== 1 || evidence.phase !== 'P15' || evidence.contract !== 'ExternalFrameworkSecurityIsolation' || evidence.securityPolicyVersion !== 1 || evidence.profile !== 'restricted-v1') {
  fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', 'P15 evidence identity/security version drifted.');
}
for (const rule of [
  'securityMetadataRequired','privilegedHostCapabilitiesAreEmpty','adapterInvocationUsesLeastCapability','adapterPayloadsAreDeeplyHardened',
  'requestAndResultBudgetsAreEnforced','adapterTimeoutIsEnforced','packageOwnedRuntimeIsScannedBeforeToolingImport','directPrivilegedNodeImportsAreDenied',
  'directProcessEnvironmentAccessIsDenied','directNetworkAccessIsDenied','vxHostAndCompilerInternalsAreDenied','standardEntrypointsMustBePackageLocal',
  'resolvedEntrypointsMustRemainInsidePackageRoot','metadataInspectionDoesNotExecuteAdapter','phase16CompatibilityMatrixNotImplemented'
]) if (evidence.rules?.[rule] !== true) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `P15 rule '${rule}' drifted.`);
for (const capability of ['filesystem','process','environment','child-process','network','compiler-internals']) if (!evidence.privilegedHostCapabilities?.includes(capability)) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `P15 privileged capability '${capability}' missing from governed vocabulary.`);
for (const entrypoint of ['./adapter','./client','./server','./vite']) if (!evidence.standardEntrypoints?.includes(entrypoint)) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `P15 standard entrypoint '${entrypoint}' missing.`);

const phase = delivery.phases?.find((entry) => entry.id === 'P15');
if (!phase) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', 'P15 delivery evidence is missing.');
for (const key of ['implementation','tests','docs','appsDocs','examples']) {
  if (!Array.isArray(phase[key]) || (phase[key].length === 0 && key !== 'appsDocs')) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `P15.${key} must contain evidence paths.`);
  for (const path of phase[key]) requirePath(path);
}
if (phase.devtools?.applicable !== true || phase.devtools?.frameworkInternals !== false) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', 'P15 DevTools applicability must use the neutral common diagnostic surface.');

for (const name of ['react','vue','svelte']) {
  const manifest = readJson(resolve(root, `packages/${name}/package.json`));
  const security = manifest.vx?.optionalLibrary?.adapter?.security;
  if (security?.policyVersion !== 1 || security?.profile !== 'restricted-v1' || !Array.isArray(security?.privilegedHostCapabilities) || security.privilegedHostCapabilities.length !== 0) {
    fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `@vx-foundation/${name} does not declare the restricted-v1 empty-host-capability contract.`);
  }
  for (const subpath of ['./adapter','./client','./server','./vite']) if (!manifest.exports?.[subpath]) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `@vx-foundation/${name} is missing standard export '${subpath}'.`);
}

const adapter = readFileSync(resolve(root, 'packages/interop/src/adapter.ts'), 'utf8');
for (const token of ['EXTERNAL_ADAPTER_SECURITY_POLICY_VERSION','DEFAULT_EXTERNAL_ADAPTER_SECURITY_POLICY','privilegedHostCapabilities','VX_EXTERNAL_ADAPTER_PRIVILEGED_HOST_ACCESS_DENIED','VX_EXTERNAL_ADAPTER_BUDGET_EXCEEDED','VX_EXTERNAL_ADAPTER_TIMEOUT','grantedCapabilities: Object.freeze([capability])']) if (!adapter.includes(token)) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `Adapter security boundary is missing '${token}'.`);
const registry = readFileSync(resolve(root, 'packages/interop/src/optional-library-registry.ts'), 'utf8');
for (const token of ['OfficialOptionalLibrarySecurityMetadata','restricted-v1','VX_OPTIONAL_LIBRARY_ENTRYPOINT_ESCAPE','assertOfficialOptionalLibraryResolvedEntrypoint']) if (!registry.includes(token)) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `Optional-library registry security is missing '${token}'.`);
const security = readFileSync(resolve(root, 'packages/interop/src/optional-library-security.ts'), 'utf8');
for (const token of ['assertInstalledExternalFrameworkPackageSecurity','VX_OPTIONAL_LIBRARY_PRIVILEGED_MODULE_DENIED','VX_OPTIONAL_LIBRARY_COMPILER_INTERNAL_ACCESS_DENIED','VX_OPTIONAL_LIBRARY_NETWORK_ACCESS_DENIED']) if (!security.includes(token)) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `Installed package security scanner is missing '${token}'.`);
const bundler = readFileSync(resolve(root, 'packages/bundler/src/interop.ts'), 'utf8');
for (const token of ['assertInstalledExternalFrameworkPackageSecurity(state.externalFramework)','assertOfficialOptionalLibraryResolvedEntrypoint','VX_EXTERNAL_TOOLCHAIN_SECURITY_VIOLATION','VX_EXTERNAL_TOOLCHAIN_CONFINEMENT_VIOLATION']) if (!bundler.includes(token)) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `Bundler security path is missing '${token}'.`);

const forbidden = [
  /(?:from\s*|import\s*\()\s*['"](?:node:)?(?:fs(?:\/promises)?|child_process|process|worker_threads|vm|module|net|tls|http|https|dgram|dns)['"]/, 
  /\b(?:process\.env|globalThis\.process|eval\s*\(|new\s+Function\s*\()/,
  /@vx-foundation\/(?:compiler|bundler|core|server|runtime|dev-server|tooling|plugins)/,
  /\b(?:fetch\s*\(|XMLHttpRequest\b|WebSocket\s*\()/
];
for (const name of ['react','vue','svelte']) {
  for (const path of files(resolve(root, `packages/${name}/src`))) {
    if (!path.endsWith('.ts')) continue;
    const text = readFileSync(path, 'utf8');
    for (const pattern of forbidden) if (pattern.test(text)) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `${path} violates restricted-v1 with ${pattern}.`);
  }
}

const rootManifest = readJson(resolve(root, 'package.json'));
for (const script of phase.releaseGate ?? []) if (typeof rootManifest.scripts?.[script] !== 'string') fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', `Release gate references missing root script '${script}'.`);
if (!rootManifest.scripts?.['verify:conformance']?.includes('verify:optional-libraries:phase15')) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', 'verify:conformance must include P15.');
if (!rootManifest.scripts?.['release:stable:check']?.includes('verify:optional-libraries:phase15')) fail('VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING', 'release:stable:check must include P15.');

const tests = spawnSync(process.execPath, ['--test', 'tests/architecture/official-optional-libraries-phase15.test.mjs'], { cwd: root, encoding: 'utf8' });
if (tests.status !== 0) { process.stderr.write(tests.stderr || ''); process.stdout.write(tests.stdout || ''); fail('VX_EXTERNAL_SECURITY_PHASE15_TEST_FAILURE', 'P15 behavior suite failed.'); }
console.log('VX Official Optional Libraries P15 verified: restricted-v1 metadata, least-capability hardened adapter calls, package-owned runtime scanning, and package-root entrypoint confinement are enforced.');

function files(directory) {
  const out = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) out.push(...files(path));
    else if (entry.isFile() && statSync(path).isFile()) out.push(path);
  }
  return out;
}
