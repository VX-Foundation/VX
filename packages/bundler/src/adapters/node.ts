import path from 'node:path';
import fs from 'node:fs';

export interface NodeAdapterOptions {
  serverEntry?: string;
  clientEntry?: string;
}

/** Emits the production Node entry backed by the shared @vx-foundation/server adapter. */
export function runNodeAdapter(outDir: string, options: NodeAdapterOptions = {}): string {
  const serverDir = path.join(outDir, 'server');
  const compiledEntry = options.serverEntry ?? 'vx-server.mjs';
  if (!fs.existsSync(path.join(serverDir, compiledEntry))) {
    throw new Error(`VX Node adapter cannot find compiled server entry '${compiledEntry}'.`);
  }
  const outputPath = path.join(serverDir, 'server.mjs');
  fs.writeFileSync(outputPath, nodeEntry(compiledEntry, options.clientEntry ?? '/assets/vx-client.js'));
  fs.writeFileSync(path.join(serverDir, 'package.json'), JSON.stringify({ type: 'module', private: true }, null, 2));
  return outputPath;
}

function nodeEntry(serverEntry: string, clientEntry: string): string {
  return `import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FileSystemRenderCacheStore } from '@vx-foundation/router/server';
import { createStaticFileHandler, startNodeServer } from '@vx-foundation/server/node';
import createVXServerApplication from ${JSON.stringify(`./${serverEntry}`)};

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const clientDirectory = path.resolve(currentDir, '../client');
const isrCacheDirectory = path.join(currentDir, 'isr-cache');
const pwaDeploymentManifest = readJson(path.join(clientDirectory, 'vx.pwa-deployment.json'));
const staticFiles = fs.existsSync(clientDirectory)
  ? createStaticFileHandler({ root: clientDirectory, prefix: '/', immutablePrefix: '/assets/', cacheControl: ({ pathname, defaultCacheControl }) => deploymentCacheControl(pathname, pwaDeploymentManifest, defaultCacheControl) })
  : async () => null;
const iconManifest = readJson(path.join(clientDirectory, 'vx.icons.json'));
const documentLinkManifest = readJson(path.join(clientDirectory, 'vx.document-links.json'));
if (!process.env.VX_CSRF_SECRET) {
  console.warn('[VX] VX_CSRF_SECRET is not set: forms and server actions that require a CSRF token will be rejected. Set the same secret on every instance.');
}
const application = createVXServerApplication({
  clientEntry: ${JSON.stringify(clientEntry)},
  cacheStore: new FileSystemRenderCacheStore({ cacheDir: isrCacheDirectory }),
  images: { loadLocalAsset: (assetPath) => loadLocalImageAsset(clientDirectory, assetPath) },
  ...(Array.isArray(iconManifest?.icons) && iconManifest.icons.length ? { icons: iconManifest.icons } : {}),
  ...(Array.isArray(documentLinkManifest?.links) && documentLinkManifest.links.length ? { documentLinks: documentLinkManifest.links } : {}),
  csrfSecret: process.env.VX_CSRF_SECRET,
  platform: {
    requestTimeoutMs: positiveInteger(process.env.VX_REQUEST_TIMEOUT_MS, 120_000),
    security: {
      contentSecurityPolicy: true,
      strictTransportSecurity: process.env.NODE_ENV === 'production' ? 'max-age=31536000; includeSubDomains' : false
    }
  }
});
const fetchApplication = {
  async handle(request) { return await staticFiles(request) ?? application.handle(request); },
  waitForBackgroundWork: () => application.waitForBackgroundWork()
};
const running = await startNodeServer(fetchApplication, {
  hostname: process.env.HOST ?? '0.0.0.0',
  port: positiveInteger(process.env.PORT, 3000),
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

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}
function readJson(filePath) { try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { return undefined; } }
function loadLocalImageAsset(rootDir, assetPath) {
  const target = path.resolve(rootDir, '.' + path.sep + String(assetPath).replace(/^[/\\\\]+/, ''));
  if (target !== rootDir && !target.startsWith(rootDir + path.sep)) return undefined;
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return undefined;
  const ext = path.extname(target).toLowerCase();
  const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.avif' ? 'image/avif' : ext === '.gif' ? 'image/gif' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : undefined;
  if (!mime) return undefined;
  return { bytes: new Uint8Array(fs.readFileSync(target)), contentType: mime };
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
