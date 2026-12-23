import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const nonce = `${Date.now()}-${Math.random()}`;
const bundler = await moduleFrom('packages/bundler/dist/index.js');
const deploymentInternals = await moduleFrom('packages/bundler/dist/pwa-deployment.js');
const deploymentApi = await moduleFrom('packages/pwa/dist/deployment.js');
const serverNode = await moduleFrom('packages/server/dist/node.js');

const SW = 'no-cache';
const MANIFEST = 'public, max-age=0, must-revalidate';
const IMMUTABLE = 'public, max-age=31536000, immutable';
const METADATA = 'no-cache';

const fixture = createFixture('node');
try {
  const manifest = bundler.createPWADeploymentManifest('node', fixture.clientDir, fixture.assetManifest);
  assert.ok(manifest, 'P13 deployment manifest was not generated for a PWA output.');
  assert.equal(manifest.serviceWorker.cacheControl, SW);
  assert.equal(manifest.manifest.cacheControl, MANIFEST);
  assert.equal(manifest.immutableAssets.cacheControl, IMMUTABLE);
  assert.equal(manifest.metadata.cacheControl, METADATA);
  assert.equal(manifest.defaultStatic.cacheControl, MANIFEST);
  assert.equal(manifest.validation.mode, 'fail-closed');
  assert.deepEqual(manifest.immutableAssets.samples, ['/assets/app.abcd1234.js']);
  assert.equal(bundler.validatePWADeploymentManifest(manifest).schema, 'vx.pwa-deployment');
  assert.throws(() => bundler.validatePWADeploymentManifest({ ...manifest, metadata: { ...manifest.metadata, paths: [...manifest.metadata.paths, '/arbitrary.json'] } }), /VX_PWA_DEPLOYMENT_MANIFEST_INVALID/);
  assert.throws(() => deploymentApi.parsePWADeploymentArtifact({ ...manifest, rules: [...manifest.rules, { kind: 'metadata', pattern: '/arbitrary.json', cacheControl: 'no-cache', required: true, rationale: 'tampered' }] }), /VX_PWA_DEPLOYMENT_DESCRIPTOR_INVALID/);

  const portable = bundler.renderPortableHeaders(manifest);
  for (const phrase of ['/vx-service-worker.js', 'Cache-Control: no-cache', '/manifest.webmanifest', 'Cache-Control: public, max-age=0, must-revalidate', '/assets/*', 'Cache-Control: public, max-age=31536000, immutable']) {
    assert.ok(portable.includes(phrase), `_headers output missing '${phrase}'.`);
  }
  assert.ok(!/^\/\*$/m.test(portable), 'Portable _headers must not emit a broad /* Cache-Control rule that can merge with immutable assets.');
  const merged = deploymentInternals.mergePortableHeaders('/robots.txt\n  X-Robots-Tag: noindex\n', manifest);
  assert.ok(merged.includes('X-Robots-Tag: noindex'));
  assert.throws(() => deploymentInternals.mergePortableHeaders('/*\n  Cache-Control: no-store\n', manifest), /VX_PWA_DEPLOYMENT_CUSTOM_CACHE_CONTROL_CONFLICT/);

  const vercel = bundler.vercelHeaderRoutes(manifest);
  assert.ok(vercel.length > 4);
  assert.ok(vercel.every((route) => route.continue === true));
  assert.ok(vercel.some((route) => route.headers?.['Cache-Control'] === IMMUTABLE));
  assert.ok(!vercel.some((route) => route.src === '/(.*)' && route.headers), 'Vercel P13 must not shadow the application fallback with a broad Cache-Control route.');

  assert.equal(bundler.deploymentCacheControlForPath(manifest, '/vx-service-worker.js'), SW);
  assert.equal(bundler.deploymentCacheControlForPath(manifest, '/manifest.webmanifest'), MANIFEST);
  assert.equal(bundler.deploymentCacheControlForPath(manifest, '/vx.pwa-security.json'), METADATA);
  assert.equal(bundler.deploymentCacheControlForPath(manifest, '/assets/app.abcd1234.js'), IMMUTABLE);
  assert.equal(bundler.deploymentCacheControlForPath(manifest, '/about/index.html'), MANIFEST);

  await verifyManifestOnlyDeployment(bundler, deploymentApi);
  await verifyNodeStaticHandler(serverNode, bundler, manifest);
  await verifyOfficialAdapters(bundler);
  await verifyPostDeployValidator(deploymentApi, manifest);
} finally {
  fixture.cleanup();
}

const packageJson = JSON.parse(readFileSync(join(root, 'packages/pwa/package.json'), 'utf8'));
assert.equal(packageJson.exports?.['./deployment']?.types, './dist/deployment.d.ts');
const integration = readFileSync(join(root, 'packages/pwa/src/index.ts'), 'utf8');
assert.ok(integration.includes('VX_PWA_PRODUCTION_DEPLOYMENT_POLICY_ACTIVE'));
const nodeServerTemplate = `${readFileSync(join(root, 'packages/bundler/src/plugin.ts'), 'utf8')}\n${readFileSync(join(root, 'packages/bundler/src/plugin-entry-modules.ts'), 'utf8')}`;
assert.ok(nodeServerTemplate.includes('vx.pwa-deployment.json') && nodeServerTemplate.includes('deploymentCacheControl('), 'Generated Node server must consume the P13 deployment contract.');

const buildSource = readFileSync(join(root, 'packages/bundler/src/build.ts'), 'utf8');
const coreSource = readFileSync(join(root, 'packages/core/src/index.ts'), 'utf8');
const pluginHostSource = readFileSync(join(root, 'packages/plugins/src/host.ts'), 'utf8');
const beforeDeploymentIndex = buildSource.indexOf('await lifecycle.beforeDeployment({ ...prepared');
const finalizeIndex = buildSource.indexOf('await finalizeApplicationDeployment(options, prepared)');
const deploymentManifestIndex = buildSource.indexOf('writePWADeploymentManifest(options.adapter.name, clientDir, prepared.assets)');
const adapterIndex = buildSource.indexOf('await runConfiguredAdapter(options, {', deploymentManifestIndex);
assert.ok(beforeDeploymentIndex >= 0 && finalizeIndex > beforeDeploymentIndex, 'P13 requires integration buildEnd outputs before deployment finalization.');
assert.ok(deploymentManifestIndex >= 0 && adapterIndex > deploymentManifestIndex, 'P13 deployment manifest must exist before the adapter snapshots the client output.');
assert.ok(coreSource.includes('beforeDeployment: async (prepared) =>') && coreSource.includes("context.runHook('buildEnd'"), 'Core must route integration buildEnd through the pre-deployment lifecycle boundary.');
assert.ok(pluginHostSource.includes("'client/vx.pwa-deployment.json'"), 'Plugins must not be able to overwrite the framework-owned P13 deployment contract.');

console.log('VX PWA Production & Deployment P13 verification passed.');

async function verifyManifestOnlyDeployment(bundler, deploymentApi) {
  const fixture = createFixture('static');
  try {
    rmSync(join(fixture.clientDir, 'vx-service-worker.js'), { force: true });
    for (const name of ['vx.service-worker.json','vx.precache.json','vx.runtime-cache.json','vx.offline.json','vx.updates.json','vx.pwa-security.json']) rmSync(join(fixture.clientDir, name), { force: true });
    const manifestOnly = bundler.createPWADeploymentManifest('static', fixture.clientDir, fixture.assetManifest);
    assert.ok(manifestOnly, 'Manifest-only PWA must still receive P13 deployment governance.');
    assert.equal(manifestOnly.serviceWorker, false);
    assert.equal(manifestOnly.validation.serviceWorker, 'not-applicable');
    assert.deepEqual(manifestOnly.metadata.paths, ['/vx.pwa-deployment.json']);
    assert.ok(!manifestOnly.rules.some((rule) => rule.kind === 'service-worker'));
    assert.ok(!bundler.renderPortableHeaders(manifestOnly).includes('/vx-service-worker.js'));
    const result = await deploymentApi.validatePWADeployment('https://example.test/', { artifact: manifestOnly, fetch: fakeFetch(manifestOnly, {}) });
    assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
    assert.ok(!result.checked.includes('/vx-service-worker.js'), 'Manifest-only PWA validation must not probe an absent Service Worker.');
  } finally { fixture.cleanup(); }
}

async function verifyNodeStaticHandler(serverNode, bundler, manifest) {
  const directory = mkdtempSync(join(tmpdir(), 'vx-pwa-p13-node-'));
  try {
    mkdirSync(join(directory, 'assets'), { recursive: true });
    for (const [file, body] of [
      ['vx-service-worker.js', 'self.addEventListener("fetch",()=>{});'],
      ['manifest.webmanifest', '{}'],
      ['vx.pwa-security.json', '{}'],
      ['assets/app.abcd1234.js', 'console.log("immutable");'],
      ['index.html', '<!doctype html>']
    ]) {
      const target = join(directory, file); mkdirSync(resolve(target, '..'), { recursive: true }); writeFileSync(target, body);
    }
    const handler = serverNode.createStaticFileHandler({
      root: directory,
      immutablePrefix: '/assets/',
      cacheControl: ({ pathname, defaultCacheControl }) => bundler.deploymentCacheControlForPath(manifest, pathname) ?? defaultCacheControl
    });
    const sw = await handler(new Request('https://example.test/vx-service-worker.js'));
    assert.equal(sw.status, 200); assert.equal(sw.headers.get('cache-control'), SW);
    const etag = sw.headers.get('etag'); assert.ok(etag);
    const sw304 = await handler(new Request('https://example.test/vx-service-worker.js', { headers: { 'if-none-match': etag } }));
    assert.equal(sw304.status, 304); assert.equal(sw304.headers.get('cache-control'), SW, '304 must preserve the P13 Service Worker cache policy.');
    const app = await handler(new Request('https://example.test/assets/app.abcd1234.js', { method: 'HEAD' }));
    assert.equal(app.headers.get('cache-control'), IMMUTABLE);
    const webmanifest = await handler(new Request('https://example.test/manifest.webmanifest', { method: 'HEAD' }));
    assert.equal(webmanifest.headers.get('cache-control'), MANIFEST);
    const metadata = await handler(new Request('https://example.test/vx.pwa-security.json', { method: 'HEAD' }));
    assert.equal(metadata.headers.get('cache-control'), METADATA);
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

async function verifyOfficialAdapters(bundler) {
  for (const name of ['vercel', 'netlify', 'cloudflare-workers', 'cloudflare-pages', 'static']) {
    const fixture = createFixture(name);
    try {
      if (name === 'static') {
        mkdirSync(join(fixture.outDir, 'server'), { recursive: true });
        writeFileSync(join(fixture.outDir, 'server', 'vx-server.mjs'), `export const routes=[]; export function createVXServerApplication(){ return { async render(){ return new Response('Not Found',{status:404}); } }; }\n`);
      }
      const result = await bundler.runDeploymentAdapter(name, {
        outDir: fixture.outDir,
        clientDir: fixture.clientDir,
        serverEntry: fixture.serverEntry,
        edgeEntry: fixture.edgeEntry,
        clientEntry: '/assets/app.abcd1234.js',
        options: {}
      });
      assert.equal(new Set(result.files.map((file) => resolve(file))).size, result.files.length, `${name} deployment returned duplicate file entries.`);
      if (name === 'vercel') {
        const config = JSON.parse(readFileSync(join(fixture.outDir, 'deploy/vercel/.vercel/output/config.json'), 'utf8'));
        assert.ok(config.routes.some((route) => route.headers?.['Cache-Control'] === SW && route.continue === true));
        assert.ok(config.routes.some((route) => route.headers?.['Cache-Control'] === IMMUTABLE && route.continue === true));
      } else if (name === 'netlify') {
        const headers = readFileSync(join(fixture.outDir, 'deploy/netlify/public/_headers'), 'utf8');
        assertPortableHeaders(headers);
      } else if (name === 'cloudflare-workers' || name === 'cloudflare-pages') {
        const directory = join(fixture.outDir, 'deploy', name);
        const headers = readFileSync(join(directory, 'assets/_headers'), 'utf8');
        assertPortableHeaders(headers);
        const wrangler = JSON.parse(readFileSync(join(directory, 'wrangler.jsonc'), 'utf8'));
        assert.equal(wrangler.assets.directory, './assets');
      } else if (name === 'static') {
        const headers = readFileSync(join(fixture.outDir, 'deploy/static/_headers'), 'utf8');
        assertPortableHeaders(headers);
      }
    } finally { fixture.cleanup(); }
  }
}

async function verifyPostDeployValidator(api, manifest) {
  assert.equal(api.PWA_DEPLOYMENT_HREF, '/vx.pwa-deployment.json');
  const normalized = api.parsePWADeploymentArtifact(manifest);
  assert.equal(normalized.schema, 'vx.pwa-deployment');
  const good = await api.validatePWADeployment('https://example.test/app/', { fetch: fakeFetch(manifest, {}) });
  assert.equal(good.ok, true, JSON.stringify(good.diagnostics));
  assert.ok(good.checked.includes('/vx.pwa-deployment.json'), 'P13 must verify the deployment descriptor response policy too.');
  api.assertPWADeployment(good);

  const reordered = await api.validatePWADeployment('https://example.test/', { fetch: fakeFetch(manifest, { '/assets/app.abcd1234.js': 'immutable, max-age=31536000, public' }) });
  assert.equal(reordered.ok, true, 'Cache-Control directive order must not produce a false deployment failure.');

  const badSW = await api.validatePWADeployment('https://example.test/', { fetch: fakeFetch(manifest, { '/vx-service-worker.js': 'public, max-age=31536000, immutable' }) });
  assert.equal(badSW.ok, false);
  assert.ok(badSW.diagnostics.some((entry) => entry.code === 'VX_PWA_DEPLOYMENT_SERVICE_WORKER_CACHE_INVALID'));
  assert.throws(() => api.assertPWADeployment(badSW), /VX_PWA_DEPLOYMENT_SERVICE_WORKER_CACHE_INVALID/);

  const badDescriptor = await api.validatePWADeployment('https://example.test/', { fetch: fakeFetch(manifest, { '/vx.pwa-deployment.json': 'public, max-age=3600' }) });
  assert.ok(badDescriptor.diagnostics.some((entry) => entry.code === 'VX_PWA_DEPLOYMENT_METADATA_CACHE_INVALID' && entry.resource === '/vx.pwa-deployment.json'));
}

function fakeFetch(manifest, overrides) {
  return async (input, init = {}) => {
    const pathname = new URL(input).pathname;
    const expected = pathname === '/vx-service-worker.js' ? SW
      : pathname === '/manifest.webmanifest' ? MANIFEST
      : pathname.startsWith('/assets/') ? IMMUTABLE
      : METADATA;
    const headers = new Headers({ 'cache-control': overrides[pathname] ?? expected });
    if ((init.method ?? 'GET') === 'GET' && pathname === '/vx.pwa-deployment.json') return { ok: true, status: 200, headers, async json() { return manifest; } };
    return { ok: true, status: 200, headers };
  };
}

function assertPortableHeaders(value) {
  assert.ok(value.includes('/vx-service-worker.js') && value.includes('Cache-Control: no-cache'));
  assert.ok(value.includes('/manifest.webmanifest') && value.includes(MANIFEST));
  assert.ok(value.includes('/assets/*') && value.includes(IMMUTABLE));
  assert.ok(!/^\/\*$/m.test(value));
}

function createFixture(adapter) {
  const outDir = mkdtempSync(join(tmpdir(), `vx-pwa-p13-${adapter}-`));
  const clientDir = join(outDir, 'client');
  const runtimeDir = join(outDir, 'fixture-runtime');
  mkdirSync(join(clientDir, 'assets'), { recursive: true });
  mkdirSync(runtimeDir, { recursive: true });
  writeFileSync(join(clientDir, 'vx-service-worker.js'), 'self.addEventListener("fetch",()=>{});\n');
  writeFileSync(join(clientDir, 'manifest.webmanifest'), '{}\n');
  for (const name of ['vx.service-worker.json','vx.precache.json','vx.runtime-cache.json','vx.offline.json','vx.updates.json','vx.pwa-security.json']) writeFileSync(join(clientDir, name), '{}\n');
  writeFileSync(join(clientDir, 'assets/app.abcd1234.js'), 'console.log("p13");\n');
  const serverEntry = join(runtimeDir, 'server.mjs');
  const edgeEntry = join(runtimeDir, 'edge.mjs');
  writeFileSync(serverEntry, 'export default function create(){ return { async handle(){ return new Response("ok"); } }; }\n');
  writeFileSync(edgeEntry, 'export default function create(){ return { async handle(){ return new Response("ok"); } }; }\n');
  const assetManifest = { assets: [{ immutable: true, publicPath: '/assets/app.abcd1234.js' }] };
  const written = bundler.writePWADeploymentManifest(adapter, clientDir, assetManifest);
  assert.ok(written && existsSync(written.path));
  return { outDir, clientDir, serverEntry, edgeEntry, assetManifest, cleanup: () => rmSync(outDir, { recursive: true, force: true }) };
}

async function moduleFrom(relative) { return import(`${pathToFileURL(join(root, relative)).href}?p13=${nonce}`); }
