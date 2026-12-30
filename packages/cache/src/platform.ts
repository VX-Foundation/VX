import type {
  PlatformCacheBridge,
  PlatformCacheBridgeCapabilities,
  PlatformCacheInvalidation,
  PlatformCacheInvalidationResult,
  PlatformCacheResponseContext
} from '@vx-foundation/router/server';

export interface CloudflarePlatformCacheBridgeOptions {
  zoneId: string;
  apiToken: string;
  /** Public origin used to convert VX path invalidations into absolute purge URLs. */
  origin: string;
  fetch?: typeof globalThis.fetch;
  apiBaseURL?: string;
  /** Maximum entries sent in one purge request. */
  batchSize?: number;
  /** Header emitted on public responses so Cloudflare can associate Render Fabric tags. */
  cacheTagHeader?: string;
}

interface CloudflareResponse {
  readonly success?: boolean;
  readonly errors?: readonly Readonly<{ code?: number; message?: string }>[];
}

/** Cloudflare CDN purge bridge for path and Cache-Tag invalidation. */
export class CloudflarePlatformCacheBridge implements PlatformCacheBridge {
  readonly capabilities: PlatformCacheBridgeCapabilities = Object.freeze({ pathInvalidation: true, tagInvalidation: true, clearAll: true });
  readonly #zoneId: string;
  readonly #token: string;
  readonly #origin: URL;
  readonly #fetch: typeof globalThis.fetch;
  readonly #endpoint: string;
  readonly #batchSize: number;
  readonly #cacheTagHeader: string;

  constructor(options: CloudflarePlatformCacheBridgeOptions) {
    this.#zoneId = required(options.zoneId, 'Cloudflare zoneId');
    this.#token = required(options.apiToken, 'Cloudflare apiToken');
    this.#origin = normalizeOrigin(options.origin);
    this.#fetch = options.fetch ?? globalThis.fetch;
    if (!this.#fetch) throw new TypeError('Cloudflare platform cache bridge requires fetch().');
    const base = stripTrailing(options.apiBaseURL ?? 'https://api.cloudflare.com/client/v4', '/');
    this.#endpoint = `${base}/zones/${encodeURIComponent(this.#zoneId)}/purge_cache`;
    this.#batchSize = clamp(options.batchSize ?? 30, 1, 1000);
    this.#cacheTagHeader = required(options.cacheTagHeader ?? 'Cache-Tag', 'Cloudflare cache tag header');
  }

  async invalidate(input: PlatformCacheInvalidation): Promise<PlatformCacheInvalidationResult> {
    const paths = clean(input.paths ?? []);
    const tags = cloudflareTags(input.tags ?? []);
    for (const batch of batches(tags, this.#batchSize)) await this.#purge({ tags: batch });
    const files = paths.map((path) => absoluteURL(path, this.#origin));
    for (const batch of batches(files, this.#batchSize)) await this.#purge({ files: batch });
    return Object.freeze({ paths: Object.freeze(paths), tags: Object.freeze(tags) });
  }

  decorateResponse(response: Response, context: PlatformCacheResponseContext): Response {
    if (!context.publicCache || context.tags.length === 0) return response;
    const headers = new Headers(response.headers);
    const tags = cloudflareTags(context.tags);
    if (tags.length === 0) return response;
    headers.set(this.#cacheTagHeader, tags.join(','));
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }

  async clear(): Promise<void> { await this.#purge({ purge_everything: true }); }

  async #purge(body: Readonly<{ tags: readonly string[] } | { files: readonly string[] } | { purge_everything: true }>): Promise<void> {
    const response = await this.#fetch(this.#endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.#token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    let payload: CloudflareResponse | undefined;
    try { payload = await response.json() as CloudflareResponse; } catch { /* status still decides */ }
    if (response.ok && payload?.success !== false) return;
    const message = payload?.errors?.map((error) => `${error.code ?? 'unknown'}:${error.message ?? 'purge failed'}`).join(', ');
    throw new Error(`Cloudflare cache purge failed with HTTP ${response.status}${message ? ` (${message})` : ''}.`);
  }
}

export interface WebhookPlatformCacheBridgeOptions {
  endpoint: string;
  token?: string;
  fetch?: typeof globalThis.fetch;
  capabilities?: Partial<PlatformCacheBridgeCapabilities>;
  headers?: Readonly<Record<string, string>>;
}

/** Provider-neutral purge webhook. The receiver maps VX paths/tags onto its CDN or platform API. */
export class WebhookPlatformCacheBridge implements PlatformCacheBridge {
  readonly capabilities: PlatformCacheBridgeCapabilities;
  readonly #endpoint: string;
  readonly #fetch: typeof globalThis.fetch;
  readonly #headers: Readonly<Record<string, string>>;

  constructor(options: WebhookPlatformCacheBridgeOptions) {
    this.#endpoint = new URL(options.endpoint).toString();
    this.#fetch = options.fetch ?? globalThis.fetch;
    if (!this.#fetch) throw new TypeError('Webhook platform cache bridge requires fetch().');
    this.capabilities = Object.freeze({
      pathInvalidation: options.capabilities?.pathInvalidation ?? true,
      tagInvalidation: options.capabilities?.tagInvalidation ?? true,
      clearAll: options.capabilities?.clearAll ?? false
    });
    this.#headers = Object.freeze({
      'content-type': 'application/json',
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {})
    });
  }

  async invalidate(input: PlatformCacheInvalidation): Promise<PlatformCacheInvalidationResult> {
    const paths = this.capabilities.pathInvalidation ? clean(input.paths ?? []) : [];
    const tags = this.capabilities.tagInvalidation ? clean(input.tags ?? []) : [];
    if (paths.length === 0 && tags.length === 0) return Object.freeze({ paths: Object.freeze([]), tags: Object.freeze([]) });
    await this.#send({ version: 1, operation: 'invalidate', paths, tags, reason: input.reason ?? 'render' });
    return Object.freeze({ paths: Object.freeze(paths), tags: Object.freeze(tags) });
  }

  async clear(): Promise<void> {
    if (!this.capabilities.clearAll) throw new Error('Webhook platform cache bridge does not declare clearAll support.');
    await this.#send({ version: 1, operation: 'clear' });
  }

  async #send(body: unknown): Promise<void> {
    const response = await this.#fetch(this.#endpoint, { method: 'POST', headers: this.#headers, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`Platform cache purge webhook failed with HTTP ${response.status}.`);
  }
}

function cloudflareTags(values: readonly string[]): string[] {
  const tags = clean(values);
  let aggregate = 0;
  for (const tag of tags) {
    if (tag.length > 1024) throw new RangeError(`Cloudflare cache tag '${tag.slice(0, 32)}…' exceeds 1024 characters.`);
    if (!/^[\x21-\x2B\x2D-\x7E]+$/.test(tag)) throw new TypeError(`Cloudflare cache tag '${tag}' must use printable ASCII without spaces or commas.`);
    aggregate += tag.length + (aggregate > 0 ? 1 : 0);
  }
  if (aggregate > 16 * 1024) throw new RangeError('Cloudflare Cache-Tag header exceeds 16 KiB.');
  return tags;
}
function absoluteURL(value: string, origin: URL): string {
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin.origin) throw new TypeError(`Platform cache path '${value}' resolves outside configured origin '${origin.origin}'.`);
    return url.toString();
  } catch (error) {
    if (error instanceof TypeError && error.message.startsWith('Platform cache path')) throw error;
    throw new TypeError(`Invalid platform cache path '${value}'.`);
  }
}
function normalizeOrigin(value: string): URL { const url = new URL(value); url.pathname = '/'; url.search = ''; url.hash = ''; return url; }
function required(value: string, name: string): string { const result = value.trim(); if (!result) throw new TypeError(`${name} cannot be empty.`); return result; }
function clean(values: readonly string[]): string[] { return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort(); }
function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, Math.floor(value))); }
function batches<T>(values: readonly T[], size: number): T[][] { const result: T[][] = []; for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size)); return result; }

/** Removes every `/` from the end of a text. It reads the text once, whatever it holds. */
function stripTrailing(value: string, char: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === char) end -= 1;
  return value.slice(0, end);
}
