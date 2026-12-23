import type { DeploymentAdapter, DeploymentContext } from './types.js';
import { deploymentDirectory, relativeImport, requireEntry, writeDeploymentFile } from './files.js';
import { readDeploymentBootstrap } from './bootstrap.js';

export const denoAdapter: DeploymentAdapter = Object.freeze({
  name: 'deno', targets: ['browser', 'edge'] as const, runtime: 'deno', streaming: true, incrementalStaticRegeneration: false,
  deploy(context: DeploymentContext) {
    const edge = requireEntry(context.edgeEntry, 'Deno adapter');
    const directory = deploymentDirectory(context.outDir, 'deno');
    const bootstrap = JSON.stringify(readDeploymentBootstrap(context.clientDir, context.clientEntry));
    const entry = writeDeploymentFile(directory, 'server.ts', `import createVXServerApplication from ${JSON.stringify(relativeImport(directory, edge))};
const application = createVXServerApplication(${bootstrap});
const clientRoot = new URL('../../client/', import.meta.url);
const MEDIA_TYPES = { '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
function mediaType(pathname) {
  const dot = pathname.lastIndexOf('.');
  return (dot >= 0 ? MEDIA_TYPES[pathname.slice(dot).toLowerCase()] : undefined) ?? 'application/octet-stream';
}
Deno.serve({ hostname: Deno.env.get('HOST') ?? '0.0.0.0', port: Number(Deno.env.get('PORT') ?? 8000) }, async (request) => {
  if (request.method === 'GET' || request.method === 'HEAD') {
    let decoded;
    try { decoded = decodeURIComponent(new URL(request.url).pathname); } catch { return new Response('Bad Request', { status: 400 }); }
    if (!decoded.split('/').some((seg) => seg.startsWith('.') && seg !== '.' && seg !== '..')) {
      const target = new URL('.' + decoded, clientRoot);
      if (target.href.startsWith(clientRoot.href)) {
        // Stat first: '/' and every generated route directory resolve to a directory, and reading one
        // throws a platform-specific error (not NotFound) that would otherwise surface as HTTP 500.
        const info = await Deno.stat(target).catch(() => null);
        if (info?.isFile) {
          const body = await Deno.readFile(target);
          return new Response(request.method === 'HEAD' ? null : body, { headers: { 'content-type': mediaType(target.pathname), 'cache-control': target.pathname.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate' } });
        }
      }
    }
  }
  return application.handle(request);
});
`);
    const config = writeDeploymentFile(directory, 'deno.json', `${JSON.stringify({ tasks: { start: 'deno run --allow-env --allow-net --allow-read server.ts' }, compilerOptions: { lib: ['deno.ns', 'dom', 'dom.iterable', 'esnext'] } }, null, 2)}\n`);
    return { name: 'deno', primaryEntry: entry, files: [entry, config] };
  }
});
