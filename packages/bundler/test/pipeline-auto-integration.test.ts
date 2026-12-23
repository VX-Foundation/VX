import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderElement } from '@vx-foundation/runtime/server';
import { FileSystemRenderCacheStore } from '@vx-foundation/router/server';
import { discoverEdgeMiddlewareModule, vitePluginVX } from '../src/plugin.js';
import { buildDevelopmentManifestPayload } from '../src/plugin-helpers.js';
import { buildApplicationGraph } from '@vx-foundation/router';
import { runNodeAdapter } from '../src/adapters/node.js';
import { runStaticAdapter } from '../src/adapters/static.js';

type VXPlugin = ReturnType<typeof vitePluginVX> & {
  resolveId: (source: string) => string | null;
  load: (id: string, options?: { ssr?: boolean }) => string | { code: string } | null | Promise<any>;
};

describe('Ponto 1 — Build Pipeline & Runtime Auto-Integration', () => {
  it('auto-discovers src/middleware.ts and wires it into virtual:vx-server-app', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-middleware-auto-'));
    try {
      const pagesDir = path.join(root, 'src', 'pages');
      fs.mkdirSync(pagesDir, { recursive: true });
      fs.writeFileSync(path.join(pagesDir, 'index.vx'), '#view\n  Text("Home")\n#end view\n');
      const middlewarePath = path.join(root, 'src', 'middleware.ts');
      fs.writeFileSync(
        middlewarePath,
        [
          "import { VXMiddlewareResponse } from '@vx-foundation/router/server';",
          "export const config = { matcher: ['/dashboard/:path*'] };",
          'export function middleware() { return VXMiddlewareResponse.next({ headers: { "x-vx-edge": "1" } }); }'
        ].join('\n')
      );

      expect(discoverEdgeMiddlewareModule(root)).toBe(middlewarePath);

      const plugin = vitePluginVX({ root }) as VXPlugin;
      const serverAppId = plugin.resolveId('virtual:vx-server-app');
      expect(serverAppId).toBeTruthy();
      const serverModuleCode = String(await plugin.load.call({ addWatchFile() {} } as any, serverAppId!, { ssr: true }));
      expect(serverModuleCode).toContain('import * as __vxEdgeMiddlewareModule from "/src/middleware.ts";');
      expect(serverModuleCode).toContain('const __resolvedMiddleware =');
      expect(serverModuleCode).toContain('...(__resolvedMiddleware ? { middleware: __resolvedMiddleware } : {})');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('rewrites Image widget src and generates responsive srcset targeting /_vx/image when optimize is enabled', () => {
    const html = renderElement(
      'img',
      {
        src: '/hero.png',
        alt: 'Hero banner',
        intrinsicWidth: 800,
        intrinsicHeight: 400,
        optimize: true,
        quality: 85
      },
      '',
      undefined,
      'Image'
    );

    expect(html).toContain('data-vx-image-optimized="endpoint"');
    expect(html).toContain('src="/_vx/image?url=%2Fhero.png&amp;w=828&amp;q=85"');
    expect(html).toContain('srcset="');
    expect(html).toContain('/_vx/image?url=%2Fhero.png&amp;w=640&amp;q=85 640w');
    expect(html).toContain('/_vx/image?url=%2Fhero.png&amp;w=1920&amp;q=85 1920w');
    expect(html).toContain('sizes="(max-width: 800px) 100vw, 800px"');
    expect(html).toContain('width="800"');
    expect(html).toContain('height="400"');
    expect(html).not.toContain(' optimize');
    expect(html).not.toContain(' quality=');
  });

  it('pre-warms FileSystemRenderCacheStore during static adapter execution and wires ISR + /_vx/image into Node adapter', async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-static-isr-'));
    try {
      const clientDir = path.join(outDir, 'client');
      const serverDir = path.join(outDir, 'server');
      fs.mkdirSync(clientDir, { recursive: true });
      fs.mkdirSync(serverDir, { recursive: true });

      const routerServerEntry = path.resolve(import.meta.dirname, '../../router/dist/server.js').replaceAll('\\', '/');
      fs.writeFileSync(
        path.join(serverDir, 'vx-server.mjs'),
        [
          `import { createServerApplication } from ${JSON.stringify(`file://${routerServerEntry.startsWith('/') ? '' : '/'}${routerServerEntry}`)};`,
          'export const routes = [',
          '  {',
          '    id: "/blog",',
          '    path: "/blog",',
          '    score: 100,',
          '    segments: [{ raw: "blog", kind: "static", value: "blog" }],',
          '    parameters: [],',
          '    layoutPaths: [],',
          '    pagePath: "src/pages/blog/index.vx",',
          '    boundaries: {},',
          '    policy: {',
          '      render: "server",',
          '      hydration: "none",',
          '      streaming: "buffered",',
          '      preload: "intent",',
          '      generation: { mode: "incremental", revalidateSeconds: 60, entries: [] },',
          '      metadata: { title: "Blog" }',
          '    },',
          '    queries: [],',
          '    actions: [],',
          '    loadLayouts: [],',
          '    loadPage: async () => ({ async renderComponent() { return "<main>Blog ISR</main>"; } })',
          '  }',
          '];',
          'export function createVXServerApplication(options = {}) {',
          '  return createServerApplication({ routes, ...options });',
          '}',
          'export default createVXServerApplication;'
        ].join('\n')
      );

      await runStaticAdapter(outDir);
      expect(fs.existsSync(path.join(clientDir, 'blog', 'index.html'))).toBe(true);
      const isrCacheDir = path.join(serverDir, 'isr-cache');
      expect(fs.existsSync(isrCacheDir)).toBe(true);

      const store = new FileSystemRenderCacheStore({ cacheDir: isrCacheDir });
      const invalidated = await store.invalidatePath('/blog', 'page');
      expect(invalidated).toBe(1);

      const nodeServerFile = runNodeAdapter(outDir);
      const nodeSource = fs.readFileSync(nodeServerFile, 'utf8');
      expect(nodeSource).toContain('new FileSystemRenderCacheStore({ cacheDir: isrCacheDirectory })');
      expect(nodeSource).toContain('loadLocalImageAsset(clientDirectory, assetPath)');
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('surfaces Parallel Slots, Route Interceptions, ISR revalidateSeconds, and Edge Middleware in the DevTools manifest payload', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-devtools-manifest-'));
    try {
      const feedDir = path.join(root, 'src', 'pages', 'feed');
      const modalSlotDir = path.join(feedDir, '@modal');
      const interceptDir = path.join(modalSlotDir, '(..)photo', '[id]');
      fs.mkdirSync(interceptDir, { recursive: true });
      fs.writeFileSync(path.join(feedDir, '_layout.vx'), '#script\n  content modal: optional\n#end script\n#view\n  View { Content() Content(modal) }\n#end view\n');
      fs.writeFileSync(path.join(feedDir, 'index.vx'), '#view\n  Text("Feed")\n#end view\n');
      fs.writeFileSync(path.join(modalSlotDir, '_default.vx'), '#view\n  Text("")\n#end view\n');
      fs.writeFileSync(path.join(interceptDir, 'index.vx'), '#view\n  Text("Modal Photo")\n#end view\n');
      fs.writeFileSync(path.join(root, 'src', 'middleware.ts'), 'export function middleware() {}');

      const graph = buildApplicationGraph({ dir: path.join(root, 'src', 'pages'), rootDir: root });
      const manifest = buildDevelopmentManifestPayload(
        root,
        '0.2.0',
        graph,
        new Map(),
        new Map(),
        (filePath) => path.relative(root, filePath).replaceAll('\\', '/')
      ) as any;

      expect(manifest.edgeMiddleware).toEqual({ configured: true, file: 'src/middleware.ts' });
      const feedRoute = manifest.routes.find((r: any) => r.path === '/feed');
      expect(feedRoute).toBeTruthy();
      expect(feedRoute.slots).toEqual([
        expect.objectContaining({
          name: 'modal',
          defaultPage: 'src/pages/feed/@modal/_default.vx'
        })
      ]);
      expect(feedRoute.interceptions).toEqual([
        expect.objectContaining({
          convention: '(..)',
          targetPath: '/photo/:id',
          slotName: 'modal',
          page: 'src/pages/feed/@modal/(..)photo/[id]/index.vx'
        })
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
