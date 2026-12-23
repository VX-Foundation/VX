// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, createServerAction, serializeServerValue } from '../src/client.js';

describe('server action RPC invalidation', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('applies server query/tag invalidation to the browser QueryClient after a successful mutation', async () => {
    const queryClient = new QueryClient();
    queryClient.setData(['products', { page: 1 }], [{ id: 1 }], { tags: ['catalog'] });
    queryClient.setData(['profile', 1], { name: 'Ada' }, { tags: ['account'] });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(serializeServerValue({
      ok: true,
      value: 'updated',
      invalidation: { tags: ['catalog'], queries: ['products'] }
    }), { status: 200 })));

    const update = createServerAction<[], string>('updateCatalog', { queryClient });
    await expect(update()).resolves.toBe('updated');
    expect(queryClient.getSnapshot(['products', { page: 1 }])?.invalidated).toBe(true);
    expect(queryClient.getSnapshot(['profile', 1])?.invalidated).toBe(false);
    queryClient.dispose();
  });
});
