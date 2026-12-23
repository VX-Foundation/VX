import { sanitizeURLAttribute } from './security/url.js';

export const VX_IMAGE_OPTIMIZER_WIDTHS = [16, 32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840] as const;
const DEFAULT_RESPONSIVE_WIDTHS = [384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840] as const;

export function parseImageQuality(value: unknown): number {
  if (value === undefined || value === null || value === false || value === '') return 75;
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(numeric) || numeric < 1 || numeric > 100) {
    throw new TypeError('VX Image quality must be an integer between 1 and 100.');
  }
  return numeric;
}

export function isOptimizableImageSource(src: unknown): src is string {
  return (
    typeof src === 'string' &&
    src.length > 0 &&
    !src.startsWith('/_vx/image') &&
    !src.startsWith('data:') &&
    !src.startsWith('blob:')
  );
}

export function snapOptimizerWidth(width: number): number {
  for (const candidate of VX_IMAGE_OPTIMIZER_WIDTHS) {
    if (candidate >= width) return candidate;
  }
  return VX_IMAGE_OPTIMIZER_WIDTHS[VX_IMAGE_OPTIMIZER_WIDTHS.length - 1]!;
}

export function formatOptimizedImageUrl(url: string, width: number, quality = 75): string {
  const snapped = snapOptimizerWidth(width);
  const validQuality = parseImageQuality(quality);
  return `/_vx/image?url=${encodeURIComponent(url)}&w=${snapped}&q=${validQuality}`;
}

export function formatOptimizedImageSrcSet(url: string, intrinsicWidth?: number, quality = 75): string {
  const validQuality = parseImageQuality(quality);
  const maxWidth = intrinsicWidth ? Math.min(3840, snapOptimizerWidth(intrinsicWidth * 2)) : 1920;
  const widths = new Set<number>(DEFAULT_RESPONSIVE_WIDTHS.filter((w) => w <= maxWidth));
  if (intrinsicWidth) widths.add(snapOptimizerWidth(intrinsicWidth));
  if (widths.size === 0) widths.add(snapOptimizerWidth(intrinsicWidth ?? 640));
  return [...widths]
    .sort((left, right) => left - right)
    .map((width) => `${formatOptimizedImageUrl(url, width, validQuality)} ${width}w`)
    .join(', ');
}

interface ResponsiveVariant {
  width: number;
  format: string;
  publicPath: string;
}

interface ResponsiveImageEntry {
  sourcePath: string;
  sourcePublicPath?: string;
  metadata?: { width?: number; height?: number };
  placeholder?: { format: string; dataUri: string; width: number; height?: number; bytes: number };
  variants: readonly ResponsiveVariant[];
}

interface AssetManifestLike {
  version: 1;
  responsiveImages?: readonly ResponsiveImageEntry[];
}

let manifestPromise: Promise<AssetManifestLike | undefined> | undefined;

/** Resolves responsive candidates emitted by the VX asset pipeline for one Image node. */
export async function scheduleResponsiveImageResolution(node: HTMLImageElement): Promise<void> {
  if (typeof fetch !== 'function' || typeof document === 'undefined') return;
  const manifest = await loadAssetManifest();
  if (!manifest) return;
  applyResponsiveImageManifest(node, manifest);
}

/** Pure manifest application kept public for tests and host integrations. */
export function applyResponsiveImageManifest(node: HTMLImageElement, manifest: AssetManifestLike): boolean {
  const source = node.getAttribute('src');
  if (!source) return false;
  const normalized = normalizeSourcePath(source);
  const entry = manifest.responsiveImages?.find((candidate) => {
    if (candidate.sourcePublicPath && normalizeSourcePath(candidate.sourcePublicPath) === normalized) return true;
    return normalizeSourcePath(candidate.sourcePath.replace(/^public\//, '/')) === normalized;
  });
  if (!entry || entry.variants.length === 0) return false;

  const format = preferredFormat(entry.variants);
  const candidates = entry.variants
    .filter((variant) => variant.format.toLowerCase() === format)
    .sort((left, right) => left.width - right.width)
    .map((variant) => {
      const safe = sanitizeURLAttribute(variant.publicPath, { attribute: 'src', tagName: 'img' });
      return safe ? `${safe} ${variant.width}w` : undefined;
    })
    .filter((candidate): candidate is string => Boolean(candidate));
  if (candidates.length === 0) return false;

  node.setAttribute('srcset', candidates.join(', '));
  if (!node.hasAttribute('sizes')) node.setAttribute('sizes', '100vw');
  if (!node.hasAttribute('width') && entry.metadata?.width) node.setAttribute('width', String(entry.metadata.width));
  if (!node.hasAttribute('height') && entry.metadata?.height) node.setAttribute('height', String(entry.metadata.height));
  if (entry.placeholder?.dataUri) {
    const safePlaceholder = sanitizeURLAttribute(entry.placeholder.dataUri, { attribute: 'src', tagName: 'img' });
    if (safePlaceholder) node.style.setProperty('--vx-image-placeholder-image', `url(${JSON.stringify(safePlaceholder)})`);
  }
  node.dataset['vxImageOptimized'] = 'responsive';
  return true;
}

function loadAssetManifest(): Promise<AssetManifestLike | undefined> {
  manifestPromise ??= fetch('/vx.assets.json', {
    credentials: 'same-origin',
    cache: 'force-cache',
    headers: { accept: 'application/json' }
  }).then(async (response) => {
    if (!response.ok) return undefined;
    const value = await response.json() as unknown;
    return isAssetManifest(value) ? value : undefined;
  }).catch(() => undefined);
  return manifestPromise;
}

function isAssetManifest(value: unknown): value is AssetManifestLike {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return candidate['version'] === 1 && (candidate['responsiveImages'] === undefined || Array.isArray(candidate['responsiveImages']));
}

function preferredFormat(variants: readonly ResponsiveVariant[]): string {
  const formats = new Set(variants.map((variant) => variant.format.toLowerCase()));
  if (formats.has('webp')) return 'webp';
  if (formats.has('avif')) return 'avif';
  return variants[0]!.format.toLowerCase();
}

function normalizeSourcePath(value: string): string {
  try {
    const url = new URL(value, 'https://vx.local');
    return url.pathname;
  } catch {
    return value.split(/[?#]/, 1)[0] ?? value;
  }
}
