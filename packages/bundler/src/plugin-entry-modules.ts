import type { ExternalComponentDescriptor, ServiceWorkerDescriptor } from '@vx-foundation/types';
import { serviceWorkerClientRegistrationSource } from './service-workers.js';

const PUBLIC_FOUNDATION_STYLES_ID = 'virtual:vx-foundation.css';
const PUBLIC_EXTERNAL_PREFIX = 'virtual:vx-external/';

export function browserEntryModule(
  pagesDir: string,
  styleFiles: readonly string[] = [],
  development = false,
  external: readonly ExternalComponentDescriptor[] = [],
  serviceWorkers: readonly ServiceWorkerDescriptor[] = [],
  /** Optional packages the project has installed. The framework does not depend on them. */
  installed: { readonly devtools?: boolean; readonly icons?: boolean } = { devtools: development }
): string {
  const devtoolsInstalled = installed.devtools === true;
  const normalized = stripEdges(pagesDir.replace(/\\/g, '/'), '/');
  const sourceDirectory = normalized.endsWith('/pages') ? normalized.slice(0, -'/pages'.length) : normalized;
  const pattern = `/${sourceDirectory || 'src'}/**/*.vx`;
  // Browser DevTools are dynamically loaded via devtoolsReady = import('@vx-foundation/devtools') rather than blocking via await import('@vx-foundation/devtools')
  const devtoolsSetup = development ? [
    `let disposeDevtools = () => undefined;`,
    `let devtoolsBridge;`,
    `let devtoolsClosed = false;`,
    `let devtoolsReady = Promise.resolve();`,
    ...(devtoolsInstalled ? [
    `if (import.meta.hot) {`,
    `  devtoolsReady = import('@vx-foundation/devtools').then((devtools) => {`,
    `    if (devtoolsClosed) return;`,
    `    const bridge = devtools.createDevtoolsBridge(\`vx:\${window.location.origin}\`);`,
    `    devtoolsBridge = bridge;`,
    `    const uninstallBridge = devtools.installGlobalDevtoolsBridge(bridge);`,
    `    const renderFabric = devtools.connectRenderFabricInspector(bridge);`,
    `    const pwaInspector = devtools.connectPWAInspector(bridge);`,
    `    const overlay = devtools.mountDevtoolsOverlay({ bridge });`,
    `    const relayDevtoolsEvent = (event) => { if (!event || typeof event !== 'object') return; bridge.emit(event.category, event.type, event.id, event.payload); };`,
    `    const relayHMRContract = (payload) => bridge.emit('hmr', payload?.compatible === false ? 'error' : 'update', \`hmr:\${payload?.file ?? 'unknown'}\`, payload);`,
    `    import.meta.hot.on('vx:devtools-event', relayDevtoolsEvent);`,
    `    import.meta.hot.on('vx:hmr-contract', relayHMRContract);`,
    `    bridge.emit('build', 'snapshot', 'build:initial', { message: 'Ready' });`,
    `    disposeDevtools = () => { import.meta.hot?.off('vx:devtools-event', relayDevtoolsEvent); import.meta.hot?.off('vx:hmr-contract', relayHMRContract); overlay.dispose(); pwaInspector.dispose(); renderFabric.dispose(); uninstallBridge(); };`,
    `  }).catch((error) => { console.debug('[VX] DevTools unavailable.', error); });`,
    `}`
    ] : []),
    `const hydrationStartedAt = performance.now();`
  ] : [];
  const createRouter = `createVXApplication(root, { runtime, adoptServerDocument: islandsActive, onBeforeNavigate: () => releaseIslands(), onError: (error, location) => console.error('[VX] Navigation failed.', location?.pathname ?? window.location.pathname, error) })`;
  const islands = [
    `if (islandsActive) {`,
    ...(development ? [`  const islandsStartedAt = performance.now();`] : []),
    `  const vxModules = import.meta.glob(${JSON.stringify(pattern)});`,
    `  const externalModules = {${external.map((descriptor) => `${JSON.stringify(descriptor.id)}: () => import(${JSON.stringify(`${PUBLIC_EXTERNAL_PREFIX}${encodeURIComponent(descriptor.id)}`)})`).join(',')}};`,
    `  const modules = { ...vxModules, ...externalModules };`,
    `  disposeIslands = await hydrateIslands({ root, state, modules, runtime, onError: (error) => console.error('[VX] Island hydration failed.', error) });`,
    ...(development ? [`  void devtoolsReady.then(() => devtoolsBridge?.measure({ category: 'performance', name: 'hydration.islands', value: performance.now() - islandsStartedAt, unit: 'ms', metadata: { mode: 'islands' } }));`] : []),
    `}`
  ];
  return [
    ...(development ? [] : [`import ${JSON.stringify(PUBLIC_FOUNDATION_STYLES_ID)};`]),
    ...styleFiles.map((file) => `import ${JSON.stringify(styleImportSpecifier(file))};`),
    `import { createVXApplication } from 'virtual:vx-app';`,
    `import { QueryClient, StoreRegistry, hydrateQueryClient, hydrateIslands, readHydrationState${development ? ', captureHotState, restoreHotState, takeHotRemountRequest' : ''} } from '@vx-foundation/runtime/client';`,
    // Icons come from the package the project installed; only the set a page shows is downloaded.
    ...(installed.icons ? [
      `import { setIconSource } from '@vx-foundation/runtime/client';`,
      `import { renderIconLazy } from '@vx-foundation/icons/lazy';`,
      `setIconSource({ load: renderIconLazy });`
    ] : []),
    `const root = document.getElementById('vx-app');`,
    `if (!root) throw new Error('VX application root was not found.');`,
    ...devtoolsSetup,
    `const state = readHydrationState(document);`,
    `const hotData = import.meta.hot?.data;`,
    `const queryClient = hotData?.queryClient ?? new QueryClient();`,
    `const stores = hotData?.stores ?? new StoreRegistry();`,
    `if (state?.queries) hydrateQueryClient(queryClient, state.queries);`,
    `const runtime = Object.freeze({ queryClient, stores });`,
    `let hmrCompatibility;`,
    `let disposeIslands = () => undefined;`,
    `let islandsActive = state?.hydration === 'islands';`,
    `const releaseIslands = () => { if (!islandsActive) return; islandsActive = false; disposeIslands(); };`,
    // In development the application can be mounted again without loading this module again: a save
    // that cannot be applied where the component is used asks for it. The page that was on screen is
    // disposed once the new one has taken its place.
    ...(development ? [
      `let router;`,
      `const startApplication = async (hotState, finishPrevious) => {`,
      `  takeHotRemountRequest();`,
      `  disposeIslands = () => undefined;`,
      `  islandsActive = state?.hydration === 'islands';`,
      `  const endHotRestore = restoreHotState(hotState);`,
      `  try {`,
      `    router = ${createRouter};`,
      ...islands.map((line) => `    ${line}`),
      `    await router.start();`,
      `  } finally { endHotRestore(); finishPrevious?.(); }`,
      `};`,
      `await startApplication(hotData?.hotState, hotData?.finishPrevious);`
    ] : [
      `const router = ${createRouter};`,
      ...islands,
      `await router.start();`
    ]),
    ...(development ? [] : serviceWorkerClientRegistrationSource(serviceWorkers)),
    ...(development ? [`void devtoolsReady.then(() => devtoolsBridge?.measure({ category: 'performance', name: 'hydration.startup', value: performance.now() - hydrationStartedAt, unit: 'ms', metadata: { mode: state?.hydration ?? 'full' } }));`] : []),
    `const dispose = (data) => {`,
    ...(development ? [`  if (hmrCompatibility?.preserveState) data.hotState = captureHotState();`] : []),
    ...(development
      ? [`  data.finishPrevious = router.dispose({ preserveDOM: true }); releaseIslands(); devtoolsClosed = true; disposeDevtools();`]
      : [`  router.dispose({ preserveDOM: true }); releaseIslands();`]),
    `  if (hmrCompatibility?.preserveState) { data.queryClient = queryClient; data.stores = stores; return; }`,
    `  queryClient.dispose(); stores.dispose();`,
    `};`,
    ...(development ? [
      `let remounting = Promise.resolve();`,
      `const remount = () => {`,
      `  remounting = remounting.then(async () => {`,
      `    const hotState = captureHotState();`,
      `    const finishPrevious = router.dispose({ preserveDOM: true });`,
      `    releaseIslands();`,
      `    await startApplication(hotState, finishPrevious);`,
      `  }).catch((error) => console.error('[VX] Could not mount the application again.', error));`,
      `};`
    ] : []),
    `if (import.meta.hot) {`,
    `  import.meta.hot.on('vx:hmr-contract', (payload) => { hmrCompatibility = payload; });`,
    ...(development ? [`  import.meta.hot.on('vite:afterUpdate', () => { if (takeHotRemountRequest()) remount(); });`] : []),
    `  import.meta.hot.dispose(dispose);`,
    `  import.meta.hot.accept();`,
    `}`
  ].join('\n');
}

function styleImportSpecifier(file: string): string {
  const normalized = file.replaceAll('\\', '/').replace(/^\.\//, '');
  if (!normalized || normalized.startsWith('/') || normalized.split('/').includes('..') || normalized.includes('\0')) {
    throw new TypeError(`VX style file '${file}' must be a safe project-relative path.`);
  }
  return `/${normalized}`;
}


export function edgeEntryModule(serverModule: string): string {
  return serverModule.replace(`from '@vx-foundation/server'`, `from '@vx-foundation/router/server'`);
}

export function nodeStandaloneEntryModule(): string {
  return `import path from 'node:path';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FileSystemRenderCacheStore } from '@vx-foundation/router/server';
import { createStaticFileHandler, startNodeServer } from '@vx-foundation/server/node';
import createVXServerApplication from 'virtual:vx-server-app';
const clientDirectory = fileURLToPath(new URL('../client/', import.meta.url));
const isrCacheDirectory = fileURLToPath(new URL('./isr-cache', import.meta.url));
const pwaDeploymentManifest = readJson(new URL('../client/vx.pwa-deployment.json', import.meta.url));
const staticFiles = existsSync(clientDirectory)
  ? createStaticFileHandler({ root: clientDirectory, prefix: '/', immutablePrefix: '/assets/', cacheControl: ({ pathname, defaultCacheControl }) => deploymentCacheControl(pathname, pwaDeploymentManifest, defaultCacheControl) })
  : async () => null;
const assetManifest = readJson(new URL('../client/vx.assets.json', import.meta.url));
const hintManifest = readJson(new URL('../client/vx.hints.json', import.meta.url));
const iconManifest = readJson(new URL('../client/vx.icons.json', import.meta.url));
const documentLinkManifest = readJson(new URL('../client/vx.document-links.json', import.meta.url));
const assetRecords = Array.isArray(assetManifest?.assets) ? assetManifest.assets : [];
const clientAsset = assetRecords.find((asset) => asset.kind === 'script' && /^\\/assets\\/vx-client-[A-Za-z0-9_-]+\\.js$/.test(asset.publicPath));
const clientEntry = clientAsset?.publicPath ?? '/assets/vx-client.js';
const entryHints = Array.isArray(hintManifest?.entry) ? hintManifest.entry : [];
const styleAssets = assetRecords.filter((asset) => asset.kind === 'css' && typeof asset.publicPath === 'string').map((asset) => ({ href: asset.publicPath, ...(asset.integrity ? { integrity: asset.integrity, crossOrigin: 'anonymous' } : {}) }));
const icons = Array.isArray(iconManifest?.icons) ? iconManifest.icons : [];
const application = createVXServerApplication({
  clientEntry,
  cacheStore: new FileSystemRenderCacheStore({ cacheDir: isrCacheDirectory }),
  images: { loadLocalAsset: (assetPath) => loadLocalImageAsset(clientDirectory, assetPath) },
  ...(clientAsset?.integrity ? { clientEntryIntegrity: clientAsset.integrity } : {}),
  ...(styleAssets.length ? { styleAssets } : {}),
  ...(icons.length ? { icons } : {}),
  ...(Array.isArray(documentLinkManifest?.links) && documentLinkManifest.links.length ? { documentLinks: documentLinkManifest.links } : {}),
  ...(entryHints.length ? { resourceHints: entryHints } : {}),
  csrfSecret: process.env.VX_CSRF_SECRET,
  platform: {
    requestTimeoutMs: positiveInteger(process.env.VX_REQUEST_TIMEOUT_MS, 120_000),
    security: { contentSecurityPolicy: true, strictTransportSecurity: process.env.NODE_ENV === 'production' ? 'max-age=31536000; includeSubDomains' : false }
  }
});
const fetchApplication = {
  async handle(request) { return await staticFiles(request) ?? application.handle(request); },
  waitForBackgroundWork: () => application.waitForBackgroundWork(),
  shutdown: () => application.shutdown?.()
};
const running = await startNodeServer(fetchApplication, {
  hostname: process.env.HOST ?? '0.0.0.0',
  port: positiveInteger(process.env.PORT, 4000),
  requestBodyLimitBytes: positiveInteger(process.env.VX_REQUEST_BODY_LIMIT, 16 * 1024 * 1024),
  gracefulShutdownMs: positiveInteger(process.env.VX_SHUTDOWN_TIMEOUT_MS, 10_000),
  compression: process.env.VX_COMPRESSION !== 'false',
  onListen: ({ hostname, port }) => console.log(\`[VX] Node server listening on http://\${hostname}:\${port}\`),
  onError: (error) => console.error('[VX] Node adapter failure.', error)
});
let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.info(\`[VX] Received \${signal}; draining requests.\`);
  try { await running.close(); process.exitCode = 0; }
  catch (error) { console.error('[VX] Graceful shutdown failed.', error); process.exitCode = 1; }
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
function positiveInteger(value, fallback) { const parsed = Number(value); return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback; }
function readJson(url) { try { return JSON.parse(readFileSync(url, 'utf8')); } catch { return undefined; } }
function loadLocalImageAsset(rootDir, assetPath) {
  const root = path.resolve(rootDir);
  const target = path.resolve(root, '.' + path.sep + String(assetPath).replace(/^[/\\\\]+/, ''));
  if (target !== root && !target.startsWith(root + path.sep) || !existsSync(target) || !statSync(target).isFile()) return undefined;
  const ext = path.extname(target).toLowerCase();
  const contentType = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.avif' ? 'image/avif' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
  return { bytes: new Uint8Array(readFileSync(target)), contentType };
}
function deploymentCacheControl(pathname, manifest, fallback) {
  if (!manifest || manifest.schema !== 'vx.pwa-deployment' || manifest.version !== 1 || !Array.isArray(manifest.rules)) return fallback;
  for (const rule of manifest.rules) {
    if (!rule || typeof rule.pattern !== 'string' || typeof rule.cacheControl !== 'string') continue;
    if (rule.pattern === pathname) return rule.cacheControl;
    if (rule.pattern.endsWith('/*') && pathname.startsWith(rule.pattern.slice(0, -1))) return rule.cacheControl;
    if (rule.pattern === '/*') return rule.cacheControl;
  }
  return fallback;
}
`;
}

/** Removes every `/` from the start and from the end of a text. It reads the text once, whatever it holds. */
function stripEdges(value: string, char: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === char) start += 1;
  while (end > start && value[end - 1] === char) end -= 1;
  return value.slice(start, end);
}
