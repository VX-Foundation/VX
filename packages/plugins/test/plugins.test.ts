import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { PluginCapability, PluginManifest, PluginPermission } from '@vx-foundation/types';
import { discoverPluginCandidates, loadIsolatedIntegration, PluginHost, PluginKernel, satisfiesPluginVersion, signPluginManifest, sitemap, snapshotPluginSource } from '../dist/index.js';

const manifest = (name: string, capabilities: PluginCapability[] = [], permissions: PluginPermission[] = []): PluginManifest => ({
  manifestVersion: 1 as const, name, version: '1.0.0', apiVersion: '1' as const, framework: '>=0.2.0 <2.0.0',
  capabilities, permissions, deterministic: true
});

function packagePlugin(root: string, name: string, source: string): string {
  const packageRoot = join(root, 'node_modules', ...name.split('/'));
  mkdirSync(packageRoot, { recursive: true });
  writeFileSync(join(packageRoot, 'package.json'), JSON.stringify({ name, version: '1.0.0', type: 'module', exports: './index.js' }));
  writeFileSync(join(packageRoot, 'index.js'), source);
  return packageRoot;
}

describe('VX plugin security foundation', () => {
  it('denies unisolated execution and requires exact trusted grants', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-'));
    mkdirSync(join(root, 'dist'), { recursive: true });
    writeFileSync(join(root, 'dist', 'vx.routes.json'), JSON.stringify({ routes: [{ pathname: '/' }, { pathname: '/docs' }] }));
    const plugin = sitemap({ site: 'https://example.com' });
    await expect(new PluginHost(root).install(plugin)).rejects.toThrow(/process sandbox/);
    const host = new PluginHost(root, { grants: {
      '@vx-foundation/plugins/sitemap': {
        execution: 'trusted', capabilities: ['build', 'emit-file'], permissions: ['read-project', 'write-output'],
        projectRead: ['dist/vx.routes.json'], outputWrite: ['sitemap.xml']
      }
    } });
    await host.installTrusted(plugin);
    await host.runHook('buildEnd', { root, outDir: 'dist' });
    expect(readFileSync(join(root, 'dist', 'sitemap.xml'), 'utf8')).toContain('https://example.com/docs');
  });

  it('denies sandboxed plugins without an exact per-plugin grant', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-grant-'));
    packagePlugin(root, 'demo-plugin', `export default {name:'demo-plugin',manifest:${JSON.stringify(manifest('demo-plugin', ['build']))},setup(ctx){ctx.registerHook('buildStart',()=>{})}}`);
    const plugin = await loadIsolatedIntegration('demo-plugin', undefined, { root });
    await expect(new PluginHost(root).install(plugin)).rejects.toThrow(/VX_PLUGIN_GRANT_REQUIRED/);
  });

  it('binds detached signatures and source integrity to the granted plugin identity', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-signed-plugin-'));
    const contract = manifest('signed-plugin', ['build']);
    const packageRoot = packagePlugin(root, 'signed-plugin', `export default { name: 'signed-plugin', manifest: ${JSON.stringify(contract)}, setup() {} };`);
    const snapshot = snapshotPluginSource(pathToFileURL(join(packageRoot, 'index.js')).href, root);
    const keys = generateKeyPairSync('ed25519');
    writeFileSync(join(packageRoot, 'vx.plugin.json'), JSON.stringify(signPluginManifest({ ...contract, integrity: snapshot.integrity }, keys.privateKey, 'test')));
    const plugin = await loadIsolatedIntegration('signed-plugin', undefined, { root });
    const host = new PluginHost(root, {
      requireSignatures: true,
      publicKeys: { test: keys.publicKey.export({ type: 'spki', format: 'pem' }).toString() },
      grants: { 'signed-plugin': { capabilities: ['build'], permissions: [], signer: 'test', integrity: snapshot.integrity } }
    });
    await expect(host.install(plugin)).resolves.toBeUndefined();
    expect(host.securitySnapshot()[0]).toMatchObject({ execution: 'sandboxed', signer: 'test', sourceIntegrity: snapshot.integrity });
  });

  it('blocks local plugins by default and enforces scoped mediated project reads', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-local-plugin-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
    writeFileSync(join(root, 'allowed.txt'), 'allowed');
    writeFileSync(join(root, 'denied.txt'), 'denied');
    writeFileSync(join(root, 'plugin.mjs'), `export default {name:'local-plugin',manifest:${JSON.stringify(manifest('local-plugin', ['build'], ['read-project']))},async setup(ctx){ctx.registerHook('buildStart',async()=>ctx.addDiagnostic({code:'VX_PLUGIN_READ_OK',severity:'info',message:await ctx.readProjectFile('allowed.txt')}))}}`);
    await expect(loadIsolatedIntegration('./plugin.mjs', undefined, { root })).rejects.toThrow(/VX_PLUGIN_LOCAL_DISABLED/);
    const plugin = await loadIsolatedIntegration('./plugin.mjs', undefined, { root, allowLocalPlugins: true });
    const host = new PluginHost(root, { allowLocalPlugins: true, grants: {
      'local-plugin': { source: './plugin.mjs', capabilities: ['build'], permissions: ['read-project'], projectRead: ['allowed.txt'] }
    } });
    await host.install(plugin);
    await host.runHook('buildStart', { root });
    expect(host.diagnostics[0]?.message).toBe('allowed');
  });

  it('keeps executable module registration trusted-only', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-priv-plugin-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
    writeFileSync(join(root, 'plugin.mjs'), `export default {name:'priv-plugin',manifest:${JSON.stringify(manifest('priv-plugin', ['view-transform']))},setup(ctx){ctx.transformView('./unsafe.js')}}`);
    const plugin = await loadIsolatedIntegration('./plugin.mjs', undefined, { root, allowLocalPlugins: true });
    const host = new PluginHost(root, { allowLocalPlugins: true, grants: {
      'priv-plugin': { source: './plugin.mjs', capabilities: ['view-transform'], permissions: [] }
    } });
    await expect(host.install(plugin)).rejects.toThrow(/VX_PLUGIN_PRIVILEGED_CAPABILITY/);
  });

  it('blocks sensitive Node modules and CommonJS inside the process sandbox', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-module-plugin-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
    writeFileSync(join(root, 'fs.mjs'), `import fs from 'node:fs'; export default {name:'fs-plugin',manifest:${JSON.stringify(manifest('fs-plugin'))},setup(){void fs}}`);
    await expect(loadIsolatedIntegration('./fs.mjs', undefined, { root, allowLocalPlugins: true })).rejects.toThrow(/blocked sensitive module/);
    writeFileSync(join(root, 'legacy.cjs'), 'module.exports = {}');
    writeFileSync(join(root, 'cjs.mjs'), `import './legacy.cjs'; export default {name:'cjs-plugin',manifest:${JSON.stringify(manifest('cjs-plugin'))},setup(){}}`);
    await expect(loadIsolatedIntegration('./cjs.mjs', undefined, { root, allowLocalPlugins: true })).rejects.toThrow(/CommonJS|executable module type/);
  });
});



  it('blocks plugins from importing VX sandbox internals', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-internal-import-plugin-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
    const internal = fileURLToPath(new URL('../dist/sandbox-process.js', import.meta.url));
    writeFileSync(join(root, 'plugin.mjs'), `import ${JSON.stringify(pathToFileURL(internal).href)}; export default {name:'internal-import-plugin',manifest:${JSON.stringify(manifest('internal-import-plugin'))},setup(){}}`);
    await expect(loadIsolatedIntegration('./plugin.mjs', undefined, { root, allowLocalPlugins: true })).rejects.toThrow(/blocked import of internal VX module/);
  });

  it('pins plugin source content after snapshot approval', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-source-swap-plugin-'));
    const packageRoot = packagePlugin(root, 'swap-plugin', `export default {name:'swap-plugin',manifest:${JSON.stringify(manifest('swap-plugin'))},setup(){}}`);
    const snapshot = snapshotPluginSource(pathToFileURL(join(packageRoot, 'index.js')).href, root);
    // Digests are recorded by real path: the temporary folder is behind a symbolic link on macOS.
    expect(snapshot.moduleDigests[realpathSync(join(packageRoot, 'index.js'))]).toMatch(/^[a-f0-9]{64}$/);
  });

  it('caps mediated API request amplification per host call', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-request-budget-plugin-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
    writeFileSync(join(root, 'allowed.txt'), 'ok');
    writeFileSync(join(root, 'plugin.mjs'), `export default {name:'request-budget-plugin',manifest:${JSON.stringify(manifest('request-budget-plugin', ['build'], ['read-project']))},setup(ctx){ctx.registerHook('buildStart',async()=>{await Promise.all(Array.from({length:9},()=>ctx.readProjectFile('allowed.txt')))})}}`);
    const plugin = await loadIsolatedIntegration('./plugin.mjs', undefined, { root, allowLocalPlugins: true, maxOperationsPerCall: 2 });
    const host = new PluginHost(root, { allowLocalPlugins: true, maxOperationsPerCall: 2, grants: {'request-budget-plugin': { source:'./plugin.mjs', capabilities:['build'], permissions:['read-project'], projectRead:['allowed.txt'] }} });
    await host.install(plugin);
    await expect(host.runHook('buildStart', { root })).rejects.toThrow(/MEDIATED_REQUEST_BUDGET/);
  });


  it('rejects a plugin module swapped after the parent integrity snapshot', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-source-race-plugin-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
    writeFileSync(join(root, 'late.mjs'), `export const value = 'approved';`);
    writeFileSync(join(root, 'plugin.mjs'), `import { value } from './late.mjs'; export default {name:'source-race-plugin',manifest:${JSON.stringify(manifest('source-race-plugin'))},setup(ctx){ctx.addDiagnostic({code:'VALUE',severity:'info',message:value})}}`);
    const loading = loadIsolatedIntegration('./plugin.mjs', undefined, { root, allowLocalPlugins: true });
    writeFileSync(join(root, 'late.mjs'), `export const value = 'substituted';`);
    await expect(loading).rejects.toThrow(/VX_PLUGIN_SOURCE_CHANGED_AFTER_SNAPSHOT|source integrity/i);
  });

  it('fails closed on corrupted persistent plugin cache instead of treating it as a miss', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-cache-poison-plugin-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
    writeFileSync(join(root, 'plugin.mjs'), `export default {name:'cache-poison-plugin',manifest:${JSON.stringify({...manifest('cache-poison-plugin'), cacheVersion:'1'})},async setup(ctx){await ctx.cache('answer',()=>({value:42}))}}`);
    const grant = { source:'./plugin.mjs', capabilities:[], permissions:[] };
    const first = await loadIsolatedIntegration('./plugin.mjs', undefined, { root, allowLocalPlugins: true });
    const host1 = new PluginHost(root, { allowLocalPlugins: true, grants: {'cache-poison-plugin': grant} });
    await host1.install(first);
    await host1.runHook('close', { root });
    const cacheDir = join(root, '.vx', 'cache', 'plugins');
    const [cacheFile] = readdirSync(cacheDir);
    expect(cacheFile).toBeTruthy();
    writeFileSync(join(cacheDir, cacheFile!), '{corrupted');
    const second = await loadIsolatedIntegration('./plugin.mjs', undefined, { root, allowLocalPlugins: true });
    const host2 = new PluginHost(root, { allowLocalPlugins: true, grants: {'cache-poison-plugin': grant} });
    await expect(host2.install(second)).rejects.toThrow(/VX_PLUGIN_CACHE_INVALID/);
  });

describe('VX plugin kernel', () => {
  it('discovers detached manifests without executing plugin code', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-discovery-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', dependencies: { 'catalog-plugin': '1.0.0' } }));
    const contract = manifest('catalog-plugin');
    const packageRoot = packagePlugin(root, 'catalog-plugin', `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(join(root, 'executed.txt'))}, 'bad'); export default {name:'catalog-plugin',manifest:${JSON.stringify(contract)},setup(){}}`);
    const source = snapshotPluginSource(pathToFileURL(join(packageRoot, 'index.js')).href, root);
    writeFileSync(join(packageRoot, 'vx.plugin.json'), JSON.stringify({ ...contract, integrity: source.integrity }));
    const candidates = discoverPluginCandidates(root, { includeOfficial: false });
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({ moduleSpecifier: 'catalog-plugin', origin: 'installed', availability: 'resolvable' });
    expect(candidates[0]?.manifest?.framework).toBe('>=0.2.0 <2.0.0');
    expect(() => readFileSync(join(root, 'executed.txt'), 'utf8')).toThrow();
  });

  it('does not let unrelated discovered metadata block explicitly configured activation', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-kernel-isolation-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', dependencies: { 'configured-plugin': '1.0.0', 'unrelated-plugin': '1.0.0' } }));
    packagePlugin(root, 'configured-plugin', `export default {name:'configured-plugin',manifest:${JSON.stringify(manifest('configured-plugin'))},setup(ctx){ctx.addDiagnostic({code:'VX_PLUGIN_CONFIGURED_ACTIVE',severity:'info',message:'configured'})}}`);
    const unrelatedRoot = packagePlugin(root, 'unrelated-plugin', `export default {name:'unrelated-plugin',manifest:${JSON.stringify(manifest('unrelated-plugin'))},setup(){}}`);
    writeFileSync(join(unrelatedRoot, 'vx.plugin.json'), JSON.stringify({ manifestVersion: 999, name: 'unrelated-plugin' }));
    const host = new PluginHost(root, { grants: { 'configured-plugin': { capabilities: [], permissions: [] } } });
    const kernel = new PluginKernel(root, host, { frameworkVersion: '1.0.0' });
    const snapshot = await kernel.activate([{ name: 'configured-plugin' }]);
    expect(snapshot.activationOrder).toEqual(['configured-plugin']);
    expect(host.diagnostics.map((item) => item.message)).toEqual(['configured']);
    await kernel.close();
    expect(() => discoverPluginCandidates(root, { includeOfficial: false })).toThrow(/DISCOVERY|manifest/i);
  });

  it('resolves dependencies before activation without auto-installing them', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-kernel-order-'));
    packagePlugin(root, 'plugin-a', `export default {name:'plugin-a',manifest:${JSON.stringify(manifest('plugin-a'))},setup(ctx){ctx.addDiagnostic({code:'VX_PLUGIN_A_ACTIVE',severity:'info',message:'a'})}}`);
    const dependent = { ...manifest('plugin-b'), requires: { 'plugin-a': '^1.0.0' } };
    packagePlugin(root, 'plugin-b', `export default {name:'plugin-b',manifest:${JSON.stringify(dependent)},setup(ctx){ctx.addDiagnostic({code:'VX_PLUGIN_B_ACTIVE',severity:'info',message:'b'})}}`);
    const host = new PluginHost(root, { grants: {
      'plugin-a': { capabilities: [], permissions: [] },
      'plugin-b': { capabilities: [], permissions: [] }
    } });
    const kernel = new PluginKernel(root, host, { frameworkVersion: '1.0.0' });
    const snapshot = await kernel.activate([{ name: 'plugin-b' }, { name: 'plugin-a' }]);
    expect(snapshot.activationOrder).toEqual(['plugin-a', 'plugin-b']);
    expect(host.diagnostics.map((item) => item.message)).toEqual(['a', 'b']);
    await kernel.close();
  });

  it('fails closed on missing, cyclic, or framework-incompatible dependencies before setup', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-kernel-fail-'));
    const missing = { ...manifest('plugin-missing'), requires: { 'not-configured': '^1.0.0' } };
    packagePlugin(root, 'plugin-missing', `export default {name:'plugin-missing',manifest:${JSON.stringify(missing)},setup(){throw new Error('setup must not run')}}`);
    const host = new PluginHost(root, { grants: { 'plugin-missing': { capabilities: [], permissions: [] } } });
    await expect(new PluginKernel(root, host, { frameworkVersion: '1.0.0' }).activate([{ name: 'plugin-missing' }])).rejects.toThrow(/VX_PLUGIN_DEPENDENCY_MISSING/);

    const incompatible = { ...manifest('plugin-new'), framework: '>=2.0.0 <3.0.0' };
    packagePlugin(root, 'plugin-new', `export default {name:'plugin-new',manifest:${JSON.stringify(incompatible)},setup(){throw new Error('setup must not run')}}`);
    const host2 = new PluginHost(root, { grants: { 'plugin-new': { capabilities: [], permissions: [] } } });
    await expect(new PluginKernel(root, host2, { frameworkVersion: '1.0.0' }).activate([{ name: 'plugin-new' }])).rejects.toThrow(/VX_PLUGIN_FRAMEWORK_INCOMPATIBLE/);
  });

  it('rejects dependency cycles before any plugin setup executes', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-kernel-cycle-'));
    const a = { ...manifest('cycle-a'), requires: { 'cycle-b': '^1.0.0' } };
    const b = { ...manifest('cycle-b'), requires: { 'cycle-a': '^1.0.0' } };
    packagePlugin(root, 'cycle-a', `export default {name:'cycle-a',manifest:${JSON.stringify(a)},setup(){throw new Error('setup-a must not run')}}`);
    packagePlugin(root, 'cycle-b', `export default {name:'cycle-b',manifest:${JSON.stringify(b)},setup(){throw new Error('setup-b must not run')}}`);
    const host = new PluginHost(root, { grants: {
      'cycle-a': { capabilities: [], permissions: [] },
      'cycle-b': { capabilities: [], permissions: [] }
    } });
    await expect(new PluginKernel(root, host, { frameworkVersion: '1.0.0' }).activate([{ name: 'cycle-a' }, { name: 'cycle-b' }])).rejects.toThrow(/VX_PLUGIN_DEPENDENCY_CYCLE/);
  });

  it('treats workspace-linked plugins as local code requiring separate opt-in and source pinning', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-workspace-'));
    const packageRoot = join(root, 'packages', 'workspace-plugin');
    mkdirSync(packageRoot, { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'workspace-root', private: true, dependencies: { 'workspace-plugin': 'workspace:*' } }));
    writeFileSync(join(packageRoot, 'package.json'), JSON.stringify({ name: 'workspace-plugin', version: '1.0.0', type: 'module', exports: './index.js' }));
    writeFileSync(join(packageRoot, 'index.js'), `export default {name:'workspace-plugin',manifest:${JSON.stringify(manifest('workspace-plugin'))},setup(){}}`);
    mkdirSync(join(root, 'node_modules'), { recursive: true });
    symlinkSync(packageRoot, join(root, 'node_modules', 'workspace-plugin'), 'dir');
    await expect(loadIsolatedIntegration('workspace-plugin', undefined, { root })).rejects.toThrow(/VX_PLUGIN_WORKSPACE_DISABLED/);
    const plugin = await loadIsolatedIntegration('workspace-plugin', undefined, { root, allowWorkspacePlugins: true });
    const host = new PluginHost(root, { allowWorkspacePlugins: true, grants: {
      'workspace-plugin': { source: 'workspace-plugin', capabilities: [], permissions: [] }
    } });
    await expect(host.install(plugin)).resolves.toBeUndefined();
    expect(host.securitySnapshot()[0]).toMatchObject({ sourceKind: 'workspace', source: 'workspace-plugin' });
    await host.runHook('close', { root });
  });

  it('uses a fail-closed semver subset for framework and plugin dependency compatibility', () => {
    expect(satisfiesPluginVersion('1.4.0', '^1.2.0')).toBe(true);
    expect(satisfiesPluginVersion('2.0.0', '^1.2.0')).toBe(false);
    expect(satisfiesPluginVersion('0.2.8', '^0.2.0')).toBe(true);
    expect(satisfiesPluginVersion('0.3.0', '^0.2.0')).toBe(false);
    expect(satisfiesPluginVersion('1.5.0', '>=1.0.0 <2.0.0')).toBe(true);
    expect(() => satisfiesPluginVersion('1.0.0', '>=1 || >=2')).toThrow(/unsupported|Invalid/i);
  });
});

describe('plugin host path and lifecycle guards', () => {
  const emitter = (paths: readonly string[], read?: string) => ({
    name: 'emitter',
    manifest: manifest('emitter', ['build', 'emit-file'], ['write-output', 'read-project']),
    disposed: 0,
    read: '' as string,
    setup(context: { registerHook(name: 'buildStart', hook: () => Promise<void> | void): void; emitFile(path: string, content: string): void; readProjectFile(path: string): Promise<string> }) {
      context.registerHook('buildStart', async () => {
        for (const path of paths) context.emitFile(path, 'plugin');
        if (read) this.read = await context.readProjectFile(read);
      });
    },
    dispose() { this.disposed += 1; }
  });
  const hostFor = (root: string) => new PluginHost(root, { grants: { emitter: {
    execution: 'trusted', capabilities: ['build', 'emit-file'], permissions: ['write-output', 'read-project'], projectRead: ['config/**'], outputWrite: ['client/**']
  } } });

  it('refuses every spelling of a framework-owned output', async () => {
    for (const path of ['client/vx-service-worker.js', 'client/./vx-service-worker.js', 'client//vx-service-worker.js', 'client/VX-SERVICE-WORKER.js', 'client/vx-service-worker.js.', 'client/vx-service-worker.js::$DATA']) {
      const root = mkdtempSync(join(tmpdir(), 'vx-plugin-emit-'));
      const host = hostFor(root);
      await host.installTrusted(emitter([path]) as never);
      await expect(host.runHook('buildStart', { root }), path).rejects.toThrow(/FRAMEWORK_OUTPUT_DENIED|Unsafe plugin output path/);
    }
  });

  it('refuses alternate spellings of a protected project file', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-read-'));
    mkdirSync(join(root, 'config'), { recursive: true });
    writeFileSync(join(root, 'config', '.env'), 'SECRET=1');
    for (const path of ['config/.env', 'config/.env::$DATA', 'config/.env.', 'config//.env']) {
      const host = hostFor(root);
      await host.installTrusted(emitter([], path) as never);
      await expect(host.runHook('buildStart', { root }), path).rejects.toThrow(/protected project data|Unsafe plugin read path/);
    }
  });

  it('leaves a live plugin running when it is installed a second time', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-twice-'));
    const host = hostFor(root);
    const plugin = emitter([]);
    await host.installTrusted(plugin as never);
    await expect(host.installTrusted(plugin as never)).rejects.toThrow(/already installed/);
    expect(plugin.disposed).toBe(0);
  });

  it('keeps each plugin identity when lifecycle hooks overlap', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-overlap-'));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const reporter = (name: string, hook: 'buildStart' | 'buildEnd', wait?: Promise<void>) => ({
      name,
      manifest: manifest(name, ['build']),
      setup(context: { registerHook(hook: string, run: () => Promise<void>): void; addDiagnostic(diagnostic: { code: string; severity: 'info'; message: string }): void }) {
        context.registerHook(hook, async () => {
          await wait;
          context.addDiagnostic({ code: 'VX_TEST_NOTE', severity: 'info', message: `from ${name}` });
        });
      }
    });
    const grant = { execution: 'trusted' as const, capabilities: ['build' as const], permissions: [] };
    const host = new PluginHost(root, { grants: { slow: grant, fast: grant } });
    await host.installTrusted(reporter('slow', 'buildStart', gate) as never);
    await host.installTrusted(reporter('fast', 'buildEnd') as never);

    const slow = host.runHook('buildStart', { root });
    await host.runHook('buildEnd', { root });
    release();
    await slow;

    expect(host.diagnostics.map((entry) => `${entry.plugin}: ${entry.message}`)).toEqual(['fast: from fast', 'slow: from slow']);
  });

  it('regenerates the sitemap from the current route manifest and keeps the site path', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-plugin-sitemap-'));
    mkdirSync(join(root, 'dist'), { recursive: true });
    const grants = { '@vx-foundation/plugins/sitemap': {
      execution: 'trusted' as const, capabilities: ['build', 'emit-file'] as PluginCapability[], permissions: ['read-project', 'write-output'] as PluginPermission[],
      projectRead: ['dist/vx.routes.json'], outputWrite: ['sitemap.xml']
    } };
    const build = async (routes: string[], priority?: number): Promise<string> => {
      writeFileSync(join(root, 'dist', 'vx.routes.json'), JSON.stringify({ routes: routes.map((pathname) => ({ pathname })) }));
      const host = new PluginHost(root, { grants });
      await host.installTrusted(sitemap({ site: 'https://example.com/blog', ...(priority === undefined ? {} : { priority }) }));
      await host.runHook('buildEnd', { root, outDir: 'dist' });
      return readFileSync(join(root, 'dist', 'sitemap.xml'), 'utf8');
    };
    expect(await build(['/'])).toContain('<loc>https://example.com/blog/</loc>');
    const second = await build(['/', '/new-page'], 0.9);
    expect(second).toContain('<loc>https://example.com/blog/new-page</loc>');
    expect(second).toContain('<priority>0.9</priority>');
  });
});
