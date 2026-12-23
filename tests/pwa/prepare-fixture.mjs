import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pwaFixtureRoot } from './fixture-path.mjs';

const root = resolve(import.meta.dirname, '../..');
const nonce = `${Date.now()}-${Math.random()}`;
const workerModule = await import(`${pathToFileURL(join(root, 'packages/bundler/dist/service-workers.js')).href}?p14=${nonce}`);
const deploymentModule = await import(`${pathToFileURL(join(root, 'packages/bundler/dist/pwa-deployment.js')).href}?p14=${nonce}`);

rmSync(pwaFixtureRoot, { recursive: true, force: true });
mkdirSync(pwaFixtureRoot, { recursive: true });

for (const version of ['v1', 'v2']) buildVersion(version);
writeFileSync(join(pwaFixtureRoot, 'READY'), 'P14\n');
console.log(`VX PWA P14 browser fixture prepared at ${pwaFixtureRoot}`);

function buildVersion(version) {
  const directory = join(pwaFixtureRoot, version);
  mkdirSync(join(directory, 'assets'), { recursive: true });
  mkdirSync(join(directory, 'runtime'), { recursive: true });

  const jsBody = Buffer.from(`window.__VX_PWA_FIXTURE_VERSION__=${JSON.stringify(version)};\n`, 'utf8');
  const cssBody = Buffer.from(`:root{--vx-p14:${version === 'v1' ? '1' : '2'}}\n`, 'utf8');
  const iconBody = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96"/><text x="256" y="300" text-anchor="middle" font-size="180" fill="white">VX</text></svg>\n`, 'utf8');
  const appHash = sha256(jsBody).slice(0, 12);
  const cssHash = sha256(cssBody).slice(0, 12);
  const iconHash = sha256(iconBody).slice(0, 12);
  const appPath = `/assets/app.${appHash}.js`;
  const cssPath = `/assets/app.${cssHash}.css`;
  const iconPath = `/assets/icon.${iconHash}.svg`;

  write(directory, appPath, jsBody);
  write(directory, cssPath, cssBody);
  write(directory, iconPath, iconBody);
  writeFileSync(join(directory, 'runtime/runtime-image.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64"/><text x="5" y="35" fill="white">${version}</text></svg>\n`);

  const assets = [
    asset('app-script', `fixture/${version}/app.js`, appPath, 'script', jsBody, true, true),
    asset('app-style', `fixture/${version}/app.css`, cssPath, 'css', cssBody, true, true),
    asset('app-icon', `fixture/${version}/icon.svg`, iconPath, 'icon', iconBody, true, true)
  ];
  const assetManifest = Object.freeze({ version: 1, algorithm: false, assets: Object.freeze(assets), bySource: Object.freeze(Object.fromEntries(assets.map((entry) => [entry.sourcePath, entry.publicPath]))) });
  const configurationRevision = `sha256:${sha256(Buffer.from(`vx-pwa-p14:${version}:configuration`, 'utf8'))}`;
  const descriptor = Object.freeze({
    src: '/vx-service-worker.js',
    scope: '/',
    type: 'classic',
    updateViaCache: 'none',
    revision: configurationRevision,
    precache: Object.freeze({ strategy: 'critical', additionalAssets: Object.freeze([]), maxEntries: 16, maxBytes: 4 * 1024 * 1024, maxAssetBytes: 2 * 1024 * 1024 }),
    runtimeCache: Object.freeze({ rules: Object.freeze([
      Object.freeze({ resource: 'image', strategy: 'cache-first', maxEntries: 8, maxBytes: 2 * 1024 * 1024, maxResponseBytes: 512 * 1024, maxAgeSeconds: 3600 })
    ]) }),
    offline: Object.freeze({ fallback: '/offline', strategy: 'network-first', networkTimeoutMs: 250, documents: Object.freeze({ maxEntries: 8, maxBytes: 4 * 1024 * 1024, maxDocumentBytes: 512 * 1024, maxAgeSeconds: 3600 }) }),
    updates: Object.freeze({ strategy: 'prompt', coordinationTimeoutMs: 1000 })
  });
  const routes = Object.freeze({ routes: Object.freeze([
    Object.freeze({ id: 'offline', path: '/offline', pagePath: 'tests/pwa/offline.vx', policy: Object.freeze({ cache: Object.freeze({ scope: 'public' }) }) }),
    Object.freeze({ id: 'products', path: '/products', pagePath: 'tests/pwa/products.vx', policy: Object.freeze({ cache: Object.freeze({ scope: 'public' }) }) })
  ]) });
  const built = workerModule.writeServiceWorkerArtifacts(directory, [descriptor], assetManifest, routes);
  if (!built) throw new Error(`P14 failed to emit ${version} Service Worker.`);
  writeFileSync(join(directory, 'registration.js'), `${workerModule.serviceWorkerClientRegistrationSource([descriptor]).join('\n')}\n`);
  writeFileSync(join(directory, 'manifest.webmanifest'), `${JSON.stringify({
    name: `VX P14 ${version}`,
    short_name: 'VX P14',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#111111',
    icons: [
      { src: iconPath, sizes: '192x192', type: 'image/svg+xml', purpose: 'any' },
      { src: iconPath, sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' }
    ]
  }, null, 2)}\n`);
  const deployment = deploymentModule.writePWADeploymentManifest('node', directory, assetManifest);
  if (!deployment) throw new Error(`P14 failed to emit ${version} deployment manifest.`);
  writeFileSync(join(directory, 'fixture-meta.json'), `${JSON.stringify({ version, configurationRevision, effectiveRevision: built.effectiveRevision, appPath, cssPath, iconPath, runtimeImagePath: '/runtime/runtime-image.svg', deployment: relative(directory, deployment.path) }, null, 2)}\n`);
}

function asset(id, sourcePath, publicPath, kind, bytes, immutable, critical) {
  return Object.freeze({ id, sourcePath, outputPath: publicPath.slice(1), publicPath, kind, bytes: bytes.byteLength, contentHash: sha256(bytes), immutable, critical });
}
function write(rootDir, publicPath, bytes) { writeFileSync(join(rootDir, publicPath.slice(1)), bytes); }
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
