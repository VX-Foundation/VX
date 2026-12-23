import { describe, expect, it, vi } from 'vitest';
import { MemoryRenderCacheStore, createRenderCacheEntry } from '../src/runtime/cache.js';
import { MemoryNavigationPayloadCacheStore } from '../src/runtime/navigation-payload.js';
import { MemoryRenderFragmentCacheStore } from '../src/runtime/fragment-cache.js';
import { createImageOptimizerHandler, isPrivateHostname } from '../src/runtime/image-optimizer.js';

function renderEntry(key: string, tag = 'page') {
  return createRenderCacheEntry({
    key, pathname: `/p/${key}`, routeId: 'route', body: key, status: 200, headers: [], createdAt: Date.now(), tags: [tag], version: 1
  });
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

function imageRequest(query: string, accept = 'image/avif,image/webp,*/*'): [Request, URL] {
  const url = new URL(`http://app.test/_vx/image?${query}`);
  return [new Request(url, { headers: { accept } }), url];
}

describe('memory cache stores stay bounded', () => {
  it('evicts the least recently used render entry and its indexes', () => {
    const store = new MemoryRenderCacheStore({ maxEntries: 2 });
    store.set('a', renderEntry('a'));
    store.set('b', renderEntry('b'));
    expect(store.get('a')?.body).toBe('a');
    store.set('c', renderEntry('c'));
    expect(store.get('b')).toBeUndefined();
    expect(store.get('a')).toBeDefined();
    expect(store.get('c')).toBeDefined();
    expect(store.invalidatePath('/p/b')).toBe(0);
    expect(store.invalidateTags(['page'])).toBe(2);
  });

  it('never grows past the default capacity under distinct query strings', () => {
    const store = new MemoryRenderCacheStore();
    for (let index = 0; index < 1_500; index += 1) store.set(`route:/search?q=${index}`, renderEntry(`k${index}`));
    expect(store.invalidateRoute('route')).toBe(1_000);
  });

  it('bounds navigation payload and fragment stores and rejects invalid capacities', () => {
    const fragments = new MemoryRenderFragmentCacheStore({ maxEntries: 1 });
    const fragment = (key: string) => ({ key, fragmentId: 'f', html: key, createdAt: Date.now(), tags: [], version: 1 }) as never;
    fragments.set('x', fragment('x'));
    fragments.set('y', fragment('y'));
    expect(fragments.get('x')).toBeUndefined();
    expect(fragments.invalidateFragment('f')).toBe(1);
    expect(() => new MemoryNavigationPayloadCacheStore({ maxEntries: 0 })).toThrow(TypeError);
    expect(() => new MemoryRenderCacheStore({ maxEntries: 1.5 })).toThrow(TypeError);
  });
});

describe('image optimizer resource and network safety', () => {
  it('does not multiply cache entries or relabel bytes when no transformer is configured', async () => {
    const loadLocalAsset = vi.fn(() => ({ data: PNG, contentType: 'image/png' }));
    const handle = createImageOptimizerHandler({ loadLocalAsset });
    for (const quality of [10, 50, 90]) {
      const response = await handle(...imageRequest(`url=%2Fhero.png&w=640&q=${quality}`));
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/png');
    }
    expect(loadLocalAsset).toHaveBeenCalledTimes(1);
  });

  it('keeps the artifact cache within its entry and byte budgets', async () => {
    const loadLocalAsset = vi.fn(() => ({ data: PNG, contentType: 'image/png' }));
    const transformImage = vi.fn((input: { data: Uint8Array; targetFormat: string }) => ({ data: input.data, contentType: input.targetFormat }));
    const handle = createImageOptimizerHandler({ loadLocalAsset, transformImage, cacheMaxEntries: 2 });
    for (const quality of [10, 20, 30]) await handle(...imageRequest(`url=%2Fhero.png&w=640&q=${quality}`));
    expect(transformImage).toHaveBeenCalledTimes(3);
    await handle(...imageRequest('url=%2Fhero.png&w=640&q=30'));
    expect(transformImage).toHaveBeenCalledTimes(3);
    await handle(...imageRequest('url=%2Fhero.png&w=640&q=10'));
    expect(transformImage).toHaveBeenCalledTimes(4);

    const tiny = createImageOptimizerHandler({ loadLocalAsset, transformImage, cacheMaxBytes: 4 });
    const calls = transformImage.mock.calls.length;
    await tiny(...imageRequest('url=%2Fhero.png&w=640&q=10'));
    await tiny(...imageRequest('url=%2Fhero.png&w=640&q=10'));
    expect(transformImage.mock.calls.length).toBe(calls + 2);
  });

  it('re-validates every redirect hop against the private-network and allowlist rules', async () => {
    const fetchRemoteAsset = vi.fn(async (input: RequestInfo | URL) => {
      const target = String(input);
      if (target === 'https://cdn.example.com/a.png') return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data' } });
      if (target === 'https://cdn.example.com/b.png') return new Response(null, { status: 302, headers: { location: 'https://other.example.org/b.png' } });
      if (target === 'https://cdn.example.com/c.png') return new Response(null, { status: 301, headers: { location: '/final.png' } });
      if (target === 'https://cdn.example.com/final.png') return new Response(PNG, { headers: { 'content-type': 'image/png' } });
      throw new Error(`unexpected fetch ${target}`);
    }) as unknown as typeof fetch;
    const handle = createImageOptimizerHandler({ domains: ['cdn.example.com'], fetchRemoteAsset });
    const internal = await handle(...imageRequest(`url=${encodeURIComponent('https://cdn.example.com/a.png')}&w=640`));
    expect(internal.status).toBe(403);
    const offList = await handle(...imageRequest(`url=${encodeURIComponent('https://cdn.example.com/b.png')}&w=640`));
    expect(offList.status).toBe(403);
    const followed = await handle(...imageRequest(`url=${encodeURIComponent('https://cdn.example.com/c.png')}&w=640`));
    expect(followed.status).toBe(200);
    expect(new Uint8Array(await followed.arrayBuffer())).toEqual(PNG);
  });

  it('stops reading an oversized remote body instead of buffering it', async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 50) { controller.close(); return; }
        controller.enqueue(new Uint8Array(1024));
      }
    });
    const fetchRemoteAsset = (async () => new Response(body, { headers: { 'content-type': 'image/png' } })) as unknown as typeof fetch;
    const handle = createImageOptimizerHandler({ domains: ['cdn.example.com'], fetchRemoteAsset, maxSourceBytes: 4096 });
    const response = await handle(...imageRequest(`url=${encodeURIComponent('https://cdn.example.com/huge.png')}&w=640`));
    expect(response.status).toBe(413);
    expect(pulled).toBeLessThan(20);
  });

  it('classifies loopback, private, link-local, mapped and internal hosts as private', () => {
    for (const host of [
      'localhost', 'api.localhost', 'printer.local', 'db.internal', '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255',
      '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '[::1]', '[::]', '[fc00::1]', '[fd12:3456::1]', '[fe80::1]',
      '[::ffff:7f00:1]', '[::ffff:10.0.0.1]', '224.0.0.1'
    ]) expect(isPrivateHostname(host), host).toBe(true);
    for (const host of ['example.com', '8.8.8.8', '172.32.0.1', '100.63.0.1', '[2606:4700::1111]', '11.0.0.1']) {
      expect(isPrivateHostname(host), host).toBe(false);
    }
    expect(isPrivateHostname(new URL('http://2130706433/').hostname)).toBe(true);
    expect(isPrivateHostname(new URL('http://0x7f.1/').hostname)).toBe(true);
  });
});
