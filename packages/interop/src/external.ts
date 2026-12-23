import type { ExternalComponentDescriptor, ExternalIslandStrategy } from '@vx-foundation/types';

export type { ExternalComponentDescriptor, ExternalFramework, ExternalFrameworkId, ExternalIslandStrategy } from '@vx-foundation/types';

export const EXTERNAL_ISLAND_BOUNDARY_VERSION = 1 as const;

export type ExternalIslandActivationMode = 'mount' | 'hydrate';

export interface ExternalIslandMountOptions {
  /** VX selects hydration only for a server-rendered External Island boundary. */
  hydrate?: boolean;
}

export interface ExternalIslandServerRenderOptions {
  readonly adapterId: string;
  readonly moduleId: string;
}

export interface ExternalIslandInstance {
  update(props: Readonly<Record<string, unknown>>): void;
  destroy(): void;
}

export interface ExternalIslandModule {
  readonly __vxExternal: Readonly<ExternalComponentDescriptor>;
  mountExternal(
    target: Element,
    props: Readonly<Record<string, unknown>>,
    options?: ExternalIslandMountOptions
  ): ExternalIslandInstance;
}


export interface ExternalIslandServerModule {
  readonly __vxExternal: Readonly<ExternalComponentDescriptor>;
  renderExternal(props: Readonly<Record<string, unknown>>): string | Promise<string>;
}

/**
 * Resolves the only two lifecycle modes an optional library may execute below
 * a VX-owned External Island host. Selection remains owned by the VX runtime.
 */
export function externalIslandActivationMode(options: ExternalIslandMountOptions = {}): ExternalIslandActivationMode {
  return options.hydrate === true ? 'hydrate' : 'mount';
}

/** Validates one VX-owned host before an external runtime is allowed to hydrate it. */
export function assertExternalIslandHost(
  target: Element,
  descriptor: Readonly<ExternalComponentDescriptor>,
  mode: ExternalIslandActivationMode
): void {
  const framework = target.getAttribute('data-vx-external-framework');
  const moduleId = target.getAttribute('data-vx-external-module');
  if (framework !== descriptor.framework || moduleId !== descriptor.id) {
    throw new TypeError(
      `VX_EXTERNAL_ISLAND_HOST_MISMATCH: host ownership does not match adapter '${descriptor.framework}' module '${descriptor.id}'.`
    );
  }
  if (mode === 'hydrate' && target.getAttribute('data-vx-external-ssr') !== 'true') {
    throw new TypeError(
      `VX_EXTERNAL_HYDRATION_BOUNDARY_INVALID: module '${descriptor.id}' cannot hydrate a host that was not marked as server rendered by VX.`
    );
  }
}

export function normalizeExternalIslandStrategy(value: unknown): ExternalIslandStrategy {
  if (value === undefined || value === null || value === '') return 'visible';
  if (typeof value !== 'string' || !['load', 'lazy', 'idle', 'visible', 'interaction', 'none'].includes(value)) {
    throw new TypeError(`VX external island strategy must be load, lazy, idle, visible, interaction, or none; received '${String(value)}'.`);
  }
  return value as ExternalIslandStrategy;
}

/**
 * Validates the data crossing a VX -> external-framework island boundary.
 * The contract is deliberately JSON-shaped: functions, DOM values, class
 * instances, symbols, bigint, cycles, and non-finite numbers are rejected.
 */
export function assertExternalSerializable(value: unknown, label = 'props'): asserts value is Readonly<Record<string, unknown>> {
  if (!isPlainRecord(value)) throw new TypeError(`VX external island ${label} must be a plain object.`);
  const seen = new Set<object>();
  validateSerializable(value, label, seen, 0, { count: 0 });
}

export function cloneExternalSerializable(value: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  assertExternalSerializable(value);
  return deepClone(value, 0) as Readonly<Record<string, unknown>>;
}

function validateSerializable(
  value: unknown,
  path: string,
  seen: Set<object>,
  depth: number,
  budget: { count: number }
): void {
  if (depth > 24) throw new TypeError(`VX external island value '${path}' exceeds the maximum serialization depth.`);
  budget.count += 1;
  if (budget.count > 20_000) throw new TypeError('VX external island props exceed the maximum serialization budget.');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(`VX external island value '${path}' must be a finite number.`);
    return;
  }
  if (typeof value === 'undefined') throw new TypeError(`VX external island value '${path}' cannot be undefined; omit the field or use null.`);
  if (typeof value !== 'object') throw new TypeError(`VX external island value '${path}' is not serializable (${typeof value}).`);
  if (seen.has(value)) throw new TypeError(`VX external island value '${path}' contains a circular reference.`);
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > 10_000) throw new TypeError(`VX external island array '${path}' exceeds the item limit.`);
      value.forEach((item, index) => validateSerializable(item, `${path}[${index}]`, seen, depth + 1, budget));
      return;
    }
    if (!isPlainRecord(value)) throw new TypeError(`VX external island value '${path}' must use plain objects and arrays only.`);
    const entries = Object.entries(value);
    if (entries.length > 10_000) throw new TypeError(`VX external island object '${path}' exceeds the field limit.`);
    for (const [key, item] of entries) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw new TypeError(`VX external island field '${path}.${key}' is reserved.`);
      validateSerializable(item, `${path}.${key}`, seen, depth + 1, budget);
    }
  } finally {
    seen.delete(value);
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function deepClone(value: unknown, depth: number): unknown {
  if (depth > 24) throw new TypeError('VX external island clone exceeded the serialization depth.');
  if (Array.isArray(value)) return value.map((item) => deepClone(item, depth + 1));
  if (isPlainRecord(value)) {
    const output: Record<string, unknown> = Object.create(null);
    for (const [key, item] of Object.entries(value)) output[key] = deepClone(item, depth + 1);
    return output;
  }
  return value;
}

export const EXTERNAL_IMAGE_OPTIMIZER_WIDTHS = [
  16, 32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840
] as const;

const RESPONSIVE_CANDIDATE_WIDTHS = [384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840] as const;

export interface ExternalImageOptions {
  readonly src: string;
  readonly alt?: string;
  readonly decorative?: boolean;
  readonly width?: number;
  readonly height?: number;
  readonly intrinsicWidth?: number;
  readonly intrinsicHeight?: number;
  readonly optimize?: boolean;
  readonly quality?: number;
  readonly sizes?: string;
  readonly priority?: 'auto' | 'high' | 'low';
  readonly loading?: 'lazy' | 'eager';
  readonly decoding?: 'async' | 'sync' | 'auto';
  readonly placeholder?: 'none' | 'blur';
  readonly className?: string;
  readonly class?: string;
}

export interface ExternalLinkOptions {
  readonly href: string;
  readonly locale?: string;
  readonly defaultLocale?: string;
  readonly prefixDefaultLocale?: boolean;
  readonly prefetch?: 'intent' | 'viewport' | 'none';
  readonly replace?: boolean;
  readonly scroll?: boolean;
  readonly target?: string;
  readonly rel?: string;
  readonly className?: string;
  readonly class?: string;
}

function snapExternalImageWidth(width: number): number {
  for (const candidate of EXTERNAL_IMAGE_OPTIMIZER_WIDTHS) {
    if (candidate >= width) return candidate;
  }
  return EXTERNAL_IMAGE_OPTIMIZER_WIDTHS[EXTERNAL_IMAGE_OPTIMIZER_WIDTHS.length - 1]!;
}

function normalizeQuality(quality: number | undefined): number {
  if (quality === undefined) return 75;
  if (!Number.isSafeInteger(quality) || quality < 1 || quality > 100) {
    throw new TypeError('VX external image quality must be an integer between 1 and 100.');
  }
  return quality;
}

function assertSafeExternalUrl(raw: string, allowDataImage = false): string {
  const trimmed = String(raw ?? '').trim();
  // eslint-disable-next-line no-control-regex -- control characters are stripped on purpose before scheme checks
  const normalized = trimmed.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    (normalized.startsWith('data:') && (!allowDataImage || !/^data:image\/(?:png|jpeg|jpg|webp|avif|gif);base64,/i.test(trimmed)))
  ) {
    throw new TypeError(`VX external primitive blocked unsafe URL '${trimmed}'.`);
  }
  // Browsers read a backslash as a slash, so `/\\host` is the other origin `//host` while looking like a local path.
  if (trimmed.includes('\\')) throw new TypeError(`VX external primitive blocked unsafe URL '${trimmed}'.`);
  return trimmed;
}

export function buildExternalImageUrl(url: string, width: number, quality = 75): string {
  const safe = assertSafeExternalUrl(url, false);
  const snapped = snapExternalImageWidth(width);
  const q = normalizeQuality(quality);
  return `/_vx/image?url=${encodeURIComponent(safe)}&w=${snapped}&q=${q}`;
}

export function buildExternalImageSrcSet(url: string, intrinsicWidth?: number, quality = 75): string {
  const safe = assertSafeExternalUrl(url, false);
  const q = normalizeQuality(quality);
  const maxWidth = intrinsicWidth ? Math.min(3840, snapExternalImageWidth(intrinsicWidth * 2)) : 1920;
  const widths = new Set<number>(RESPONSIVE_CANDIDATE_WIDTHS.filter((w) => w <= maxWidth));
  if (intrinsicWidth) widths.add(snapExternalImageWidth(intrinsicWidth));
  if (widths.size === 0) widths.add(snapExternalImageWidth(intrinsicWidth ?? 640));
  return [...widths]
    .sort((left, right) => left - right)
    .map((w) => `${buildExternalImageUrl(safe, w, q)} ${w}w`)
    .join(', ');
}

export function resolveExternalImageAttributes(
  options: ExternalImageOptions
): Readonly<Record<string, string | number | undefined>> {
  const safeSrc = assertSafeExternalUrl(options.src, true);
  const width = options.intrinsicWidth ?? options.width;
  const height = options.intrinsicHeight ?? options.height;
  if (width !== undefined && (!Number.isSafeInteger(width) || width <= 0)) {
    throw new TypeError('VX external image width must be a positive safe integer.');
  }
  if (height !== undefined && (!Number.isSafeInteger(height) || height <= 0)) {
    throw new TypeError('VX external image height must be a positive safe integer.');
  }
  const quality = normalizeQuality(options.quality);
  const priority = options.priority ?? 'auto';
  const loading = options.loading ?? (priority === 'high' ? 'eager' : 'lazy');
  const decoding = options.decoding ?? 'async';
  const optimize = options.optimize ?? true;
  const canOptimize =
    optimize &&
    safeSrc.length > 0 &&
    !safeSrc.startsWith('/_vx/image') &&
    !safeSrc.startsWith('data:') &&
    !safeSrc.startsWith('blob:');

  const resolvedSrc = canOptimize ? buildExternalImageUrl(safeSrc, width ?? 1080, quality) : safeSrc;
  const resolvedSrcSet = canOptimize ? buildExternalImageSrcSet(safeSrc, width, quality) : undefined;
  const resolvedSizes = options.sizes ?? (canOptimize ? (width ? `(max-width: ${width}px) 100vw, ${width}px` : '100vw') : undefined);
  const resolvedClass = options.className ?? options.class;

  const attributes: Record<string, string | number | undefined> = {
    src: resolvedSrc,
    alt: options.decorative ? '' : (options.alt ?? ''),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(resolvedSrcSet ? { srcset: resolvedSrcSet } : {}),
    ...(resolvedSizes ? { sizes: resolvedSizes } : {}),
    loading,
    decoding,
    ...(priority !== 'auto' ? { fetchpriority: priority } : {}),
    ...(options.decorative ? { 'aria-hidden': 'true', role: 'presentation' } : {}),
    ...(options.placeholder === 'blur'
      ? { 'data-vx-image-placeholder': 'blur', 'data-vx-image-status': 'loading' }
      : {}),
    ...(canOptimize ? { 'data-vx-image-optimized': 'endpoint' } : {}),
    'data-vx-widget': 'Image',
    ...(resolvedClass ? { class: resolvedClass } : {})
  };
  return Object.freeze(attributes);
}

export function formatExternalLocalizedHref(
  href: string,
  locale?: string,
  defaultLocale?: string,
  prefixDefaultLocale = false
): string {
  const safe = assertSafeExternalUrl(href, false);
  if (!locale || !safe.startsWith('/') || safe.startsWith('//')) return safe;
  // The locale becomes the first path segment; anything but a language tag could turn the path into `//host`.
  if (!/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(locale)) throw new TypeError(`VX external primitive received an invalid locale '${locale}'.`);
  if (!prefixDefaultLocale && defaultLocale && locale.toLowerCase() === defaultLocale.toLowerCase()) {
    return safe;
  }
  const prefix = `/${locale}`;
  if (safe === prefix || safe.startsWith(`${prefix}/`) || safe.startsWith(`${prefix}?`) || safe.startsWith(`${prefix}#`)) {
    return safe;
  }
  return safe === '/' ? prefix : `${prefix}${safe}`;
}

export function resolveExternalLinkAttributes(
  options: ExternalLinkOptions
): Readonly<Record<string, string | undefined>> {
  const href = formatExternalLocalizedHref(
    options.href,
    options.locale,
    options.defaultLocale,
    options.prefixDefaultLocale
  );
  const isExternal = /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//');
  const rel = options.target === '_blank'
    ? Array.from(new Set([...(options.rel?.split(/\s+/).filter(Boolean) ?? []), 'noopener', 'noreferrer'])).join(' ')
    : options.rel;
  const resolvedClass = options.className ?? options.class;

  return Object.freeze({
    href,
    ...(options.target ? { target: options.target } : {}),
    ...(rel ? { rel } : {}),
    ...(options.locale ? { hreflang: options.locale } : {}),
    ...(!isExternal ? {
      'data-vx-link': 'true',
      'data-vx-prefetch': options.prefetch ?? 'intent',
      ...(options.replace ? { 'data-vx-replace': 'true' } : {}),
      ...(options.scroll === false ? { 'data-vx-scroll': 'false' } : {})
    } : {}),
    'data-vx-widget': 'Link',
    ...(resolvedClass ? { class: resolvedClass } : {})
  });
}

export function navigateExternalHref(
  href: string,
  options: {
    readonly locale?: string;
    readonly defaultLocale?: string;
    readonly prefixDefaultLocale?: boolean;
    readonly replace?: boolean;
    readonly scroll?: boolean;
  } = {}
): string {
  const resolvedHref = formatExternalLocalizedHref(
    href,
    options.locale,
    options.defaultLocale,
    options.prefixDefaultLocale
  );
  if (typeof window !== 'undefined' && typeof window.history !== 'undefined') {
    if (options.replace) {
      window.history.replaceState(window.history.state, '', resolvedHref);
    } else {
      window.history.pushState(window.history.state, '', resolvedHref);
    }
    if (typeof PopStateEvent === 'function') {
      window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    }
    if (options.scroll !== false && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }
  return resolvedHref;
}
