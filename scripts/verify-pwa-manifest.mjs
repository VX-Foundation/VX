import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const packageRoot = join(root, 'packages/pwa');
const packageJson = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
assert.equal(packageJson.name, '@vx-foundation/pwa');
assert.equal(packageJson.sideEffects, false);
assert.deepEqual(packageJson.dependencies, { '@vx-foundation/types': 'workspace:*', '@vx-foundation/runtime': 'workspace:*', '@vx-foundation/shared': 'workspace:*' });
assert.ok(packageJson.exports?.['./config']);
assert.ok(packageJson.exports?.['./contract']);

const rootPackage = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
assert.equal(rootPackage.dependencies?.['@vx-foundation/pwa'], undefined, 'PWA must remain optional');
const pluginRegistrySource = readFileSync(join(root, 'packages/plugins/src/registry.ts'), 'utf8');
assert.ok(pluginRegistrySource.includes("module: '@vx-foundation/pwa'"), 'official plugin discovery must advertise PWA');
for (const template of ['basic', 'starter', 'fullstack', 'library']) {
  const manifest = JSON.parse(readFileSync(join(root, 'packages/cli/templates', template, 'package.json'), 'utf8'));
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    assert.equal(manifest[field]?.['@vx-foundation/pwa'], undefined, `template '${template}' must not install PWA automatically`);
  }
}
for (const file of walk(join(root, 'packages/pwa/src'))) {
  const source = readFileSync(file, 'utf8');
  const normalizedFile = file.replaceAll('\\', '/');
  assert.ok(!source.includes('caches.open('), `browser cache ownership must stay bundler-generated (${file})`);
  if (!normalizedFile.endsWith('/push.ts')) assert.ok(!source.includes('PushManager'), `PushManager must stay isolated to the optional P8 push submodule (${file})`);
  if (!normalizedFile.endsWith('/notifications.ts')) assert.ok(!source.includes('Notification.requestPermission'), `notification permission must stay isolated to the optional P8 notifications submodule (${file})`);
}

const dist = join(packageRoot, 'dist/index.js');
assert.ok(existsSync(dist), 'packages/pwa must be built before verification');
const nonce = Date.now();
const pwaModule = await import(`${pathToFileURL(dist).href}?verify=${nonce}`);
const configModule = await import(`${pathToFileURL(join(packageRoot, 'dist/config.js')).href}?verify=${nonce}`);
const foundationModule = await import(`${pathToFileURL(join(packageRoot, 'dist/foundation.js')).href}?verify=${nonce}`);
const manifestModule = await import(`${pathToFileURL(join(packageRoot, 'dist/manifest.js')).href}?verify=${nonce}`);
const { default: pwaIntegration, PWA_CONTRACT_VERSION, PWA_FOUNDATION_ARTIFACT, PWA_MANIFEST_ARTIFACT, PWA_P2_CAPABILITIES } = pwaModule;
const { normalizePWAOptions, pwa, pwaGrant } = configModule;
const { verifyPWAFoundationArtifact } = foundationModule;
const { createPWAManifest, snapshotPWAConfig } = manifestModule;

assert.equal(PWA_CONTRACT_VERSION, 1);
assert.equal(pwaModule.PWA_PACKAGE_VERSION, packageJson.version);
assert.equal(PWA_FOUNDATION_ARTIFACT, 'vx.pwa.json');
assert.equal(PWA_MANIFEST_ARTIFACT, 'client/manifest.webmanifest');
assert.equal(PWA_P2_CAPABILITIES.foundation, 'active');
assert.equal(PWA_P2_CAPABILITIES.manifest, 'active');
assert.equal(PWA_P2_CAPABILITIES['service-worker'], 'active');
for (const capability of ['precache','runtime-cache','offline','updates','installability','push','notifications','background','security-storage']) {
  assert.equal(PWA_P2_CAPABILITIES[capability], 'planned', `${capability} must remain planned in P2`);
}

const defaults = normalizePWAOptions();
assert.equal(defaults.enabled, true);
assert.equal(defaults.display, 'standalone');
assert.equal(defaults.icons, 'auto');
assert.deepEqual(defaults.serviceWorker, { updateViaCache: 'none' });
assert.equal(defaults.precache.strategy, 'critical');
assert.notEqual(defaults.runtimeCache, false);
assert.deepEqual(defaults.runtimeCache.rules.map((rule) => rule.resource), ['image', 'font']);
assert.throws(() => normalizePWAOptions({ unknown: true }), /VX_PWA_UNKNOWN_OPTION/);
assert.throws(() => normalizePWAOptions({ icons: [{ src: 'https:\/\/example.com/icon.png' }] }), /relative to the configured public directory/);
assert.throws(() => normalizePWAOptions({ scope: 'https://example.com/' }), /root-relative/);
assert.deepEqual(pwaGrant(), {
  capabilities: ['build', 'emit-file', 'document-metadata', 'service-worker'],
  permissions: ['write-output'],
  outputWrite: ['vx.pwa.json', 'client/manifest.webmanifest']
});
assert.equal(pwa().name, '@vx-foundation/pwa');

const buildResult = mockBuildResult();
const normalized = normalizePWAOptions({
  precache: false,
  runtimeCache: false,
  themeColor: '#091640',
  backgroundColor: '#ffffff',
  shortcuts: [{ name: 'Dashboard', url: '/app/dashboard', icons: [{ src: 'pwa-192x192.png' }] }]
});
const snapshot = snapshotPWAConfig({
  site: 'https://example.com/app/',
  seo: { title: 'VX App', description: 'VX PWA', language: 'en' },
  build: { assets: { publicDir: 'public' } }
});
const firstManifest = createPWAManifest(normalized, snapshot, buildResult);
const secondManifest = createPWAManifest(normalized, snapshot, buildResult);
assert.equal(firstManifest.serialized, secondManifest.serialized, 'manifest serialization must be deterministic');
assert.equal(firstManifest.artifact.fingerprint, secondManifest.artifact.fingerprint, 'manifest fingerprint must be deterministic');
assert.match(firstManifest.artifact.fingerprint, /^sha256:[a-f0-9]{64}$/);
assert.equal(firstManifest.manifest.name, 'VX App');
assert.equal(firstManifest.manifest.start_url, '/app/');
assert.equal(firstManifest.manifest.scope, '/app/');
assert.deepEqual(firstManifest.manifest.icons.map(({ sizes, purpose }) => [sizes, purpose]), [
  ['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']
]);
assert.ok(firstManifest.manifest.icons.every((icon) => icon.src.startsWith('/assets/')), 'manifest icons must use published asset URLs');
assert.equal(firstManifest.diagnostics.length, 0);
assert.throws(() => createPWAManifest(normalizePWAOptions({ name: 'X', scope: '/app/', startUrl: '/outside/' }), snapshot, buildResult), /VX_PWA_START_URL_OUTSIDE_SCOPE/);
assert.throws(() => createPWAManifest(normalizePWAOptions({ name: 'X', scope: '/app/', startUrl: '/app/', shortcuts: [{ name: 'Outside', url: '/outside/' }] }), snapshot, buildResult), /VX_PWA_SHORTCUT_OUTSIDE_SCOPE/);
assert.throws(() => createPWAManifest(normalizePWAOptions({ name: 'X', icons: [{ src: 'missing.png' }] }), snapshot, buildResult), /VX_PWA_ASSET_NOT_FOUND/);

const integration = pwaIntegration({ themeColor: '#091640', precache: false, runtimeCache: false, updates: false });
assert.deepEqual(integration.manifest?.capabilities, ['build', 'emit-file', 'document-metadata', 'service-worker']);
assert.deepEqual(integration.manifest?.permissions, ['write-output']);
assert.equal(integration.manifest?.deterministic, true);
const harness = createHarness();
await integration.setup(harness.context);
assert.deepEqual([...harness.hooks.keys()].sort(), ['buildEnd', 'buildStart', 'configResolved', 'devServerStart']);
await harness.hooks.get('configResolved')?.(hook({ metadata: { config: { site: 'https://example.com/app/', seo: { title: 'VX App' } } } }));
await harness.hooks.get('buildStart')?.(hook());
assert.deepEqual(harness.documentLinks, [{ rel: 'manifest', href: '/manifest.webmanifest' }]);
assert.equal(harness.serviceWorkers.length, 1);
assert.equal(harness.serviceWorkers[0].src, '/vx-service-worker.js');
assert.match(harness.serviceWorkers[0].revision, /^sha256:[a-f0-9]{64}$/);
await harness.hooks.get('buildEnd')?.(hook({ metadata: { result: buildResult } }));
assert.deepEqual(harness.emitted.map((entry) => entry.path).sort(), ['client/manifest.webmanifest', 'vx.pwa.json']);
const manifestText = String(harness.emitted.find((entry) => entry.path === 'client/manifest.webmanifest')?.content ?? '');
assert.equal(JSON.parse(manifestText).name, 'VX App');
const foundation = JSON.parse(String(harness.emitted.find((entry) => entry.path === 'vx.pwa.json')?.content ?? '{}'));
assert.ok(verifyPWAFoundationArtifact(foundation));
assert.equal(foundation.phase, 'security-storage-governance');
assert.equal(foundation.capabilities['security-storage'], 'active');
assert.equal(foundation.capabilities.precache, 'disabled');
assert.equal(foundation.capabilities.manifest, 'active');
assert.equal(foundation.capabilities['service-worker'], 'active');
assert.match(foundation.manifest.fingerprint, /^sha256:[a-f0-9]{64}$/);
assert.ok(harness.diagnostics.some((diagnostic) => diagnostic.code === 'VX_PWA_RUNTIME_CACHE_ACTIVE'));

const disabled = pwaIntegration({ enabled: false });
const disabledHarness = createHarness();
await disabled.setup(disabledHarness.context);
assert.equal(disabledHarness.hooks.size, 0);
assert.equal(disabledHarness.emitted.length, 0);
assert.ok(disabledHarness.diagnostics.some((diagnostic) => diagnostic.code === 'VX_PWA_DISABLED'));

const typeSource = readFileSync(join(root, 'packages/types/src/config.ts'), 'utf8');
const hostSource = readFileSync(join(root, 'packages/plugins/src/host.ts'), 'utf8');
const runtimeDocument = readFileSync(join(root, 'packages/runtime/src/server-platform/document.ts'), 'utf8');
const buildSource = readFileSync(join(root, 'packages/bundler/src/build.ts'), 'utf8');
assert.ok(typeSource.includes("rel: 'manifest'"), 'Plugin API must expose a typed manifest document link');
assert.ok(typeSource.includes("'document-metadata'"), 'Plugin API must use document-metadata capability');
assert.ok(hostSource.includes("requireCapability('document-metadata')"), 'document metadata must be capability-gated');
assert.ok(runtimeDocument.includes('renderDocumentLink'), 'SSR document rendering must render registered document links');
assert.ok(buildSource.includes('writeDocumentLinkManifest'), 'build must persist document-link metadata for deployment adapters');

console.log('VX PWA Manifest + Icons compatibility verification passed under P2.');

function hook(overrides = {}) {
  return { root, outDir: 'dist', mode: 'production', adapter: 'node', targets: ['browser'], signal: new AbortController().signal, metadata: {}, ...overrides };
}
function mockBuildResult() {
  const assets = [
    { sourcePath: 'public/pwa-192x192.png', publicPath: '/assets/pwa-192.hash.png', metadata: { width: 192, height: 192, format: 'png', mediaType: 'image/png' } },
    { sourcePath: 'public/pwa-512x512.png', publicPath: '/assets/pwa-512.hash.png', metadata: { width: 512, height: 512, format: 'png', mediaType: 'image/png' } },
    { sourcePath: 'public/pwa-maskable-512x512.png', publicPath: '/assets/pwa-maskable.hash.png', metadata: { width: 512, height: 512, format: 'png', mediaType: 'image/png' } }
  ];
  return { assets: { assets, bySource: Object.fromEntries(assets.map((asset) => [asset.sourcePath, asset.publicPath])) }, pwaSecurity: {
    schema: 'vx.pwa-security', version: 1, scope: '/app/', scopeFingerprint: 'a'.repeat(20), origin: 'same-origin', updateURL: '/vx-service-worker.js', updateViaCache: 'none',
    configurationRevision: `sha256:${'1'.repeat(64)}`, effectiveRevision: `sha256:${'2'.repeat(64)}`, scriptFingerprintAlgorithm: 'sha256', scriptFingerprint: `sha256:${'3'.repeat(64)}`,
    cacheKey: { method: 'GET-only', query: 'denied', fragment: 'denied', credentialsMaterial: 'excluded', normalization: 'origin-plus-canonical-path' },
    privateResponses: { default: 'deny', authorization: 'deny', credentialed: 'explicit-public-only', setCookie: 'deny-when-observable', vary: 'empty-only' },
    storage: { schemaVersion: 1, registryCacheName: 'vx-pwa-security-registry-' + 'a'.repeat(20), maxManagedCaches: 32, maxManagedBytes: 0, currentCaches: [], migration: 'scope-registry-plus-fingerprinted-cache-names', purge: 'explicit-current-scope-registry' },
    integrity: { algorithm: 'sha256', precache: 'build-fingerprint-plus-read-verification', runtimeCache: 'entry-digest', offlineDocuments: 'entry-digest' },
    rollback: { installFailure: 'previous-active-worker-retained', activationFailure: 'previous-active-worker-retained', staleCacheDeletion: 'coordinated-after-activation' },
    diagnostics: { transport: 'service-worker-message-to-window-event', dedupe: 'code-plus-path-plus-resource', codes: ['VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED'] }
  } };
}
function createHarness() {
  const hooks = new Map();
  const diagnostics = [];
  const emitted = [];
  const documentLinks = [];
  const serviceWorkers = [];
  const context = {
    root,
    addRouteMiddleware() { throw new Error('PWA P1 must not register route middleware.'); },
    transformView() { throw new Error('PWA P1 must not transform views.'); },
    registerAdapter() { throw new Error('PWA P1 must not register adapters.'); },
    registerHook(name, callback) { hooks.set(name, callback); },
    addDiagnostic(diagnostic) { diagnostics.push(diagnostic); },
    registerDocumentLink(link) { documentLinks.push(Object.freeze({ ...link })); },
    registerServiceWorker(worker) { serviceWorkers.push(Object.freeze({ ...worker })); },
    emitFile(path, content) { emitted.push({ path, content }); },
    publishDesignSystem() { throw new Error('PWA P1 must not publish Design Systems.'); },
    readProjectFile() { throw new Error('PWA P1 has no read-project permission.'); },
    cache(_key, factory) { return Promise.resolve(factory()); }
  };
  return { context, hooks, diagnostics, emitted, documentLinks, serviceWorkers };
}
function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}
