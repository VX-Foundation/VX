import fs from 'node:fs';
import path from 'node:path';
import type { FaviconConfig, FaviconOption } from '@vx-foundation/types';
import type { AssetManifest } from './assets/types.js';

export type SiteIconRel = 'icon' | 'apple-touch-icon';

export interface SiteIconLink {
  rel: SiteIconRel;
  href: string;
  type?: 'image/svg+xml' | 'image/png' | 'image/vnd.microsoft.icon';
  sizes?: string;
}

export interface ResolveSiteIconsOptions {
  root: string;
  publicDir: string;
  favicon?: FaviconOption;
  assetManifest?: AssetManifest;
}

export interface SiteIconManifest {
  version: 1;
  icons: readonly SiteIconLink[];
}

const MAX_ICON_BYTES = 512 * 1024;
const CONVENTIONAL_PRIMARY = Object.freeze(['favicon.ico', 'favicon.png', 'favicon.svg', 'vx.svg'] as const);
const PNG_VARIANT = /^favicon-(\d{1,4})x(\d{1,4})\.png$/i;

/**
 * Resolves the application icon contract from public assets. Undefined config
 * means convention-based discovery; false disables all automatic favicon links.
 */
export function resolveSiteIcons(options: ResolveSiteIconsOptions): readonly SiteIconLink[] {
  const publicDir = path.resolve(options.publicDir);
  const root = path.resolve(options.root);
  assertContained(root, publicDir, 'publicDir');
  if (options.favicon === false) return Object.freeze([]);
  if (!fs.existsSync(publicDir)) {
    if (options.favicon !== undefined) throw new Error(`VX favicon configuration requires public directory '${path.relative(root, publicDir) || '.'}'.`);
    return Object.freeze([]);
  }

  const config = normalizeConfig(options.favicon);
  const selected = new Set<string>();
  const iconSources: Array<{ rel: SiteIconRel; relative: string }> = [];

  if (config.source) {
    iconSources.push({ rel: 'icon', relative: safeIconPath(config.source) });
  } else {
    for (const file of discoverConventionalFavicons(publicDir)) iconSources.push({ rel: 'icon', relative: file });
  }

  if (config.fallback !== false) {
    const fallback = config.fallback ? safeIconPath(config.fallback) : 'favicon.ico';
    if (existsRegular(publicDir, fallback) && !iconSources.some((entry) => entry.relative === fallback)) {
      // Fallbacks are emitted first. When multiple icons are equally suitable,
      // HTML selects the last candidate, so the explicit/scalable primary wins.
      iconSources.unshift({ rel: 'icon', relative: fallback });
    }
  }

  if (config.appleTouchIcon !== false) {
    const touch = safeIconPath(config.appleTouchIcon ?? 'apple-touch-icon.png');
    if (existsRegular(publicDir, touch)) iconSources.push({ rel: 'apple-touch-icon', relative: touch });
  }

  const links: SiteIconLink[] = [];
  for (const source of iconSources) {
    if (selected.has(`${source.rel}:${source.relative}`)) continue;
    selected.add(`${source.rel}:${source.relative}`);
    const descriptor = inspectIcon(publicDir, source.relative, source.rel);
    const href = outputHref(root, publicDir, source.relative, options.assetManifest);
    links.push(Object.freeze({ ...descriptor, href }));
  }

  return Object.freeze(links);
}

export function writeSiteIconManifest(clientDir: string, options: ResolveSiteIconsOptions): string {
  const icons = resolveSiteIcons(options);
  const filePath = path.join(clientDir, 'vx.icons.json');
  const manifest: SiteIconManifest = Object.freeze({ version: 1, icons });
  fs.writeFileSync(filePath, `${JSON.stringify(manifest, null, 2)}\n`);
  return filePath;
}

function normalizeConfig(value: FaviconOption | undefined): FaviconConfig {
  if (typeof value === 'string') return Object.freeze({ source: value });
  if (!value) return Object.freeze({});
  return Object.freeze({ ...value });
}

function discoverConventionalFavicons(publicDir: string): string[] {
  const entries = fs.readdirSync(publicDir, { withFileTypes: true });
  const variants: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.isSymbolicLink()) continue;
    const match = PNG_VARIANT.exec(entry.name);
    if (match) variants.push(entry.name);
  }
  variants.sort((left, right) => pngVariantArea(left) - pngVariantArea(right) || left.localeCompare(right));
  const base = CONVENTIONAL_PRIMARY.filter((file) => existsRegular(publicDir, file));
  // ICO/PNG variants are fallbacks; SVG is intentionally last when present.
  const svg = base.includes('favicon.svg') ? ['favicon.svg'] : base.includes('vx.svg') ? ['vx.svg'] : [];
  return [...base.filter((file) => file !== 'favicon.svg' && file !== 'vx.svg'), ...variants, ...svg];
}

function inspectIcon(publicDir: string, relative: string, rel: SiteIconRel): Omit<SiteIconLink, 'href'> {
  const filePath = path.join(publicDir, relative);
  if (!existsRegular(publicDir, relative)) throw new Error(`VX favicon asset was not found: '${relative}'.`);
  const bytes = fs.readFileSync(filePath);
  if (bytes.byteLength === 0) throw new Error(`VX favicon asset is empty: '${relative}'.`);
  if (bytes.byteLength > MAX_ICON_BYTES) throw new Error(`VX favicon asset '${relative}' exceeds the 512 KiB favicon budget.`);
  const extension = path.extname(relative).toLowerCase();

  if (rel === 'apple-touch-icon' && extension !== '.png') {
    throw new TypeError(`VX apple-touch-icon must be a PNG file: '${relative}'.`);
  }

  if (extension === '.svg') {
    const source = new TextDecoder().decode(bytes);
    if (!/<svg\b/i.test(source)) throw new TypeError(`VX favicon '${relative}' has a .svg extension but is not an SVG document.`);
    if (!/\bviewBox\s*=\s*["'][^"']+["']/i.test(source)) {
      throw new TypeError(`VX SVG favicon '${relative}' must declare a viewBox so it can scale cleanly across device pixel densities.`);
    }
    return Object.freeze({ rel, type: 'image/svg+xml', sizes: 'any' });
  }

  if (extension === '.png') {
    const size = pngDimensions(bytes);
    if (!size) throw new TypeError(`VX favicon '${relative}' has a .png extension but does not contain a valid PNG header.`);
    if (size.width !== size.height) throw new TypeError(`VX favicon '${relative}' must be square; received ${size.width}x${size.height}.`);
    if (rel === 'apple-touch-icon' && (size.width < 180 || size.height < 180)) {
      throw new TypeError(`VX apple-touch-icon '${relative}' must be at least 180x180 to avoid upscaling on high-density devices.`);
    }
    const named = PNG_VARIANT.exec(path.basename(relative));
    if (named && (Number(named[1]) !== size.width || Number(named[2]) !== size.height)) {
      throw new TypeError(`VX favicon '${relative}' declares ${named[1]}x${named[2]} in its filename but contains ${size.width}x${size.height} pixels.`);
    }
    if (rel === 'icon' && size.width < 32) {
      throw new TypeError(`VX PNG favicon '${relative}' must be at least 32x32; smaller icons would require browser upscaling.`);
    }
    return Object.freeze({ rel, type: 'image/png', sizes: `${size.width}x${size.height}` });
  }

  if (extension === '.ico') {
    if (rel !== 'icon') throw new TypeError(`VX apple-touch-icon cannot use ICO: '${relative}'.`);
    const sizes = icoSizes(bytes);
    if (sizes.length === 0) throw new TypeError(`VX favicon '${relative}' does not contain a valid ICO image directory.`);
    if (!sizes.some((size) => size.width >= 32 && size.height >= 32)) {
      throw new TypeError(`VX ICO favicon '${relative}' must contain at least one 32x32 or larger image to avoid forced upscaling.`);
    }
    return Object.freeze({ rel, type: 'image/vnd.microsoft.icon', sizes: sizes.map((size) => `${size.width}x${size.height}`).join(' ') });
  }

  throw new TypeError(`VX favicon '${relative}' uses unsupported format '${extension || '(none)'}'. Supported formats: .svg, .png, .ico.`);
}

function outputHref(root: string, publicDir: string, relative: string, manifest?: AssetManifest): string {
  if (manifest) {
    const sourcePath = path.relative(root, path.join(publicDir, relative)).split(path.sep).join('/');
    const emitted = manifest.bySource[sourcePath];
    if (emitted) return emitted;
  }
  return `/${relative.split(path.sep).join('/')}`;
}

function safeIconPath(value: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 1024 || value.includes('\0')) throw new TypeError('VX favicon path is invalid.');
  if (/^(?:[a-z]+:)?\/\//i.test(value) || value.startsWith('/') || path.isAbsolute(value)) {
    throw new TypeError(`VX favicon path '${value}' must be relative to the configured public directory.`);
  }
  const normalized = value.replaceAll('\\', '/').replace(/^\.\//, '');
  if (!normalized || normalized.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new TypeError(`VX favicon path '${value}' is unsafe.`);
  }
  return normalized;
}

function existsRegular(publicDir: string, relative: string): boolean {
  const filePath = path.join(publicDir, relative);
  if (!fs.existsSync(filePath)) return false;
  const stats = fs.lstatSync(filePath);
  if (stats.isSymbolicLink()) throw new Error(`VX favicon asset cannot be a symbolic link: '${relative}'.`);
  return stats.isFile();
}

function pngDimensions(bytes: Uint8Array): { width: number; height: number } | undefined {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.byteLength < 24 || signature.some((value, index) => bytes[index] !== value)) return undefined;
  if (readU32BE(bytes, 8) !== 13 || String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR') return undefined;
  const width = readU32BE(bytes, 16);
  const height = readU32BE(bytes, 20);
  if (width < 1 || height < 1) return undefined;
  return { width, height };
}

function icoSizes(bytes: Uint8Array): readonly { width: number; height: number }[] {
  if (bytes.byteLength < 6 || readU16LE(bytes, 0) !== 0 || readU16LE(bytes, 2) !== 1) return Object.freeze([]);
  const count = readU16LE(bytes, 4);
  if (count < 1 || count > 256 || bytes.byteLength < 6 + (count * 16)) return Object.freeze([]);
  const unique = new Map<string, { width: number; height: number }>();
  for (let index = 0; index < count; index++) {
    const offset = 6 + (index * 16);
    const width = bytes[offset] === 0 ? 256 : bytes[offset]!;
    const height = bytes[offset + 1] === 0 ? 256 : bytes[offset + 1]!;
    const payloadBytes = readU32LE(bytes, offset + 8);
    const payloadOffset = readU32LE(bytes, offset + 12);
    if (width < 1 || height < 1 || payloadBytes < 1 || payloadOffset < 6 + (count * 16) || payloadOffset + payloadBytes > bytes.byteLength) return Object.freeze([]);
    unique.set(`${width}x${height}`, { width, height });
  }
  return Object.freeze([...unique.values()].sort((left, right) => (left.width * left.height) - (right.width * right.height) || left.width - right.width));
}

function pngVariantArea(file: string): number {
  const match = PNG_VARIANT.exec(file);
  return match ? Number(match[1]) * Number(match[2]) : Number.MAX_SAFE_INTEGER;
}

function assertContained(root: string, target: string, label: string): void {
  const relative = path.relative(root, target);
  if (path.isAbsolute(relative) || relative === '..' || relative.startsWith(`..${path.sep}`)) throw new TypeError(`VX ${label} must stay inside the project root.`);
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16) | ((bytes[offset + 3] ?? 0) << 24)) >>> 0);
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return ((((bytes[offset] ?? 0) << 24) | ((bytes[offset + 1] ?? 0) << 16) | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0)) >>> 0);
}
