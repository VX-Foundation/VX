import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const source = (path) => readFileSync(resolve(root, path), 'utf8');
const json = (path) => JSON.parse(source(path));
const compiledRoot = mkdtempSync(join(tmpdir(), 'vx-optional-library-p15-'));
const shimPath = join(compiledRoot, 'node-shims.d.ts');
writeFileSync(shimPath, [
  "declare module 'node:fs' {",
  ' export const existsSync:any; export const lstatSync:any; export const readdirSync:any; export const readFileSync:any; export const realpathSync:any; export const statSync:any;',
  '}',
  "declare module 'node:path' {",
  ' export const dirname:any; export const join:any; export const resolve:any;',
  '}'
].join('\n'));
const compile = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', [
  'exec', 'tsc',
  '--pretty','false','--target','ES2022','--module','NodeNext','--moduleResolution','NodeNext','--strict','--noUncheckedIndexedAccess','--exactOptionalPropertyTypes','--skipLibCheck','--verbatimModuleSyntax','--declaration','false','--sourceMap','false','--outDir',join(compiledRoot,'out'),
  resolve(root,'packages/interop/src/adapter.ts'),
  resolve(root,'packages/interop/src/optional-library-registry.ts'),
  resolve(root,'packages/interop/src/optional-library-security.ts'),
  shimPath
], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
if (compile.status !== 0) throw new Error(`Unable to compile P15 targets.\n${compile.stdout}\n${compile.stderr}`);
const adapterModule = await import(pathToFileURL(join(compiledRoot,'out/adapter.js')).href);
const registryModule = await import(pathToFileURL(join(compiledRoot,'out/optional-library-registry.js')).href);
const securityModule = await import(pathToFileURL(join(compiledRoot,'out/optional-library-security.js')).href);

function externalManifest(name = '@vx-foundation/example') {
  return {
    name, version: '0.2.0',
    exports: {
      '.': './dist/index.js', './adapter': './dist/adapter.js', './client': './dist/client.js', './server': './dist/server.js', './vite': './dist/vite.js'
    },
    vx: { optionalLibrary: {
      schemaVersion: 1, authority: 'vx-foundation', official: true, id: name, kind: 'external-framework',
      compatibility: { minVXVersion: '0.2.0', maxVXVersionExclusive: '0.3.0' },
      adapter: { abiVersion: 1, entrypoint: './adapter', extensions: ['.example'], security: { policyVersion: 1, profile: 'restricted-v1', privilegedHostCapabilities: [] } }
    } }
  };
}

function writeInstalledPackage(manifest, files = {}) {
  const rootDir = mkdtempSync(join(tmpdir(), 'vx-p15-installed-'));
  const packageRoot = join(rootDir, 'node_modules', ...manifest.name.split('/'));
  mkdirSync(join(packageRoot, 'dist'), { recursive: true });
  writeFileSync(join(packageRoot, 'package.json'), JSON.stringify(manifest, null, 2));
  for (const [name, content] of Object.entries(files)) {
    const path = join(packageRoot, name); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, content);
  }
  return { rootDir, packageRoot };
}

test('P15 requires restricted-v1 security metadata and no privileged host grant', () => {
  for (const name of ['react','vue','svelte']) {
    const manifest = json(`packages/${name}/package.json`);
    const security = manifest.vx.optionalLibrary.adapter.security;
    assert.deepEqual(security, { policyVersion: 1, profile: 'restricted-v1', privilegedHostCapabilities: [] });
  }
  const bad = externalManifest();
  bad.vx.optionalLibrary.adapter.security.privilegedHostCapabilities = ['filesystem'];
  const diagnostics = registryModule.validateOfficialOptionalLibraryPackageManifest(bad, '0.2.0');
  assert.ok(diagnostics.some((entry) => entry.code === 'VX_OPTIONAL_LIBRARY_PRIVILEGED_HOST_ACCESS_DENIED'));
});

test('P15 validates standard adapter entrypoints and rejects package export escapes', () => {
  const bad = externalManifest();
  bad.exports['./vite'] = '../outside.js';
  const diagnostics = registryModule.validateOfficialOptionalLibraryPackageManifest(bad, '0.2.0');
  assert.ok(diagnostics.some((entry) => entry.code === 'VX_OPTIONAL_LIBRARY_ENTRYPOINT_ESCAPE'));

  const installed = writeInstalledPackage(externalManifest(), { 'dist/vite.js': 'export const ok = true;' });
  try {
    const registry = new registryModule.OfficialOptionalLibraryRegistry('0.2.0');
    const descriptor = registry.registerPackageManifest(externalManifest(), { manifestPath: join(installed.packageRoot,'package.json') });
    const outside = join(installed.rootDir, 'outside.js'); writeFileSync(outside, 'export default 1;');
    assert.throws(() => registryModule.assertOfficialOptionalLibraryResolvedEntrypoint(descriptor, './vite', outside), /VX_OPTIONAL_LIBRARY_ENTRYPOINT_ESCAPE/);
    const inside = registryModule.assertOfficialOptionalLibraryResolvedEntrypoint(descriptor, './vite', join(installed.packageRoot,'dist/vite.js'));
    assert.equal(inside, resolve(installed.packageRoot,'dist/vite.js'));
  } finally { rmSync(installed.rootDir, { recursive: true, force: true }); }
});

test('P15 runtime security scan rejects privileged host access and VX internals', () => {
  const safe = writeInstalledPackage(externalManifest(), {
    'dist/index.js': "export { x } from './internal.js';", 'dist/internal.js': 'export const x = 1;',
    'dist/adapter.js': 'export default {};', 'dist/client.js': 'export const mountExternal=()=>{};', 'dist/server.js': 'export const renderExternal=()=>"";', 'dist/vite.js': 'export const createExternalFrameworkVitePlugin=()=>({});'
  });
  try {
    const registry = new registryModule.OfficialOptionalLibraryRegistry('0.2.0');
    const descriptor = registry.registerPackageManifest(externalManifest(), { manifestPath: join(safe.packageRoot,'package.json') });
    assert.doesNotThrow(() => securityModule.assertInstalledExternalFrameworkPackageSecurity(descriptor));
    writeFileSync(join(safe.packageRoot,'dist/internal.js'), "import fs from 'node:fs'; export const x = process.env.SECRET;");
    assert.throws(() => securityModule.assertInstalledExternalFrameworkPackageSecurity(descriptor), /VX_OPTIONAL_LIBRARY_PRIVILEGED_(?:MODULE|HOST_ACCESS)_DENIED/);
    writeFileSync(join(safe.packageRoot,'dist/internal.js'), "import '@vx-foundation/compiler'; export const x = 1;");
    assert.throws(() => securityModule.assertInstalledExternalFrameworkPackageSecurity(descriptor), /VX_OPTIONAL_LIBRARY_COMPILER_INTERNAL_ACCESS_DENIED/);
  } finally { rmSync(safe.rootDir, { recursive: true, force: true }); }
});

test('P15 invocation narrows grants to least capability and hardens payloads', async () => {
  let observed;
  const adapter = adapterModule.defineExternalFrameworkAdapter({
    abiVersion: 1, id: '@example/security', version: '1.0.0', extensions: ['.example'], capabilities: ['compile','diagnostics'],
    hooks: {
      compile(request) { observed = request; return { code: request.source, loader: 'js' }; },
      diagnostics() { return []; }
    }
  });
  const context = adapterModule.createExternalAdapterRequestContext(adapter, { mode:'production', target:'client', rootId:'project', grantedCapabilities:['compile','diagnostics'] });
  const result = await adapterModule.invokeExternalAdapterCapability(adapter, 'compile', { ...context, file:'a.example', source:'export default 1' });
  assert.equal(result.loader, 'js');
  assert.deepEqual(observed.grantedCapabilities, ['compile']);
  assert.ok(Object.isFrozen(observed));
  assert.ok(Object.isFrozen(observed.grantedCapabilities));
  assert.throws(() => adapterModule.validateExternalAdapterSecurityPolicy({ ...adapterModule.DEFAULT_EXTERNAL_ADAPTER_SECURITY_POLICY, privilegedHostCapabilities:['filesystem'] }), /VX_EXTERNAL_ADAPTER_PRIVILEGED_HOST_ACCESS_DENIED/);
});

test('P15 adapter payload budgets and timeout fail closed', async () => {
  const adapter = adapterModule.defineExternalFrameworkAdapter({ abiVersion:1, id:'@example/budget', version:'1.0.0', extensions:['.example'], capabilities:['compile'], hooks:{ compile: async () => { await new Promise((r) => setTimeout(r, 25)); return { code:'ok', loader:'js' }; } } });
  const context = adapterModule.createExternalAdapterRequestContext(adapter, { mode:'test', target:'client', rootId:'project', grantedCapabilities:['compile'] });
  await assert.rejects(() => adapterModule.invokeExternalAdapterCapability(adapter,'compile',{...context,file:'a.example',source:'x'},{...adapterModule.DEFAULT_EXTERNAL_ADAPTER_SECURITY_POLICY,timeoutMs:1}), /VX_EXTERNAL_ADAPTER_TIMEOUT/);
  await assert.rejects(() => adapterModule.invokeExternalAdapterCapability(adapter,'compile',{...context,file:'a.example',source:'x'.repeat(5000)},{...adapterModule.DEFAULT_EXTERNAL_ADAPTER_SECURITY_POLICY,maxRequestBytes:1024}), /VX_EXTERNAL_ADAPTER_BUDGET_EXCEEDED/);
});

test('P15 official integration source has no direct privileged-host or compiler-internal coupling', () => {
  const forbidden = [
    /(?:from\s*|import\s*\()\s*['"](?:node:)?(?:fs(?:\/promises)?|child_process|process|worker_threads|vm|module|net|tls|http|https|dgram|dns)['"]/, 
    /\b(?:process\.env|globalThis\.process|eval\s*\(|new\s+Function\s*\()/,
    /@vx-foundation\/(?:compiler|bundler|core|server|runtime|dev-server|tooling|plugins)/,
    /\b(?:fetch\s*\(|XMLHttpRequest\b|WebSocket\s*\()/
  ];
  for (const name of ['react','vue','svelte']) {
    const files = collectTypeScriptFiles(resolve(root, 'packages', name, 'src'));
    for (const file of files) for (const pattern of forbidden) assert.doesNotMatch(source(file), pattern, `${file} violates restricted-v1`);
  }
});

test('P15 bundler verifies package security and entrypoint confinement before import', () => {
  const bundler = source('packages/bundler/src/interop.ts');
  assert.match(bundler, /assertInstalledExternalFrameworkPackageSecurity\(state\.externalFramework\)/);
  assert.match(bundler, /assertOfficialOptionalLibraryResolvedEntrypoint/);
  assert.match(bundler, /VX_EXTERNAL_TOOLCHAIN_SECURITY_VIOLATION/);
  assert.match(bundler, /VX_EXTERNAL_TOOLCHAIN_CONFINEMENT_VIOLATION/);
});

test('P15 preserves its historical Phase 16 boundary and becomes monotonic once P16 is delivered', () => {
  const delivery = json('quality/official-optional-libraries/phase-delivery-contract.json');
  assert.ok(delivery.phases?.some((entry) => entry.id === 'P15'));
  const p16 = delivery.phases?.find((entry) => entry.id === 'P16');
  if (p16) {
    assert.ok(p16.implementation?.includes('quality/official-optional-libraries/phase16-compatibility-matrix.json'));
    assert.ok(p16.tests?.includes('tests/optional-libraries/run-installed-matrix.mjs'));
  }
});

process.on('exit', () => rmSync(compiledRoot, { recursive: true, force: true }));

function collectTypeScriptFiles(directory) {
  const output = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) output.push(...collectTypeScriptFiles(path));
    else if (entry.isFile() && entry.name.endsWith('.ts')) output.push(relative(root, path).replaceAll('\\', '/'));
  }
  return output.sort();
}
