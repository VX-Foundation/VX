import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PluginHost } from '../packages/plugins/dist/host.js';
import { runIntegrations } from '../packages/core/dist/integration.js';

const manifest = (name, execution = 'trusted') => ({
  manifestVersion: 1,
  name,
  version: '1.0.0',
  apiVersion: '1',
  framework: '>=0.2.0 <2.0.0',
  capabilities: ['design-system-provider'],
  permissions: [],
  deterministic: true
});

function design(value) {
  return {
    schema: 'https://vx.veellv.tech/schemas/design-system/v1',
    schemaVersion: 1,
    name: '@acme/cache-design',
    version: '1.0.0',
    tokens: { 'meta.cache': { kind: 'string', value } }
  };
}

function trustedPlugin(value) {
  return {
    name: 'trusted-cache-plugin',
    manifest: manifest('trusted-cache-plugin'),
    async setup(context) {
      const computed = await context.cache('design-input', async () => value);
      context.publishDesignSystem(design(computed));
    }
  };
}

const trustedRoot = mkdtempSync(join(tmpdir(), 'vx-p04-trusted-'));
const trustedPolicy = { grants: { 'trusted-cache-plugin': { execution: 'trusted', capabilities: ['design-system-provider'], permissions: [] } } };
const trustedNormal = new PluginHost(trustedRoot, trustedPolicy, { cacheMode: 'normal' });
await trustedNormal.installTrusted(trustedPlugin('cached-old'));
assert.equal(trustedNormal.designSystems[0]?.system.tokens['meta.cache']?.value, 'cached-old');
const trustedCacheDir = join(trustedRoot, '.vx', 'cache', 'plugins');
const trustedCacheFile = join(trustedCacheDir, readdirSync(trustedCacheDir)[0]);
writeFileSync(trustedCacheFile, '"attacker-controlled"\n');

const trustedPoisoned = new PluginHost(trustedRoot, trustedPolicy, { cacheMode: 'normal' });
await trustedPoisoned.installTrusted(trustedPlugin('fresh-new'));
assert.equal(trustedPoisoned.designSystems[0]?.system.tokens['meta.cache']?.value, 'attacker-controlled');

const trustedBypass = new PluginHost(trustedRoot, trustedPolicy, { cacheMode: 'bypass' });
await trustedBypass.installTrusted(trustedPlugin('fresh-new'));
assert.equal(trustedBypass.designSystems[0]?.system.tokens['meta.cache']?.value, 'fresh-new');
assert.equal(JSON.parse(readFileSync(trustedCacheFile, 'utf8')), 'attacker-controlled');

const trustedVerify = new PluginHost(trustedRoot, trustedPolicy, { cacheMode: 'verify' });
await assert.rejects(() => trustedVerify.installTrusted(trustedPlugin('fresh-new')), /VX_PLUGIN_CACHE_MISMATCH/);

const verifyMissRoot = mkdtempSync(join(tmpdir(), 'vx-p04-verify-miss-'));
const verifyMiss = new PluginHost(verifyMissRoot, trustedPolicy, { cacheMode: 'verify' });
await verifyMiss.installTrusted(trustedPlugin('fresh-only'));
assert.equal(verifyMiss.designSystems[0]?.system.tokens['meta.cache']?.value, 'fresh-only');
assert.equal(existsSync(join(verifyMissRoot, '.vx', 'cache', 'plugins')), false);

// Process-sandbox path: cache-get/cache-set IPC must obey the same runtime mode.
const sandboxRoot = mkdtempSync(join(tmpdir(), 'vx-p04-sandbox-'));
writeFileSync(join(sandboxRoot, 'package.json'), JSON.stringify({ name: 'p04-app', type: 'module' }));
writeFileSync(join(sandboxRoot, 'input.txt'), 'cached-old');
writeFileSync(join(sandboxRoot, 'plugin.mjs'), `
export default {
  name: 'sandbox-cache-plugin',
  manifest: {
    manifestVersion: 1, name: 'sandbox-cache-plugin', version: '1.0.0', apiVersion: '1',
    framework: '>=0.2.0 <2.0.0', capabilities: ['design-system-provider'], permissions: ['read-project'], deterministic: true
  },
  async setup(context) {
    const value = await context.cache('design-input', async () => await context.readProjectFile('input.txt'));
    context.publishDesignSystem({
      schema: 'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion: 1,
      name: '@acme/sandbox-cache-design', version: '1.0.0',
      tokens: { 'meta.cache': { kind: 'string', value } }
    });
  }
};
`);
const config = {
  root: sandboxRoot,
  integrations: [{ name: './plugin.mjs' }],
  plugins: {
    allowLocalPlugins: true,
    grants: {
      'sandbox-cache-plugin': {
        source: './plugin.mjs', capabilities: ['design-system-provider'], permissions: ['read-project'], projectRead: ['input.txt']
      }
    }
  }
};

const first = await runIntegrations(config, { pluginCacheMode: 'normal' });
assert.equal(first.designSystems[0]?.system.tokens['meta.cache']?.value, 'cached-old');
await first.runHook('close', { root: sandboxRoot });
const sandboxCacheDir = join(sandboxRoot, '.vx', 'cache', 'plugins');
assert.equal(existsSync(sandboxCacheDir), true);
const sandboxCacheFile = join(sandboxCacheDir, readdirSync(sandboxCacheDir)[0]);
writeFileSync(sandboxCacheFile, '"attacker-controlled"\n');
writeFileSync(join(sandboxRoot, 'input.txt'), 'fresh-new');

const poisoned = await runIntegrations(config, { pluginCacheMode: 'normal' });
assert.equal(poisoned.designSystems[0]?.system.tokens['meta.cache']?.value, 'attacker-controlled');
await poisoned.runHook('close', { root: sandboxRoot });

const bypass = await runIntegrations(config, { pluginCacheMode: 'bypass' });
assert.equal(bypass.designSystems[0]?.system.tokens['meta.cache']?.value, 'fresh-new');
await bypass.runHook('close', { root: sandboxRoot });
assert.equal(JSON.parse(readFileSync(sandboxCacheFile, 'utf8')), 'attacker-controlled');

await assert.rejects(() => runIntegrations(config, { pluginCacheMode: 'verify' }), /VX_PLUGIN_CACHE_MISMATCH/);

// Sandboxed bypass on a cache miss must remain completely non-persistent.
const sandboxBypassMissRoot = mkdtempSync(join(tmpdir(), 'vx-p04-sandbox-bypass-miss-'));
writeFileSync(join(sandboxBypassMissRoot, 'package.json'), JSON.stringify({ name: 'p04-bypass-miss', type: 'module' }));
writeFileSync(join(sandboxBypassMissRoot, 'input.txt'), 'fresh-bypass');
writeFileSync(join(sandboxBypassMissRoot, 'plugin.mjs'), readFileSync(join(sandboxRoot, 'plugin.mjs'), 'utf8'));
const bypassMissConfig = { ...config, root: sandboxBypassMissRoot };
const bypassMiss = await runIntegrations(bypassMissConfig, { pluginCacheMode: 'bypass' });
assert.equal(bypassMiss.designSystems[0]?.system.tokens['meta.cache']?.value, 'fresh-bypass');
await bypassMiss.runHook('close', { root: sandboxBypassMissRoot });
assert.equal(existsSync(join(sandboxBypassMissRoot, '.vx', 'cache', 'plugins')), false);

// Sandboxed verify on a cache miss must recompute fresh and remain non-mutating.
const sandboxVerifyMissRoot = mkdtempSync(join(tmpdir(), 'vx-p04-sandbox-verify-miss-'));
writeFileSync(join(sandboxVerifyMissRoot, 'package.json'), JSON.stringify({ name: 'p04-verify-miss', type: 'module' }));
writeFileSync(join(sandboxVerifyMissRoot, 'input.txt'), 'fresh-verify');
writeFileSync(join(sandboxVerifyMissRoot, 'plugin.mjs'), readFileSync(join(sandboxRoot, 'plugin.mjs'), 'utf8'));
const verifyMissConfig = { ...config, root: sandboxVerifyMissRoot };
const sandboxVerifyMiss = await runIntegrations(verifyMissConfig, { pluginCacheMode: 'verify' });
assert.equal(sandboxVerifyMiss.designSystems[0]?.system.tokens['meta.cache']?.value, 'fresh-verify');
await sandboxVerifyMiss.runHook('close', { root: sandboxVerifyMissRoot });
assert.equal(existsSync(join(sandboxVerifyMissRoot, '.vx', 'cache', 'plugins')), false);

// A cache miss in verify mode is allowed but must stay non-mutating.
mkdirSync(join(sandboxRoot, '.vx', 'cache', 'plugins'), { recursive: true });
for (const name of readdirSync(sandboxCacheDir)) writeFileSync(join(sandboxCacheDir, name), '"fresh-new"\n');
const verified = await runIntegrations(config, { pluginCacheMode: 'verify' });
assert.equal(verified.designSystems[0]?.system.tokens['meta.cache']?.value, 'fresh-new');
await verified.runHook('close', { root: sandboxRoot });


console.log('P0.4 plugin cache trust-mint barrier: PASS');
