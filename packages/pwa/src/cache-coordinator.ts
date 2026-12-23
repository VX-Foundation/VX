import { VX_RENDER_INVALIDATION_EVENT, createRenderInvalidationEnvelope, parseRenderInvalidationEnvelope, type RenderInvalidationSource } from '@vx-foundation/shared';

export interface PWACacheInvalidationRequest {
  tags: readonly string[];
  queries?: readonly string[];
  mutationId?: string;
  source?: RenderInvalidationSource;
}

export interface PWACacheCoordinationEvent {
  state: 'marked-stale' | 'no-match' | 'unsupported';
  tags: readonly string[];
  mutationId?: string;
  matched?: number;
  revision?: string;
}

type BrowserEventTarget = {
  addEventListener?(type: string, listener: (event: unknown) => void): void;
  removeEventListener?(type: string, listener: (event: unknown) => void): void;
  dispatchEvent?(event: unknown): boolean;
  CustomEvent?: new (type: string, init?: { detail?: unknown }) => unknown;
};

/**
 * Emits the same Render Fabric invalidation protocol used by Router/Forms.
 * The registration bootstrap relays it to the current VX Service Worker; it never replays a mutation.
 */
export function invalidatePWACache(request: PWACacheInvalidationRequest): boolean {
  const browser = globalThis as unknown as BrowserEventTarget;
  if (!browser.dispatchEvent || !browser.CustomEvent) return false;
  const detail = createRenderInvalidationEnvelope({
    tags: request.tags,
    queries: request.queries ?? [],
    ...(request.mutationId ? { mutationId: request.mutationId } : {}),
    source: request.source ?? 'manual'
  });
  browser.dispatchEvent(new browser.CustomEvent(VX_RENDER_INVALIDATION_EVENT, { detail }));
  return true;
}

export function onPWACacheCoordination(listener: (event: PWACacheCoordinationEvent) => void): () => void {
  if (typeof listener !== 'function') throw new TypeError('VX PWA cache coordination listener must be a function.');
  const browser = globalThis as unknown as BrowserEventTarget;
  if (!browser.addEventListener) return () => {};
  const handler = (event: unknown): void => {
    const detail = (event as { detail?: unknown })?.detail;
    if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return;
    const value = detail as Record<string, unknown>;
    if (value['state'] !== 'marked-stale' && value['state'] !== 'no-match' && value['state'] !== 'unsupported') return;
    const parsed = parseRenderInvalidationEnvelope(value['invalidation']);
    if (!parsed) return;
    listener(Object.freeze({
      state: value['state'],
      tags: parsed.tags,
      ...(parsed.mutationId ? { mutationId: parsed.mutationId } : {}),
      ...(Number.isSafeInteger(value['matched']) ? { matched: value['matched'] as number } : {}),
      ...(typeof value['revision'] === 'string' ? { revision: value['revision'] } : {})
    }));
  };
  browser.addEventListener('vx:pwa:cache-coordination', handler);
  return () => browser.removeEventListener?.('vx:pwa:cache-coordination', handler);
}
