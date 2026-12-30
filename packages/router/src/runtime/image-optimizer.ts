import { securityHeaders } from './server-http.js';

export interface ImageOptimizerRemotePattern {
  readonly protocol?: 'http' | 'https';
  readonly hostname: string;
  readonly port?: string;
  readonly pathname?: string;
}

export interface ImageTransformInput {
  readonly data: Uint8Array;
  readonly contentType: string;
  readonly width: number;
  readonly quality: number;
  readonly targetFormat: string;
}

export interface ImageTransformOutput {
  readonly data: Uint8Array;
  readonly contentType: string;
}

export interface ImageOptimizerOptions {
  readonly domains?: readonly string[];
  readonly remotePatterns?: readonly ImageOptimizerRemotePattern[];
  readonly deviceSizes?: readonly number[];
  readonly imageSizes?: readonly number[];
  readonly formats?: readonly ('image/avif' | 'image/webp')[];
  readonly minimumCacheTTL?: number;
  readonly dangerouslyAllowSVG?: boolean;
  readonly contentSecurityPolicy?: string;
  readonly maxSourceBytes?: number;
  readonly allowPrivateNetworks?: boolean;
  /** Maximum cached artifacts kept in memory. Least recently used entries are evicted first. */
  readonly cacheMaxEntries?: number;
  /** Maximum total bytes of cached artifacts kept in memory. */
  readonly cacheMaxBytes?: number;
  /** Maximum redirects followed for a remote source; every hop is re-validated. */
  readonly maxRedirects?: number;
  readonly loadLocalAsset?: (
    pathname: string
  ) =>
    | { readonly data: Uint8Array; readonly contentType: string }
    | undefined
    | Promise<{ readonly data: Uint8Array; readonly contentType: string } | undefined>;
  readonly fetchRemoteAsset?: typeof fetch;
  readonly transformImage?: (
    input: ImageTransformInput
  ) => ImageTransformOutput | Promise<ImageTransformOutput>;
}

const DEFAULT_DEVICE_SIZES = Object.freeze([640, 750, 828, 1080, 1200, 1920, 2048, 3840]);
const DEFAULT_IMAGE_SIZES = Object.freeze([16, 32, 48, 64, 96, 128, 256, 384]);
const DEFAULT_FORMATS = Object.freeze(['image/avif', 'image/webp'] as const);
const DEFAULT_SVG_CSP = "script-src 'none'; frame-src 'none'; sandbox;";
const DEFAULT_CACHE_MAX_ENTRIES = 256;
const DEFAULT_CACHE_MAX_BYTES = 64 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 3;

interface CachedImageArtifact {
  readonly data: Uint8Array;
  readonly contentType: string;
  readonly etag: string;
  readonly expiresAt: number;
}

export function buildOptimizedImageUrl(
  src: string,
  width: number,
  quality = 75,
  basePath = ''
): string {
  const normalizedBase = !basePath || basePath === '/' ? '' : stripTrailing(basePath, '/');
  const params = new URLSearchParams({
    url: src,
    w: String(Math.round(width)),
    q: String(Math.round(quality))
  });
  return `${normalizedBase}/_vx/image?${params.toString()}`;
}

export function buildOptimizedImageSrcSet(
  src: string,
  widths: readonly number[] = [640, 1080, 1920],
  quality = 75,
  basePath = ''
): string {
  return widths
    .map((w) => `${buildOptimizedImageUrl(src, w, quality, basePath)} ${w}w`)
    .join(', ');
}

export function createImageOptimizerHandler(
  options: ImageOptimizerOptions = {}
): (request: Request, url: URL) => Promise<Response> {
  const cache = new Map<string, CachedImageArtifact>();
  const cacheMaxEntries = positiveLimit(options.cacheMaxEntries, DEFAULT_CACHE_MAX_ENTRIES, 'cacheMaxEntries');
  const cacheMaxBytes = positiveLimit(options.cacheMaxBytes, DEFAULT_CACHE_MAX_BYTES, 'cacheMaxBytes');
  let cacheBytes = 0;

  const dropCached = (key: string): void => {
    const existing = cache.get(key);
    if (!existing) return;
    cache.delete(key);
    cacheBytes -= existing.data.byteLength;
  };

  // The key is built from request input (url, width, quality), so the cache must be bounded:
  // otherwise any anonymous client can grow the heap by varying those parameters.
  const storeCached = (key: string, artifact: CachedImageArtifact, now: number): void => {
    dropCached(key);
    if (artifact.data.byteLength > cacheMaxBytes) return;
    for (const [existingKey, existing] of cache) {
      if (existing.expiresAt <= now) dropCached(existingKey);
    }
    cache.set(key, artifact);
    cacheBytes += artifact.data.byteLength;
    while (cache.size > cacheMaxEntries || cacheBytes > cacheMaxBytes) {
      const oldest = cache.keys().next();
      if (oldest.done) break;
      dropCached(oldest.value);
    }
  };
  const allowedWidths = new Set([
    ...(options.deviceSizes ?? DEFAULT_DEVICE_SIZES),
    ...(options.imageSizes ?? DEFAULT_IMAGE_SIZES)
  ]);
  const formats = options.formats ?? DEFAULT_FORMATS;
  const minTtlSeconds = Math.max(1, options.minimumCacheTTL ?? 60);
  const maxBytes = options.maxSourceBytes ?? 10 * 1024 * 1024;
  const svgCsp = options.contentSecurityPolicy ?? DEFAULT_SVG_CSP;

  return async function handleImageOptimization(request: Request, url: URL): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, {
        status: 405,
        headers: securityHeaders({ allow: 'GET, HEAD', 'cache-control': 'no-store' })
      });
    }

    const rawUrl = url.searchParams.get('url');
    const rawW = url.searchParams.get('w');
    const rawQ = url.searchParams.get('q') ?? '75';

    if (!rawUrl || !rawW) {
      return imageError(400, 'Missing required "url" or "w" parameter.');
    }

    const width = Number.parseInt(rawW, 10);
    const quality = Number.parseInt(rawQ, 10);
    if (!Number.isSafeInteger(width) || width <= 0 || !allowedWidths.has(width)) {
      return imageError(400, `Invalid or disallowed width "${rawW}".`);
    }
    if (!Number.isSafeInteger(quality) || quality < 1 || quality > 100) {
      return imageError(400, `Invalid quality "${rawQ}"; expected 1..100.`);
    }

    // Without a transformer the original bytes are served unchanged, so width, quality and
    // format cannot change the artifact and must not multiply cache entries.
    const negotiatedFormat = options.transformImage
      ? negotiateImageFormat(request.headers.get('accept'), formats)
      : undefined;
    const cacheKey = options.transformImage
      ? `${rawUrl}|w=${width}|q=${quality}|fmt=${negotiatedFormat ?? 'origin'}`
      : `${rawUrl}|origin`;
    const now = Date.now();
    const cached = cache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      cache.delete(cacheKey);
      cache.set(cacheKey, cached);
      return respondWithArtifact(request, cached, minTtlSeconds, svgCsp, 'HIT');
    }
    if (cached) dropCached(cacheKey);

    let source: { readonly data: Uint8Array; readonly contentType: string };
    try {
      const loaded = await loadSourceImage(rawUrl, options, maxBytes);
      if ('errorResponse' in loaded) return loaded.errorResponse;
      source = loaded;
    } catch {
      return imageError(502, 'Failed to fetch source image.');
    }

    const lowerContentType = (source.contentType.split(';')[0] ?? '').trim().toLowerCase();
    if (lowerContentType === 'image/svg+xml' && options.dangerouslyAllowSVG !== true) {
      return imageError(400, 'SVG images are disabled by policy unless dangerouslyAllowSVG is enabled.');
    }
    if (!lowerContentType.startsWith('image/')) {
      return imageError(400, 'Upstream resource is not a valid image.');
    }

    const targetFormat =
      lowerContentType === 'image/svg+xml'
        ? lowerContentType
        : (negotiatedFormat ?? lowerContentType);

    let output: ImageTransformOutput;
    if (options.transformImage && lowerContentType !== 'image/svg+xml') {
      output = await options.transformImage({
        data: source.data,
        contentType: lowerContentType,
        width,
        quality,
        targetFormat
      });
    } else {
      // No transformer: the bytes are untouched, so they keep the upstream media type.
      // Labelling them with the negotiated format would describe data that was never encoded.
      output = {
        data: source.data,
        contentType: lowerContentType
      };
    }

    const etag = await computeImageEtag(output.data, `:${width}:${quality}:${output.contentType}`);

    const artifact: CachedImageArtifact = {
      data: output.data,
      contentType: output.contentType,
      etag,
      expiresAt: now + minTtlSeconds * 1000
    };
    storeCached(cacheKey, artifact, now);

    return respondWithArtifact(request, artifact, minTtlSeconds, svgCsp, 'MISS');
  };
}

function respondWithArtifact(
  request: Request,
  artifact: CachedImageArtifact,
  ttlSeconds: number,
  svgCsp: string,
  cacheStatus: 'HIT' | 'MISS'
): Response {
  const ifNoneMatch = request.headers.get('if-none-match');
  const headers = securityHeaders({
    'content-type': artifact.contentType,
    'cache-control': `public, max-age=${ttlSeconds}, stale-while-revalidate=${ttlSeconds * 10}`,
    etag: artifact.etag,
    vary: 'Accept',
    'x-vx-image-cache': cacheStatus,
    'content-security-policy': svgCsp
  });

  if (ifNoneMatch && ifNoneMatch.split(',').map((s) => s.trim()).includes(artifact.etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(request.method === 'HEAD' ? null : (artifact.data as unknown as BodyInit), {
    status: 200,
    headers
  });
}

async function loadSourceImage(
  rawUrl: string,
  options: ImageOptimizerOptions,
  maxBytes: number
): Promise<
  | { readonly data: Uint8Array; readonly contentType: string }
  | { readonly errorResponse: Response }
> {
  if (rawUrl.startsWith('/')) {
    if (rawUrl.startsWith('//') || rawUrl.includes('\\') || /(?:^|\/)\.\.(?:\/|$)/.test(rawUrl)) {
      return { errorResponse: imageError(400, 'Invalid local image path.') };
    }
    if (!options.loadLocalAsset) {
      return { errorResponse: imageError(404, 'Local image asset loader is not configured.') };
    }
    const local = await options.loadLocalAsset(rawUrl);
    if (!local) {
      return { errorResponse: imageError(404, 'Local image asset not found.') };
    }
    if (local.data.byteLength > maxBytes) {
      return { errorResponse: imageError(413, 'Image exceeds maximum allowed byte size.') };
    }
    return local;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { errorResponse: imageError(400, 'Invalid remote image URL.') };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { errorResponse: imageError(400, 'Unsupported image URL protocol.') };
  }
  const fetcher = options.fetchRemoteAsset ?? globalThis.fetch;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  let current = parsed;
  let response: Response | undefined;
  // Redirects are followed manually so every hop passes the same network and allowlist
  // checks; an allowed host must not be able to bounce the request to an internal address.
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (current.protocol !== 'http:' && current.protocol !== 'https:') {
      return { errorResponse: imageError(400, 'Unsupported image URL protocol.') };
    }
    if (current.username || current.password) {
      return { errorResponse: imageError(400, 'Image URLs must not contain credentials.') };
    }
    if (!options.allowPrivateNetworks && isPrivateHostname(current.hostname)) {
      return { errorResponse: imageError(403, 'Private or loopback network hosts are forbidden.') };
    }
    if (!isRemoteUrlAllowed(current, options)) {
      return { errorResponse: imageError(403, `Remote image host "${current.hostname}" is not whitelisted.`) };
    }
    const attempt = await fetcher(current.toString(), { redirect: 'manual' });
    if (attempt.status >= 300 && attempt.status < 400 && attempt.status !== 304) {
      const next = attempt.headers.get('location');
      await attempt.body?.cancel().catch(() => undefined);
      if (!next) return { errorResponse: imageError(502, 'Upstream image request failed.') };
      try {
        current = new URL(next, current);
      } catch {
        return { errorResponse: imageError(502, 'Upstream image request failed.') };
      }
      continue;
    }
    response = attempt;
    break;
  }
  if (!response) {
    return { errorResponse: imageError(502, 'Upstream image redirected too many times.') };
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return { errorResponse: imageError(response.status === 404 ? 404 : 502, 'Upstream image request failed.') };
  }
  const declaredLength = Number(response.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    return { errorResponse: imageError(413, 'Remote image exceeds maximum allowed byte size.') };
  }
  const buffer = await readBoundedBody(response, maxBytes);
  if (!buffer) {
    return { errorResponse: imageError(413, 'Remote image exceeds maximum allowed byte size.') };
  }
  const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
  return { data: buffer, contentType };
}

/** Reads a response body without ever buffering more than `maxBytes`. */
async function readBoundedBody(response: Response, maxBytes: number): Promise<Uint8Array | undefined> {
  if (!response.body) {
    const whole = new Uint8Array(await response.arrayBuffer());
    return whole.byteLength > maxBytes ? undefined : whole;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

function positiveLimit(value: number | undefined, fallback: number, name: string): number {
  const resolved = value ?? fallback;
  if (!Number.isSafeInteger(resolved) || resolved <= 0) {
    throw new TypeError(`VX image optimizer ${name} must be a positive safe integer.`);
  }
  return resolved;
}

function isRemoteUrlAllowed(url: URL, options: ImageOptimizerOptions): boolean {
  const host = url.hostname.toLowerCase();
  if (options.domains?.some((d) => d.toLowerCase() === host)) {
    return true;
  }
  for (const pattern of options.remotePatterns ?? []) {
    if (pattern.protocol && `${pattern.protocol}:` !== url.protocol) continue;
    if (pattern.port !== undefined && pattern.port !== url.port) continue;
    if (!matchWildcard(pattern.hostname.toLowerCase(), host)) continue;
    if (pattern.pathname && !matchWildcard(pattern.pathname, url.pathname)) continue;
    return true;
  }
  return false;
}

function matchWildcard(pattern: string, value: string): boolean {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]+');
  return new RegExp(`^${escaped}$`).test(value);
}

/**
 * Reports hosts that must never be fetched on behalf of a client: loopback, private,
 * link-local, carrier-grade NAT, unspecified and IPv4-mapped IPv6 addresses, plus
 * conventional internal names. `URL` already normalizes numeric IPv4 spellings
 * (decimal, hex, octal) to dotted form, so those are covered by the dotted checks.
 */
export function isPrivateHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!lower) return true;
  if (
    lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.local') ||
    lower.endsWith('.internal') || lower.endsWith('.lan') || lower.endsWith('.home.arpa')
  ) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) return isPrivateIPv4(Number(ipv4[1]), Number(ipv4[2]));
  if (lower.includes(':')) {
    if (lower === '::' || lower === '::1') return true;
    const mappedDotted = /^::ffff:(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(lower);
    if (mappedDotted) return isPrivateIPv4(Number(mappedDotted[1]), Number(mappedDotted[2]));
    const mappedHex = /^::ffff:([0-9a-f]{1,4}):[0-9a-f]{1,4}$/.exec(lower);
    if (mappedHex) {
      const high = Number.parseInt(mappedHex[1]!, 16);
      return isPrivateIPv4(high >> 8, high & 0xff);
    }
    const firstGroup = Number.parseInt(lower.split(':', 1)[0] || '0', 16);
    if ((firstGroup & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((firstGroup & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if (lower.startsWith('64:ff9b:')) return true; // NAT64 can reach private IPv4
  }
  return false;
}

function isPrivateIPv4(first: number, second: number): boolean {
  if (first === 0 || first === 10 || first === 127) return true;
  if (first === 169 && second === 254) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  if (first === 192 && second === 168) return true;
  if (first === 100 && second >= 64 && second <= 127) return true;
  return first >= 224;
}

function negotiateImageFormat(
  accept: string | null,
  supported: readonly ('image/avif' | 'image/webp')[]
): 'image/avif' | 'image/webp' | undefined {
  if (!accept) return undefined;
  const lower = accept.toLowerCase();
  for (const format of supported) {
    if (lower.includes(format)) return format;
  }
  return undefined;
}

function imageError(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: securityHeaders({
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store'
    })
  });
}

async function computeImageEtag(data: Uint8Array, suffix: string): Promise<string> {
  if (globalThis.crypto?.subtle?.digest) {
    const encoder = new TextEncoder();
    const suffixBytes = encoder.encode(suffix);
    const combined = new Uint8Array(data.byteLength + suffixBytes.byteLength);
    combined.set(data);
    combined.set(suffixBytes, data.byteLength);
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', combined);
    const hex = Array.from(new Uint8Array(hashBuffer).slice(0, 12))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `"vx-img-${hex}"`;
  }
  let h1 = 0x811c9dc5;
  for (let i = 0; i < data.length; i += 1) {
    h1 ^= data[i]!;
    h1 = Math.imul(h1, 0x01000193);
  }
  return `"vx-img-${(h1 >>> 0).toString(16)}"`;
}

/** Removes every `/` from the end of a text. It reads the text once, whatever it holds. */
function stripTrailing(value: string, char: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === char) end -= 1;
  return value.slice(0, end);
}
