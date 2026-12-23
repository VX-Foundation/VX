import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  addPackage,
  comparePublicContracts,
  compareSemver,
  createIntegrity,
  createPublicationManifest,
  createPublicContractSnapshot,
  createWorkspaceGraph,
  emptyLockfile,
  readLockfile,
  satisfiesSemver,
  signPackagePayload,
  topologicalWorkspaceOrder,
  validSemverRange,
  verifyLockfileGraph,
  verifyPackageSignature,
  verifyPublicationManifest,
  writeLockfile
} from '../packages/package-system/dist/index.js';
import {
  assertInteropBoundary,
  callback,
  defineInteropModule,
  defineJSClass,
  promiseFrom,
  resolveNpmInteropPackage,
  treeShakeInterop
} from '../packages/interop/dist/index.js';
import {
  discoverPluginCandidates,
  loadIsolatedIntegration,
  PluginHost,
  PluginKernel,
  signPluginManifest,
  snapshotPluginSource
} from '../packages/plugins/dist/index.js';

const root = mkdtempSync(join(tmpdir(), 'vx-phase19-'));
writeFileSync(join(root, 'package.json'), '{"name":"demo","version":"1.0.0"}');

// Package mutation, lockfile, integrity, signatures and semantic versions.
addPackage(root, '@scope/example@1.2.3');
assert.match(readFileSync(join(root, 'package.json'), 'utf8'), /@scope\/example/);
writeLockfile(root, emptyLockfile(root));
const lockfile = readLockfile(root);
assert.equal(lockfile.lockfileVersion, 1);
assert.deepEqual(verifyLockfileGraph(lockfile), { valid: true, issues: [] });
assert.match(createIntegrity('vx'), /^sha512-/);
const packageKeys = generateKeyPairSync('ed25519');
const packageSignature = signPackagePayload('vx', packageKeys.privateKey, 'vx.veellv.tech');
assert.equal(verifyPackageSignature('vx', packageSignature, packageKeys.publicKey), true);
assert.equal(compareSemver('1.0.0-beta.2', '1.0.0'), -1);
assert.equal(validSemverRange('^1.2.3 || ~2.0'), true);
assert.equal(satisfiesSemver('1.8.0', '^1.2.3'), true);
assert.equal(satisfiesSemver('2.0.0', '^1.2.3'), false);
assert.equal(satisfiesSemver('1.2.3-beta.2', '>=1.2.3-beta.1 <1.2.3'), true);

// Public contracts classify compatibility and required semantic-version movement.
const baseMetadata = {
  schema: 'https://vx.veellv.tech/schemas/package/v1', version: 1, name: '@vx-foundation/demo', packageVersion: '1.0.0',
  exports: { '.': './dist/index.js', './feature': './dist/feature.js' }, privateModules: ['./internal/*'],
  publicContracts: { '.': { integrity: 'sha512-base', declarationsIntegrity: 'sha512-types', symbols: ['main'] }, './feature': 'sha512-feature' }
};
const previousContract = createPublicContractSnapshot(baseMetadata);
const nextContract = createPublicContractSnapshot({ ...baseMetadata, packageVersion: '2.0.0', publicContracts: { '.': baseMetadata.publicContracts['.'] } });
const contractComparison = comparePublicContracts(previousContract, nextContract);
assert.equal(contractComparison.compatible, false);
assert.equal(contractComparison.recommendedBump, 'major');
assert.match(contractComparison.changes[0].message, /removed/);

// Recursive workspace globs, exclusions, ordering and cycle detection.
const workspace = join(root, 'workspace');
mkdirSync(join(workspace, 'packages', 'a'), { recursive: true });
mkdirSync(join(workspace, 'packages', 'nested', 'b'), { recursive: true });
mkdirSync(join(workspace, 'packages', 'excluded', 'c'), { recursive: true });
writeFileSync(join(workspace, 'package.json'), JSON.stringify({ name: 'workspace-root', version: '1.0.0', private: true }));
writeFileSync(join(workspace, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/**'\n  - '!packages/excluded/**'\n");
writeFileSync(join(workspace, 'packages', 'a', 'package.json'), JSON.stringify({ name: '@demo/a', version: '1.0.0', dependencies: { '@demo/b': 'workspace:*' } }));
writeFileSync(join(workspace, 'packages', 'nested', 'b', 'package.json'), JSON.stringify({ name: '@demo/b', version: '1.0.0' }));
writeFileSync(join(workspace, 'packages', 'excluded', 'c', 'package.json'), JSON.stringify({ name: '@demo/c', version: '1.0.0' }));
let graph = createWorkspaceGraph(workspace);
assert.deepEqual(graph.packages.map((item) => item.name), ['@demo/a', '@demo/b', 'workspace-root']);
assert.deepEqual(topologicalWorkspaceOrder(graph).map((item) => item.name), ['@demo/b', '@demo/a', 'workspace-root']);
writeFileSync(join(workspace, 'packages', 'nested', 'b', 'package.json'), JSON.stringify({ name: '@demo/b', version: '1.0.0', dependencies: { '@demo/a': 'workspace:*' } }));
graph = createWorkspaceGraph(workspace);
assert.equal(graph.cycles.length, 1);
assert.throws(() => topologicalWorkspaceOrder(graph), /cycles/);

// Reproducible publication manifest detects any staged-file modification.
const publicationRoot = join(root, 'publication');
mkdirSync(publicationRoot, { recursive: true });
writeFileSync(join(publicationRoot, 'package.json'), '{"name":"publication","version":"1.0.0"}');
writeFileSync(join(publicationRoot, 'index.js'), 'export const answer = 42;');
const publication = createPublicationManifest(publicationRoot, 'publication', '1.0.0', { ignore: ['vx.publication.json', 'vx.signature.json'] });
writeFileSync(join(publicationRoot, 'vx.publication.json'), JSON.stringify(publication));
assert.equal(verifyPublicationManifest(publicationRoot, publication), true);
writeFileSync(join(publicationRoot, 'index.js'), 'export const answer = 43;');
assert.equal(verifyPublicationManifest(publicationRoot, publication), false);

// JavaScript/TypeScript FFI, cancellation, tree shaking and environment boundaries.
assert.throws(() => assertInteropBoundary('client', 'node', 'node:fs'), /server-only/);
const contract = defineInteropModule({ module: 'demo', environment: 'universal', sideEffects: false, exports: [
  { module: 'demo', exportName: 'used', kind: 'function', environment: 'universal', pure: true },
  { module: 'demo', exportName: 'unused', kind: 'function', environment: 'universal', pure: true }
] });
assert.deepEqual(treeShakeInterop(contract, new Set(['used'])).exports.map((entry) => entry.exportName), ['used']);
class Counter { constructor(value) { this.value = value; } }
assert.equal(defineJSClass('demo', 'Counter', Counter).construct(7).value, 7);
const once = callback((value) => value * 2, { once: true });
assert.equal(once(4), 8);
assert.throws(() => once(4), /after disposal/);
const aborted = new AbortController();
aborted.abort('cancelled');
await assert.rejects(() => promiseFrom(Promise.resolve(1), aborted.signal), /cancelled/);

// npm resolver honors browser/import conditions, never silently selecting require.
const interopPackage = join(root, 'node_modules', 'demo-interop');
mkdirSync(join(interopPackage, 'dist', 'features'), { recursive: true });
writeFileSync(join(interopPackage, 'package.json'), JSON.stringify({
  name: 'demo-interop', version: '1.2.3', type: 'module', sideEffects: ['./dist/side-effect.js'],
  exports: {
    '.': { types: './dist/index.d.ts', browser: './dist/browser.js', import: './dist/import.js', require: './dist/require.cjs' },
    './features/*': { types: './dist/features/*.d.ts', import: './dist/features/*.js' }
  },
  vx: { interop: { environment: 'universal' } }
}));
for (const [name, source] of Object.entries({
  'browser.js': 'export const target = "browser";', 'import.js': 'export const target = "import";', 'require.cjs': 'module.exports = { target: "require" };',
  'index.d.ts': 'export declare const target: string;', 'side-effect.js': 'globalThis.__sideEffect = true;'
})) writeFileSync(join(interopPackage, 'dist', name), source);
writeFileSync(join(interopPackage, 'dist', 'features', 'one.js'), 'export const one = 1;');
writeFileSync(join(interopPackage, 'dist', 'features', 'one.d.ts'), 'export declare const one: 1;');
const npmInterop = resolveNpmInteropPackage('demo-interop', { importerRoot: root, importerEnvironment: 'client' });
assert.equal(basename(npmInterop.entry), 'browser.js');
assert.match(npmInterop.declarations ?? '', /target: string/);
assert.equal(npmInterop.sideEffects, false);
const featureInterop = resolveNpmInteropPackage('demo-interop/features/one', { importerRoot: root, importerEnvironment: 'server' });
assert.equal(basename(featureInterop.entry), 'one.js');
assert.match(featureInterop.declarations ?? '', /one: 1/);

// Real isolated official and installed plugins use exact zero-trust grants.
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'vx.routes.json'), JSON.stringify({ version: 1, routes: [{ pathname: '/' }, { pathname: '/docs' }, { pathname: '/users/:id' }] }));
const pluginPackage = join(root, 'node_modules', 'demo-vx-plugin');
mkdirSync(join(pluginPackage, 'dist'), { recursive: true });
writeFileSync(join(pluginPackage, 'package.json'), JSON.stringify({ name: 'demo-vx-plugin', version: '1.0.0', type: 'module', exports: { '.': { import: './dist/index.js' } } }));
const demoManifest = { manifestVersion: 1, name: 'demo-vx-plugin', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['build', 'emit-file'], permissions: ['write-output'], deterministic: true };
writeFileSync(join(pluginPackage, 'dist', 'index.js'), `export default function plugin() { return { name: 'demo-vx-plugin', manifest: ${JSON.stringify(demoManifest)}, setup(context) { context.registerHook('buildEnd', () => context.emitFile('plugin.txt', 'isolated')); } }; }`);
const policy = { grants: {
  '@vx-foundation/plugins/sitemap': { capabilities: ['build', 'emit-file'], permissions: ['read-project', 'write-output'], projectRead: ['dist/vx.routes.json'], outputWrite: ['sitemap.xml'] },
  'demo-vx-plugin': { capabilities: ['build', 'emit-file'], permissions: ['write-output'], outputWrite: ['plugin.txt'] }
} };
const host = new PluginHost(root, policy);
const limits = host.sandboxLimits;
const isolated = await loadIsolatedIntegration('@vx-foundation/plugins/sitemap', { site: 'https://example.com' }, { root, ...limits });
const rejectedInstalledPlugin = await loadIsolatedIntegration('demo-vx-plugin', undefined, { root, ...limits });
await assert.rejects(() => new PluginHost(root).install(rejectedInstalledPlugin), /VX_PLUGIN_GRANT_REQUIRED/);
const installedPlugin = await loadIsolatedIntegration('demo-vx-plugin', undefined, { root, ...limits });
await host.install(isolated);
await host.install(installedPlugin);
await host.runHook('buildEnd', { root, outDir: 'dist' });
assert.equal(readFileSync(join(root, 'dist', 'plugin.txt'), 'utf8'), 'isolated');
assert.match(readFileSync(join(root, 'dist', 'sitemap.xml'), 'utf8'), /https:\/\/example.com\/docs/);
assert.equal(host.securitySnapshot().every((entry) => entry.execution === 'sandboxed'), true);
await host.runHook('close', { root, outDir: 'dist' });

// Detached signed manifest binds Ed25519 identity to executable source and grant.
const signedPackage = join(root, 'node_modules', 'signed-vx-plugin');
mkdirSync(signedPackage, { recursive: true });
writeFileSync(join(signedPackage, 'package.json'), JSON.stringify({ name: 'signed-vx-plugin', version: '1.0.0', type: 'module', exports: './index.js' }));
const signedRuntimeManifest = { manifestVersion: 1, name: 'signed-vx-plugin', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['build', 'emit-file'], permissions: ['write-output'], deterministic: true, cacheVersion: '1' };
writeFileSync(join(signedPackage, 'index.js'), `export default { name: 'signed-vx-plugin', manifest: ${JSON.stringify(signedRuntimeManifest)}, setup(context) { context.registerHook('buildEnd', () => context.emitFile('signed.txt', 'verified')); } };`);
const unsignedSnapshot = snapshotPluginSource(pathToFileURL(join(signedPackage, 'index.js')).href, root);
const pluginKeys = generateKeyPairSync('ed25519');
writeFileSync(join(signedPackage, 'vx.plugin.json'), JSON.stringify(signPluginManifest({ ...signedRuntimeManifest, integrity: unsignedSnapshot.integrity }, pluginKeys.privateKey, 'vx-test')));
const signedIntegration = await loadIsolatedIntegration('signed-vx-plugin', undefined, { root, timeoutMs: 5_000 });
const signedHost = new PluginHost(root, {
  requireSignatures: true,
  publicKeys: { 'vx-test': pluginKeys.publicKey.export({ type: 'spki', format: 'pem' }).toString() },
  grants: { 'signed-vx-plugin': { capabilities: ['build', 'emit-file'], permissions: ['write-output'], outputWrite: ['signed.txt'], signer: 'vx-test', integrity: unsignedSnapshot.integrity } }
});
await signedHost.install(signedIntegration);
await signedHost.runHook('buildEnd', { root, outDir: 'dist' });
assert.equal(readFileSync(join(root, 'dist', 'signed.txt'), 'utf8'), 'verified');
await signedHost.runHook('close', { root, outDir: 'dist' });

// Local plugins are off by default and sandboxed plugins cannot select host-executed modules.
const localPlugin = join(root, 'local-plugin.mjs');
writeFileSync(localPlugin, `export default { name: 'local-plugin', manifest: { manifestVersion: 1, name: 'local-plugin', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['build'], permissions: [], deterministic: true }, setup() {} };`);
await assert.rejects(() => loadIsolatedIntegration('./local-plugin.mjs', undefined, { root, timeoutMs: 3_000 }), /VX_PLUGIN_LOCAL_DISABLED/);
const privileged = join(root, 'privileged-plugin.mjs');
writeFileSync(privileged, `export default { name: 'privileged-plugin', manifest: { manifestVersion: 1, name: 'privileged-plugin', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['view-transform'], permissions: [], deterministic: true }, setup(context) { context.transformView('./unsafe.js'); } };`);
const privilegedIntegration = await loadIsolatedIntegration('./privileged-plugin.mjs', undefined, { root, timeoutMs: 3_000, allowLocalPlugins: true });
const privilegedHost = new PluginHost(root, { allowLocalPlugins: true, grants: { 'privileged-plugin': { source: './privileged-plugin.mjs', capabilities: ['view-transform'], permissions: [] } } });
await assert.rejects(() => privilegedHost.install(privilegedIntegration), /VX_PLUGIN_PRIVILEGED_CAPABILITY/);

// Sensitive Node modules, CommonJS and dependency-graph escapes are rejected by the loader.
const blockedPath = join(root, 'blocked-plugin.mjs');
writeFileSync(blockedPath, `import 'node:fs'; export default { name: 'blocked', manifest: { manifestVersion: 1, name: 'blocked', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: [], permissions: [], deterministic: true }, setup() {} };`);
await assert.rejects(() => loadIsolatedIntegration('./blocked-plugin.mjs', undefined, { root, timeoutMs: 3_000, allowLocalPlugins: true }), /blocked sensitive module/);
writeFileSync(join(root, 'legacy.cjs'), 'module.exports = {};');
writeFileSync(join(root, 'commonjs-plugin.mjs'), `import './legacy.cjs'; export default { name: 'commonjs-plugin', manifest: { manifestVersion: 1, name: 'commonjs-plugin', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: [], permissions: [], deterministic: true }, setup() {} };`);
await assert.rejects(() => loadIsolatedIntegration('./commonjs-plugin.mjs', undefined, { root, timeoutMs: 3_000, allowLocalPlugins: true }), /CommonJS|executable module type/);


// Plugin Kernel discovery is metadata-only; dependency ordering never auto-activates undeclared plugins.
const kernelRoot = mkdtempSync(join(tmpdir(), 'vx-plugin-kernel-'));
mkdirSync(join(kernelRoot, 'node_modules'), { recursive: true });
writeFileSync(join(kernelRoot, 'package.json'), JSON.stringify({ name: 'kernel-app', dependencies: { 'kernel-a': '1.0.0', 'kernel-b': '1.0.0', 'catalog-only': '1.0.0' } }));
const writeKernelPackage = (name, manifest, setup = '') => {
  const packageRoot = join(kernelRoot, 'node_modules', name);
  mkdirSync(packageRoot, { recursive: true });
  writeFileSync(join(packageRoot, 'package.json'), JSON.stringify({ name, version: manifest.version, type: 'module', exports: './index.js' }));
  writeFileSync(join(packageRoot, 'index.js'), `export default { name: ${JSON.stringify(name)}, manifest: ${JSON.stringify(manifest)}, setup(context) { ${setup} } };`);
  return packageRoot;
};
const kernelA = { manifestVersion: 1, name: 'kernel-a', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: [], permissions: [], deterministic: true };
const kernelB = { manifestVersion: 1, name: 'kernel-b', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', requires: { 'kernel-a': '^1.0.0' }, capabilities: [], permissions: [], deterministic: true };
writeKernelPackage('kernel-a', kernelA, `context.addDiagnostic({ code: 'VX_KERNEL_A', severity: 'info', message: 'a' });`);
writeKernelPackage('kernel-b', kernelB, `context.addDiagnostic({ code: 'VX_KERNEL_B', severity: 'info', message: 'b' });`);
const catalogManifest = { manifestVersion: 1, name: 'catalog-only', version: '1.0.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: [], permissions: [], deterministic: true };
const catalogRoot = writeKernelPackage('catalog-only', catalogManifest, `throw new Error('metadata discovery must not execute setup');`);
const catalogSnapshot = snapshotPluginSource(pathToFileURL(join(catalogRoot, 'index.js')).href, kernelRoot);
writeFileSync(join(catalogRoot, 'vx.plugin.json'), JSON.stringify({ ...catalogManifest, integrity: catalogSnapshot.integrity }));
const discovered = discoverPluginCandidates(kernelRoot, { includeOfficial: false });
assert.equal(discovered.find((candidate) => candidate.moduleSpecifier === 'catalog-only')?.manifest?.integrity, catalogSnapshot.integrity);
const kernelHost = new PluginHost(kernelRoot, { grants: { 'kernel-a': { capabilities: [], permissions: [] }, 'kernel-b': { capabilities: [], permissions: [] } } });
const kernel = new PluginKernel(kernelRoot, kernelHost, { frameworkVersion: '1.0.0' });
const kernelSnapshot = await kernel.activate([{ name: 'kernel-b' }, { name: 'kernel-a' }]);
assert.deepEqual(kernelSnapshot.activationOrder, ['kernel-a', 'kernel-b']);
assert.deepEqual(kernelHost.diagnostics.map((diagnostic) => diagnostic.message), ['a', 'b']);
await kernel.close();

console.log('Phase 19 runtime verification passed.');
