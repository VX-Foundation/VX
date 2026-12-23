import { describe, expect, it } from 'vitest';
import { CloudflarePlatformCacheBridge, WebhookPlatformCacheBridge } from '../src/platform.js';

describe('CloudflarePlatformCacheBridge', () => {
  it('adds Cache-Tag only to public cacheable responses', () => {
    const bridge = new CloudflarePlatformCacheBridge({
      zoneId: 'zone', apiToken: 'token', origin: 'https://example.com',
      fetch: async () => new Response(JSON.stringify({ success: true }), { status: 200 })
    });
    const response = bridge.decorateResponse(new Response('ok'), { pathname: '/p', routeId: 'p', tags: ['product:1', 'products'], publicCache: true });
    expect(response.headers.get('cache-tag')).toBe('product:1,products');
    const privateResponse = bridge.decorateResponse(new Response('ok'), { pathname: '/p', routeId: 'p', tags: ['private'], publicCache: false });
    expect(privateResponse.headers.has('cache-tag')).toBe(false);
  });

  it('purges tags and absolute files through separate Cloudflare API requests', async () => {
    const requests: Array<{ url: string; body: unknown }> = [];
    const bridge = new CloudflarePlatformCacheBridge({
      zoneId: 'zone', apiToken: 'token', origin: 'https://example.com',
      fetch: async (input, init) => {
        requests.push({ url: String(input), body: JSON.parse(String(init?.body)) });
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
    });
    await bridge.invalidate({ paths: ['/products/camera'], tags: ['product:camera'] });
    expect(requests).toHaveLength(2);
    expect(requests[0]?.body).toEqual({ tags: ['product:camera'] });
    expect(requests[1]?.body).toEqual({ files: ['https://example.com/products/camera'] });
  });
});

describe('WebhookPlatformCacheBridge', () => {
  it('sends the provider-neutral invalidation envelope', async () => {
    let body: unknown;
    const bridge = new WebhookPlatformCacheBridge({
      endpoint: 'https://cache.example.test/purge',
      fetch: async (_input, init) => { body = JSON.parse(String(init?.body)); return new Response(null, { status: 204 }); }
    });
    await bridge.invalidate({ paths: ['/docs'], tags: ['docs'], reason: 'data' });
    expect(body).toEqual({ version: 1, operation: 'invalidate', paths: ['/docs'], tags: ['docs'], reason: 'data' });
  });
  it('rejects purge URLs outside the configured origin', async () => {
    const bridge = new CloudflarePlatformCacheBridge({
      zoneId: 'zone', apiToken: 'token', origin: 'https://example.com',
      fetch: async () => new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    });
    await expect(bridge.invalidate({ paths: ['https://attacker.example/path'] })).rejects.toThrow(/outside configured origin/);
  });

});
