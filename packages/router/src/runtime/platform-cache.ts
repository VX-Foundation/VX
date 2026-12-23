export type MaybePromise<T> = T | Promise<T>;

export interface PlatformCacheInvalidation {
  readonly paths?: readonly string[];
  readonly tags?: readonly string[];
  readonly reason?: 'manual' | 'data' | 'render' | 'clear';
}

export interface PlatformCacheResponseContext {
  readonly pathname: string;
  readonly routeId: string;
  readonly tags: readonly string[];
  readonly publicCache: boolean;
}

export interface PlatformCacheInvalidationResult {
  readonly paths: readonly string[];
  readonly tags: readonly string[];
}

export interface PlatformCacheBridgeCapabilities {
  readonly pathInvalidation: boolean;
  readonly tagInvalidation: boolean;
  readonly clearAll: boolean;
}

/**
 * Optional bridge from Render Fabric invalidation to an external CDN/platform cache.
 * It never owns Render Fabric entries; route/fragment/payload stores remain separate.
 */
export interface PlatformCacheBridge {
  readonly capabilities: PlatformCacheBridgeCapabilities;
  invalidate(input: PlatformCacheInvalidation): MaybePromise<PlatformCacheInvalidationResult | void>;
  decorateResponse?(response: Response, context: PlatformCacheResponseContext): MaybePromise<Response>;
  clear?(): MaybePromise<void>;
}

export class CompositePlatformCacheBridge implements PlatformCacheBridge {
  readonly capabilities: PlatformCacheBridgeCapabilities;
  readonly #bridges: readonly PlatformCacheBridge[];

  constructor(bridges: readonly PlatformCacheBridge[]) {
    this.#bridges = Object.freeze([...bridges]);
    this.capabilities = Object.freeze({
      pathInvalidation: this.#bridges.some((bridge) => bridge.capabilities.pathInvalidation),
      tagInvalidation: this.#bridges.some((bridge) => bridge.capabilities.tagInvalidation),
      clearAll: this.#bridges.some((bridge) => bridge.capabilities.clearAll)
    });
  }

  async invalidate(input: PlatformCacheInvalidation): Promise<PlatformCacheInvalidationResult> {
    const paths = clean(input.paths ?? []);
    const tags = clean(input.tags ?? []);
    await Promise.all(this.#bridges.map(async (bridge) => {
      const bridgePaths = bridge.capabilities.pathInvalidation ? paths : [];
      const bridgeTags = bridge.capabilities.tagInvalidation ? tags : [];
      if (bridgePaths.length === 0 && bridgeTags.length === 0) return;
      await bridge.invalidate({
        ...(bridgePaths.length ? { paths: bridgePaths } : {}),
        ...(bridgeTags.length ? { tags: bridgeTags } : {}),
        ...(input.reason ? { reason: input.reason } : {})
      });
    }));
    return Object.freeze({ paths: Object.freeze(paths), tags: Object.freeze(tags) });
  }

  async decorateResponse(response: Response, context: PlatformCacheResponseContext): Promise<Response> {
    let current = response;
    for (const bridge of this.#bridges) {
      if (bridge.decorateResponse) current = await bridge.decorateResponse(current, context);
    }
    return current;
  }

  async clear(): Promise<void> {
    await Promise.all(this.#bridges.filter((bridge) => bridge.capabilities.clearAll).map((bridge) => bridge.clear?.()));
  }
}

function clean(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort();
}
