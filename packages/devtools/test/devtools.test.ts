import { describe, expect, it, vi } from 'vitest';
import { connectRenderFabricInspector, createDevtoolsBridge } from '../src/index.js';

describe('VX DevTools bridge', () => {
  it('isolates nested snapshot values from both producers and consumers', () => {
    const bridge = createDevtoolsBridge('app');
    const value = { items: [{ count: 1 }] };
    bridge.register({ id: 's', name: 's', category: 'state', value });
    value.items[0]!.count = 2;
    const stored = bridge.snapshot().entities[0]!.value as typeof value;
    expect(Reflect.set(stored.items[0]!, 'count', 3)).toBe(false);
    expect(bridge.snapshot().entities[0]!.value).toEqual({ items: [{ count: 1 }] });
  });

  it('discards an in-flight Render Fabric response after disposal', async () => {
    const bridge = createDevtoolsBridge('app');
    let respond!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => { respond = resolve; });
    const fetcher = vi.fn<typeof fetch>(() => pending);
    const connection = connectRenderFabricInspector(bridge, { intervalMs: 0, fetch: fetcher });
    const refreshing = connection.refresh();
    connection.dispose();
    expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    respond(Response.json({ version: 1, applicationId: 'app', sequence: 1, summary: {}, events: [], dependencies: [] }));
    expect(await refreshing).toBeUndefined();
    expect(bridge.snapshot().renderFabric).toEqual([]);
  });

  it('tracks components, state, metrics, and redacted payloads', () => {
    const bridge = createDevtoolsBridge('app');
    bridge.register({ id: 'component:1', category: 'component', name: 'Home' });
    bridge.register({ id: 'state:1', category: 'state', name: 'count', componentId: 'component:1', value: 1 });
    bridge.measure({ category: 'performance', name: 'render', value: 2, unit: 'ms' });
    bridge.emit('server-payload', 'snapshot', 'payload:1', { token: 'secret', data: 1 });
    bridge.emit('render-fabric', 'snapshot', 'render-fabric:server', { cacheKey: 'private', summary: { hit: 1 } });
    bridge.emit('pwa', 'snapshot', 'pwa:browser', { serviceWorker: { status: 'activated' }, resources: [] });
    const snapshot = bridge.snapshot();
    expect(snapshot.entities).toHaveLength(2);
    expect(snapshot.metrics[0]?.name).toBe('render');
    expect(snapshot.serverPayloads[0]?.payload).toEqual({ token: '[redacted]', data: 1 });
    expect(snapshot.renderFabric).toHaveLength(1);
    expect(snapshot.pwa).toHaveLength(1);
    expect(snapshot.pwa[0]?.payload).toMatchObject({ serviceWorker: { status: 'activated' } });
  });

  it('polls the same-origin Render Fabric inspector and forwards snapshots', async () => {
    const bridge = createDevtoolsBridge('app');
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      version: 1, applicationId: 'app', generatedAt: 1, sequence: 4,
      summary: { version: 1, totalEvents: 4 }, events: [], dependencies: []
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    const connection = connectRenderFabricInspector(bridge, { fetch: fetcher as typeof fetch, intervalMs: 0 });
    const payload = await connection.refresh();
    connection.dispose();
    expect(payload?.sequence).toBe(4);
    expect(bridge.snapshot().renderFabric.at(-1)?.payload).toMatchObject({ applicationId: 'app', sequence: 4 });
    expect(fetcher).toHaveBeenCalledWith('/_vx/devtools/render-fabric?since=0', expect.objectContaining({ credentials: 'same-origin' }));
  });
});
