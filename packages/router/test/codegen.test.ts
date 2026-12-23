import { describe, expect, it } from 'vitest';
import { generateApplicationModules } from '../src/build/codegen.js';
import type { ApplicationGraph } from '../src/types.js';

const graph: ApplicationGraph = {
  version: 1,
  rootDir: '/project',
  pagesDir: '/project/src/pages',
  diagnostics: [],
  endpoints: [],
  routes: [{
    id: 'root', path: '/', segments: [], parameters: [], pagePath: '/project/src/pages/index.vx',
    layoutPaths: ['/project/src/pages/_layout.vx'], boundaries: {
      loading: '/project/src/pages/loading.vx',
      error: '/project/src/pages/error.vx',
      notFound: '/project/src/pages/not-found.vx'
    },
    policy: { render: 'client', preload: 'intent', hydration: 'islands', streaming: 'blocking', generation: { mode: 'dynamic', entries: [] }, metadata: {}, preserve: { state: false, scroll: true, focus: true } },
    queries: [], actions: [], score: 0
  }]
};

describe('application module generation', () => {
  it('emits route-level dynamic imports and a portable manifest', () => {
    const modules = generateApplicationModules(graph);
    expect(modules.client).toContain('createApplicationRouter');
    expect(modules.client).toContain('export default async function mountVXApplication');
    expect(modules.client).toContain('import("/src/pages/index.vx")');
    expect(modules.client).toContain('import("/src/pages/_layout.vx")');
    const manifestRoute = JSON.parse(modules.manifest).routes[0];
    expect(manifestRoute.pagePath).toBe('src/pages/index.vx');
    expect(manifestRoute.loading).toBe('src/pages/loading.vx');
    expect(manifestRoute.error).toBe('src/pages/error.vx');
    expect(manifestRoute.notFound).toBe('src/pages/not-found.vx');
    expect(manifestRoute.dependencies).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'page', path: 'src/pages/index.vx', hash: expect.stringMatching(/^(?:path|sha256)-/) }),
      expect.objectContaining({ kind: 'loading', path: 'src/pages/loading.vx' })
    ]));
  });

  it('injects plugin middleware modules into every runtime route', () => {
    const modules = generateApplicationModules(graph, { globalMiddleware: ['./plugins/auth.js#middleware'] });
    expect(modules.client).toContain('import("/plugins/auth.js")');
    expect(modules.client).toContain('module["middleware"]');
    expect(modules.server).toContain('import("/plugins/auth.js")');
  });

  it('embeds the global SEO policy into client and server application factories', () => {
    const modules = generateApplicationModules(graph, { seo: { indexing: false, title: 'Private dashboard' } });
    expect(modules.client).toContain('export const seo = Object.freeze({"indexing":false,"title":"Private dashboard"})');
    expect(modules.client).toContain('createApplicationRouter({ root, routes, seo, ...options })');
    expect(modules.server).toContain('createServerApplication({ routes, endpoints, seo, ...options })');
  });
});
