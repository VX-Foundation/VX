import { describe, expect, it } from 'vitest';
import { renderElement, type ServerRenderContext } from '@vx-foundation/runtime/server';
import { parseRoutePath } from '../src/build/segments.js';
import { MemoryRenderFabricDiagnostics, renderFabricCacheKeyFingerprint } from '../src/runtime/observability.js';
import { createServerApplication } from '../src/runtime/server.js';
import type { RuntimeServerRouteRecord, VXServerRouteComponentModule } from '../src/types.js';

describe('Render Fabric observability', () => {
  it('keeps a bounded privacy-safe event buffer and aggregate summary', () => {
    const observed: string[] = [];
    const diagnostics = new MemoryRenderFabricDiagnostics({ capacity: 2, observer: (event) => observed.push(`${event.scope}:${event.action}`) });
    diagnostics.emit({ scope: 'route-cache', action: 'miss', cacheKeyFingerprint: renderFabricCacheKeyFingerprint('secret?q=1') });
    diagnostics.emit({ scope: 'route-cache', action: 'write' });
    diagnostics.emit({ scope: 'route-cache', action: 'hit' });

    expect(diagnostics.snapshot()).toHaveLength(2);
    expect(diagnostics.snapshot()[0]?.action).toBe('write');
    expect(diagnostics.summary().routeCache).toMatchObject({ hit: 1, miss: 1, write: 1 });
    expect(diagnostics.summary().totalEvents).toBe(3);
    expect(observed).toEqual(['route-cache:miss', 'route-cache:write', 'route-cache:hit']);
    expect(JSON.stringify(diagnostics.snapshot())).not.toContain('secret?q=1');
  });

  it('isolates observer failures from request execution and records route cache lifecycle', async () => {
    let renders = 0;
    const record = route('observed-route', ['observed-route'], {
      renderComponent: async () => renderElement('h1', {}, `Render ${++renders}`, 'title', 'Title')
    });
    record.policy.cache = { strategy: 'ttl', scope: 'public', freshSeconds: 60, tags: ['observed'], vary: [] };
    const application = createServerApplication({
      routes: [record],
      observability: { capacity: 64, observer: () => { throw new Error('observer failed'); } }
    });

    expect((await application.render('https://vx.test/observed-route')).headers.get('x-vx-cache')).toBe('miss');
    expect((await application.render('https://vx.test/observed-route')).headers.get('x-vx-cache')).toBe('hit');
    await application.invalidateCache({ tags: ['observed'] });

    const summary = application.renderDiagnosticsSummary();
    expect(summary.routeCache.miss).toBe(1);
    expect(summary.routeCache.hit).toBe(1);
    expect(summary.routeCache.write).toBe(1);
    expect(summary.invalidations).toBe(1);
    expect(application.renderDiagnosticsSnapshot().every((event) => !('key' in event))).toBe(true);
  });

  it('maps compiler/runtime fragment cache events into the same diagnostics stream', async () => {
    let fragmentRenders = 0;
    const descriptor = {
      id: 'fragment:observed-card', revision: 'r1', strategy: 'ttl' as const, scope: 'public' as const,
      freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: ['card']
    };
    const module: VXServerRouteComponentModule = {
      renderComponent: async (_props, contextValue) => {
        const context = contextValue as ServerRenderContext;
        return context.renderFragment(descriptor, { id: 7 }, async () => renderElement('article', {}, `Card ${++fragmentRenders}`, 'card', 'Card'));
      }
    };
    const record = route('observed-fragment', ['observed-fragment'], module);
    record.policy.cache = { strategy: 'none', scope: 'public', tags: [], vary: [] };
    const application = createServerApplication({ routes: [record], observability: { capacity: 64 } });

    await (await application.render('https://vx.test/observed-fragment')).text();
    await (await application.render('https://vx.test/observed-fragment')).text();

    expect(fragmentRenders).toBe(1);
    const summary = application.renderDiagnosticsSummary();
    expect(summary.fragmentCache.miss).toBe(1);
    expect(summary.fragmentCache.write).toBe(1);
    expect(summary.fragmentCache.hit).toBe(1);
    const fragmentEvents = application.renderDiagnosticsSnapshot().filter((event) => event.scope === 'fragment-cache');
    expect(fragmentEvents.some((event) => event.fragmentId === descriptor.id && event.action === 'hit')).toBe(true);
    expect(fragmentEvents.every((event) => event.cacheKeyFingerprint === undefined || event.cacheKeyFingerprint.length === 16)).toBe(true);
  });
  it('exposes a disabled-by-default privacy-safe Render Fabric inspector endpoint for development', async () => {
    let renders = 0;
    const disabledRecord = route('inspector-disabled', ['inspector-disabled'], {
      renderComponent: async () => renderElement('h1', {}, `Render ${++renders}`, 'title', 'Title')
    });
    const disabled = createServerApplication({ routes: [disabledRecord], observability: { capacity: 32 } });
    expect((await disabled.handle(new Request('https://vx.test/_vx/devtools/render-fabric'))).status).toBe(404);

    const record = route('inspector-route', ['inspector-route'], {
      renderComponent: async () => renderElement('h1', {}, `Render ${++renders}`, 'title', 'Title')
    });
    record.policy.cache = { strategy: 'ttl', scope: 'public', freshSeconds: 60, tags: ['inspector'], vary: [] };
    const application = createServerApplication({
      applicationId: 'vx-inspector-test', routes: [record], devtools: true, observability: { capacity: 64 }
    });

    await application.render('https://vx.test/inspector-route?private=do-not-expose');
    const before = application.renderInspectorSnapshot();
    await application.render('https://vx.test/inspector-route?private=do-not-expose');

    const response = await application.handle(new Request(`https://vx.test/_vx/devtools/render-fabric?since=${before.sequence}`));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    const payload = await response.json() as {
      applicationId: string; sequence: number; events: Array<{ sequence: number }>;
      dependencies: Array<{ cacheKeyFingerprints: string[] }>;
    };
    expect(payload.applicationId).toBe('vx-inspector-test');
    expect(payload.events.every((event) => event.sequence > before.sequence)).toBe(true);
    expect(payload.dependencies.flatMap((node) => node.cacheKeyFingerprints).every((fingerprint) => fingerprint.length === 16)).toBe(true);
    expect(JSON.stringify(payload)).not.toContain('private=do-not-expose');
  });

});

function route(id: string, segments: string[], module: VXServerRouteComponentModule): RuntimeServerRouteRecord {
  const parsed = parseRoutePath(segments);
  return {
    id,
    ...parsed,
    pagePath: `/src/pages/${id}.vx`,
    layoutPaths: [],
    boundaries: {},
    policy: {
      render: 'server', preload: 'none', hydration: 'islands', streaming: 'blocking',
      generation: { mode: 'dynamic', entries: [] }, metadata: {}, preserve: { state: false, scroll: true, focus: true }
    },
    queries: [], actions: [], forms: [], score: parsed.score,
    loadPage: async () => module,
    loadLayouts: [], loadMiddleware: [], loadLoaders: []
  };
}
