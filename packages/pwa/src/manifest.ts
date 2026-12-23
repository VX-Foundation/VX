import { hasWhitespaceOrControl } from './url-safety.js';
import type {
  PWAIconConfig,
  PWAImageResourceConfig,
  PWAManifestArtifact,
  PWAResolvedConfig,
  PWAShortcutConfig,
  PWAWebAppManifest,
  PWAWebAppManifestIcon,
  PWAWebAppManifestScreenshot,
  PWAWebAppManifestShortcut
} from './contract.js';
import { sha256Hex } from './sha256.js';

interface AssetRecordLike {
  sourcePath: string;
  publicPath: string;
  metadata?: Readonly<{ width?: number; height?: number; format?: string; mediaType?: string }>;
}
interface AssetManifestLike { assets: readonly AssetRecordLike[]; bySource: Readonly<Record<string, string>>; }
interface BuildResultLike { assets?: AssetManifestLike; }
interface VXConfigLike {
  site?: string;
  seo?: false | Readonly<Record<string, unknown>>;
  build?: Readonly<{ assets?: Readonly<{ publicDir?: string }> }>;
}

export interface PWAConfigSnapshot {
  site?: string;
  title?: string;
  siteName?: string;
  description?: string;
  language?: string;
  publicDir: string;
}

export interface CreatePWAManifestResult {
  manifest: PWAWebAppManifest;
  serialized: string;
  artifact: PWAManifestArtifact;
  diagnostics: readonly Readonly<{ code: string; severity: 'warning' | 'info'; message: string }>[];
}

const AUTO_ICON_NAMES = Object.freeze([
  ['pwa-192x192.png', ['any']],
  ['pwa-512x512.png', ['any']],
  ['favicon-192x192.png', ['any']],
  ['favicon-512x512.png', ['any']],
  ['pwa-maskable-192x192.png', ['maskable']],
  ['pwa-maskable-512x512.png', ['maskable']],
  ['favicon.svg', ['any']]
] as const);

export function snapshotPWAConfig(value: unknown): PWAConfigSnapshot {
  const config = record(value) ? value as VXConfigLike : {};
  const seo = record(config.seo) ? config.seo : {};
  const assets = record(config.build?.assets) ? config.build!.assets! : {};
  return Object.freeze({
    ...(typeof config.site === 'string' ? { site: config.site } : {}),
    ...(typeof seo['title'] === 'string' ? { title: seo['title'] } : {}),
    ...(typeof seo['siteName'] === 'string' ? { siteName: seo['siteName'] } : {}),
    ...(typeof seo['description'] === 'string' ? { description: seo['description'] } : {}),
    ...(typeof seo['language'] === 'string' ? { language: seo['language'] } : {}),
    publicDir: typeof assets['publicDir'] === 'string' ? safePublicDirectory(assets['publicDir']) : 'public'
  });
}

export function createPWAManifest(
  options: PWAResolvedConfig,
  config: PWAConfigSnapshot,
  buildResult: unknown
): CreatePWAManifestResult {
  const result = record(buildResult) ? buildResult as BuildResultLike : {};
  if (!result.assets || !Array.isArray(result.assets.assets) || !record(result.assets.bySource)) {
    throw new Error('VX_PWA_ASSET_MANIFEST_REQUIRED: P1 requires a browser asset manifest so icon URLs and dimensions can be verified deterministically.');
  }
  const index = createAssetIndex(result.assets, config.publicDir);
  const name = requiredText(options.name ?? config.siteName ?? config.title, 'name');
  const shortName = requiredText(options.shortName ?? name, 'shortName');
  const description = cleanText(options.description ?? config.description, 'description', false);
  const startUrl = safeAppPath(options.startUrl ?? siteStartPath(config.site) ?? '/', 'startUrl');
  const scope = safeAppPath(options.scope ?? deriveScope(startUrl), 'scope');
  if (!pathWithinScope(startUrl, scope)) throw new Error(`VX_PWA_START_URL_OUTSIDE_SCOPE: startUrl '${startUrl}' must be within scope '${scope}'.`);
  const id = safeAppPath(options.id ?? startUrl, 'id');
  const iconConfigs = options.icons === 'auto' ? discoverAutomaticIcons(index) : options.icons;
  const icons = resolveIcons(iconConfigs, index);
  if (icons.length === 0) throw new Error('VX_PWA_ICON_MISSING: PWA manifest requires at least one local icon. Add pwa-192x192.png/pwa-512x512.png or configure icons explicitly.');
  const diagnostics = validateIconQuality(icons);
  const screenshots = options.screenshots ? resolveScreenshots(options.screenshots, index) : undefined;
  const shortcuts = options.shortcuts?.map((shortcut) => resolveShortcut(shortcut, index, scope));
  const manifest: PWAWebAppManifest = Object.freeze({
    id,
    name,
    short_name: shortName,
    start_url: startUrl,
    scope,
    display: options.display,
    ...(options.displayOverride.length ? { display_override: options.displayOverride } : {}),
    ...(description ? { description } : {}),
    ...(options.orientation ? { orientation: options.orientation } : {}),
    ...(options.themeColor ? { theme_color: options.themeColor } : {}),
    ...(options.backgroundColor ? { background_color: options.backgroundColor } : {}),
    ...(options.language ?? config.language ? { lang: options.language ?? config.language } : {}),
    ...(options.direction ? { dir: options.direction } : {}),
    ...(options.categories.length ? { categories: options.categories } : {}),
    icons,
    ...(screenshots?.length ? { screenshots } : {}),
    ...(shortcuts?.length ? { shortcuts } : {})
  });
  const serialized = `${JSON.stringify(manifest, null, 2)}\n`;
  const fingerprint = `sha256:${sha256Hex(serialized)}`;
  const artifact: PWAManifestArtifact = Object.freeze({
    href: '/manifest.webmanifest',
    fingerprintAlgorithm: 'sha256',
    fingerprint,
    iconCount: icons.length,
    maskableIconCount: icons.filter((icon) => icon.purpose?.split(/\s+/).includes('maskable')).length,
    startUrl,
    scope
  });
  return Object.freeze({ manifest, serialized, artifact, diagnostics: Object.freeze(diagnostics) });
}

function createAssetIndex(manifest: AssetManifestLike, publicDir: string): Map<string, AssetRecordLike> {
  const prefix = `${publicDir.replace(/\/+$/, '')}/`;
  const index = new Map<string, AssetRecordLike>();
  for (const asset of manifest.assets) {
    if (!asset || typeof asset.sourcePath !== 'string' || typeof asset.publicPath !== 'string' || !asset.sourcePath.startsWith(prefix)) continue;
    const relative = asset.sourcePath.slice(prefix.length);
    const preferred = manifest.bySource[asset.sourcePath];
    index.set(relative, Object.freeze({ ...asset, publicPath: typeof preferred === 'string' ? preferred : asset.publicPath }));
  }
  return index;
}

function discoverAutomaticIcons(index: ReadonlyMap<string, AssetRecordLike>): readonly PWAIconConfig[] {
  const output: PWAIconConfig[] = [];
  const seen = new Set<string>();
  for (const [src, purpose] of AUTO_ICON_NAMES) {
    if (!index.has(src) || seen.has(src)) continue;
    seen.add(src);
    output.push(Object.freeze({ src, purpose: Object.freeze([...purpose]) }));
  }
  return Object.freeze(output);
}

function resolveIcons(
  configs: readonly PWAIconConfig[],
  index: ReadonlyMap<string, AssetRecordLike>
): readonly PWAWebAppManifestIcon[] {
  const output: PWAWebAppManifestIcon[] = [];
  const seen = new Set<string>();
  for (const config of configs) {
    const resource = resolveLocalImage(config.src, config.sizes, config.type, index, 'icon');
    const purposeValues = config.purpose ?? Object.freeze(['any'] as const);
    const purpose = purposeValues.length ? purposeValues.join(' ') : undefined;
    const key = `${resource.src}|${resource.sizes}|${purpose ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(Object.freeze({
      ...resource,
      ...(purpose ? { purpose } : {})
    }));
  }
  return Object.freeze(output);
}

function resolveScreenshots(
  configs: readonly PWAImageResourceConfig[],
  index: ReadonlyMap<string, AssetRecordLike>
): readonly PWAWebAppManifestScreenshot[] {
  const output: PWAWebAppManifestScreenshot[] = [];
  const seen = new Set<string>();
  for (const config of configs) {
    const resource = resolveLocalImage(config.src, config.sizes, config.type, index, 'screenshot');
    const key = `${resource.src}|${resource.sizes}|${config.formFactor ?? ''}|${config.label ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(Object.freeze({
      ...resource,
      ...(config.formFactor ? { form_factor: config.formFactor } : {}),
      ...(config.label ? { label: config.label } : {})
    }));
  }
  return Object.freeze(output);
}

function resolveLocalImage(
  configuredSrc: string,
  configuredSizes: string | undefined,
  configuredType: string | undefined,
  index: ReadonlyMap<string, AssetRecordLike>,
  kind: 'icon' | 'screenshot'
): Readonly<{ src: string; sizes: string; type?: string }> {
  const src = safeAssetPath(configuredSrc, `${kind}.src`);
  const asset = index.get(src);
  if (!asset) throw new Error(`VX_PWA_ASSET_NOT_FOUND: ${kind} asset '${src}' was not published from the configured public directory.`);
  const width = asset.metadata?.width;
  const height = asset.metadata?.height;
  if (width !== undefined && height !== undefined && width !== height && kind === 'icon') {
    throw new Error(`VX_PWA_ICON_NOT_SQUARE: '${src}' is ${width}x${height}; application icons must be square.`);
  }
  const sizes = configuredSizes ?? (width && height ? `${width}x${height}` : asset.metadata?.format === 'svg' ? 'any' : undefined);
  if (!sizes) throw new Error(`VX_PWA_ASSET_SIZE_UNKNOWN: '${src}' needs explicit sizes because VX could not infer image dimensions.`);
  const type = configuredType ?? mediaType(asset, src);
  return Object.freeze({ src: asset.publicPath, sizes, ...(type ? { type } : {}) });
}

function resolveShortcut(
  shortcut: PWAShortcutConfig,
  index: ReadonlyMap<string, AssetRecordLike>,
  scope: string
): PWAWebAppManifestShortcut {
  const name = requiredText(shortcut.name, 'shortcut.name');
  const shortName = shortcut.shortName ? requiredText(shortcut.shortName, 'shortcut.shortName') : undefined;
  const description = shortcut.description ? requiredText(shortcut.description, 'shortcut.description') : undefined;
  const url = safeAppPath(shortcut.url, 'shortcut.url');
  if (!pathWithinScope(url, scope)) throw new Error(`VX_PWA_SHORTCUT_OUTSIDE_SCOPE: shortcut URL '${url}' must be within scope '${scope}'.`);
  return Object.freeze({
    name,
    ...(shortName ? { short_name: shortName } : {}),
    ...(description ? { description } : {}),
    url,
    ...(shortcut.icons?.length ? { icons: resolveIcons(shortcut.icons, index) } : {})
  });
}

function validateIconQuality(icons: readonly PWAWebAppManifestIcon[]): Array<Readonly<{ code: string; severity: 'warning'; message: string }>> {
  const warnings: Array<Readonly<{ code: string; severity: 'warning'; message: string }>> = [];
  const any = icons.filter((icon) => !icon.purpose || String(icon.purpose).split(/\s+/).includes('any'));
  const scalable = any.some((icon) => icon.sizes === 'any');
  const dimensions = any.flatMap((icon) => parseSizes(String(icon.sizes ?? '')));
  if (!scalable && !dimensions.some((size) => size.width >= 192 && size.height >= 192)) warnings.push(Object.freeze({ code: 'VX_PWA_ICON_192_RECOMMENDED', severity: 'warning', message: 'No general-purpose icon at least 192x192 was found. Some install surfaces may render a smaller icon poorly.' }));
  if (!scalable && !dimensions.some((size) => size.width >= 512 && size.height >= 512)) warnings.push(Object.freeze({ code: 'VX_PWA_ICON_512_RECOMMENDED', severity: 'warning', message: 'No general-purpose icon at least 512x512 was found. Add a high-resolution icon for large install surfaces.' }));
  if (!icons.some((icon) => String(icon.purpose ?? '').split(/\s+/).includes('maskable'))) warnings.push(Object.freeze({ code: 'VX_PWA_MASKABLE_ICON_RECOMMENDED', severity: 'warning', message: 'No maskable icon is configured. Add pwa-maskable-512x512.png or an explicit maskable icon for adaptive icon surfaces.' }));
  return warnings;
}

function parseSizes(value: string): Array<{ width: number; height: number }> {
  return value.split(/\s+/).map((part) => /^(\d+)x(\d+)$/i.exec(part)).filter(Boolean).map((match) => ({ width: Number(match![1]), height: Number(match![2]) }));
}
function mediaType(asset: AssetRecordLike, src: string): string | undefined {
  if (asset.metadata?.mediaType) return asset.metadata.mediaType;
  const lower = src.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return undefined;
}
function safeAssetPath(value: string, label: string): string {
  if (typeof value !== 'string' || !value || value.length > 1024 || value.includes('\0') || value.includes('\\') || value.startsWith('/') || /^(?:[a-z]+:)?\/\//i.test(value)) throw new TypeError(`VX PWA ${label} must be a safe path relative to public/.`);
  const normalized = value.replace(/^\.\//, '');
  if (normalized.split('/').some((segment) => !segment || segment === '.' || segment === '..')) throw new TypeError(`VX PWA ${label} contains an unsafe path segment.`);
  return normalized;
}
function safePublicDirectory(value: string): string {
  if (!value || value.startsWith('/') || value.includes('\\') || value.split('/').includes('..')) throw new TypeError('VX PWA publicDir must be a safe project-relative directory.');
  return value.replace(/^\.\//, '').replace(/\/+$/, '');
}
function safeAppPath(value: string, label: string): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('#') || hasWhitespaceOrControl(value)) throw new TypeError(`VX PWA ${label} must be a same-origin root-relative URL path without a fragment.`);
  const pathname = value.split('?', 1)[0]!;
  if (pathname.split('/').some((segment) => segment === '..')) throw new TypeError(`VX PWA ${label} contains an unsafe path segment.`);
  return value;
}
function deriveScope(startUrl: string): string {
  const pathname = startUrl.split('?', 1)[0]!;
  if (pathname.endsWith('/')) return pathname;
  const slash = pathname.lastIndexOf('/');
  return slash <= 0 ? '/' : pathname.slice(0, slash + 1);
}
function pathWithinScope(startUrl: string, scope: string): boolean {
  const start = startUrl.split('?', 1)[0]!;
  const scoped = scope.split('?', 1)[0]!;
  return start === scoped || start.startsWith(scoped.endsWith('/') ? scoped : `${scoped}/`);
}
function siteStartPath(site?: string): string | undefined {
  if (!site || !/^https?:\/\//i.test(site)) return undefined;
  const withoutOrigin = site.replace(/^https?:\/\/[^/]+/i, '');
  const path = (withoutOrigin.split(/[?#]/, 1)[0] || '/').replace(/\/+$/, '');
  return path && path !== '/' ? `${path}/` : '/';
}
function requiredText(value: string | undefined, label: string): string {
  const text = cleanText(value, label, true);
  if (text === undefined) throw new Error(`VX_PWA_${label.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase()}_REQUIRED: PWA ${label} is required.`);
  return text;
}
function cleanText(value: string | undefined, label: string, required: boolean): string | undefined {
  if (value === undefined) { if (required) throw new Error(`VX_PWA_${label.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase()}_REQUIRED: PWA ${label} is required. Configure it directly or provide an application SEO title.`); return undefined; }
  const normalized = value.trim();
  if ((!normalized && required) || normalized.length > 2048 || /[\0\r\n]/.test(normalized)) throw new TypeError(`VX PWA ${label} is invalid.`);
  return normalized || undefined;
}
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
