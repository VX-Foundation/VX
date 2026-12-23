import fs from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { classifyAsset } from './classify.js';
import { contentHash, integrityHash, stableId } from './hash.js';
import { createResourceHints } from './hints.js';
import { inspectAssetMetadata } from './metadata.js';
import { createSharpImageTransformer } from './image-transformer.js';
import { generateResponsiveImageVariants } from './responsive.js';
import { optimizeAsset } from './optimize.js';
import type { AssetManifest, AssetPipelineOptions, AssetRecord, ImageTransformer, ResourceHintManifest, ResponsiveImageManifestEntry, ResponsiveImagePlaceholder } from './types.js';

export interface AssetPipelineResult {
  manifestPath: string;
  hintsPath: string;
  manifest: AssetManifest;
  hints: ResourceHintManifest;
  outputFiles: readonly string[];
}

export async function runAssetPipeline(options: AssetPipelineOptions): Promise<AssetPipelineResult> {
  fs.mkdirSync(options.clientDir, { recursive: true });
  copyPublicAssets(options);
  copyDesignSystemAssets(options);
  const responsiveImages = await buildResponsiveImages(options);
  const records = collectOutputAssets(options);
  const bySourceEntries: Array<[string, string]> = [];
  const preferred = new Map<string, AssetRecord>();
  for (const record of records) {
    const current = preferred.get(record.sourcePath);
    if (!current || (!current.immutable && record.immutable)) preferred.set(record.sourcePath, record);
  }
  for (const [sourcePath, record] of [...preferred.entries()].sort(([a], [b]) => a.localeCompare(b))) bySourceEntries.push([sourcePath, record.publicPath]);
  const bySource = Object.fromEntries(bySourceEntries);
  const manifest: AssetManifest = Object.freeze({
    version: 1,
    algorithm: options.integrity,
    assets: Object.freeze(records),
    bySource: Object.freeze(bySource),
    ...(responsiveImages.length ? { responsiveImages: Object.freeze(responsiveImages) } : {})
  });
  const hints = createResourceHints(manifest, options);
  const manifestPath = path.join(options.clientDir, 'vx.assets.json');
  const hintsPath = path.join(options.clientDir, 'vx.hints.json');
  fs.writeFileSync(manifestPath, stableJson(manifest));
  fs.writeFileSync(hintsPath, stableJson(hints));
  const outputFiles = walkFiles(options.clientDir).map(p => path.relative(options.clientDir, p).split(path.sep).join('/'));
  return { manifestPath, hintsPath, manifest, hints, outputFiles };
}



function copyDesignSystemAssets(options: AssetPipelineOptions): void {
  for (const asset of [...(options.designSystemAssets ?? [])].sort((a, b) => a.publicPath.localeCompare(b.publicPath))) {
    if (!asset.publicPath.startsWith('/assets/vx-design/')) throw new Error(`VX design-system asset public path is invalid: '${asset.publicPath}'.`);
    const sourcePath = path.resolve(asset.sourcePath);
    const stats = fs.lstatSync(sourcePath);
    if (stats.isSymbolicLink() || !stats.isFile()) throw new Error(`VX design-system asset source is not a regular file: '${sourcePath}'.`);
    const bytes = fs.readFileSync(sourcePath);
    verifyAssetSri(bytes, asset.integrity, asset.publicPath);
    const target = path.join(options.clientDir, asset.publicPath.replace(/^\/+/, ''));
    if (fs.existsSync(target)) {
      const existing = fs.readFileSync(target);
      if (!existing.equals(bytes)) throw new Error(`VX design-system asset output collision at '${asset.publicPath}'.`);
      continue;
    }
    writeFile(target, bytes);
  }
}

function verifyAssetSri(bytes: Uint8Array, integrity: string, label: string): void {
  const match = /^(sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})$/u.exec(integrity);
  if (!match) throw new Error(`VX design-system asset '${label}' has invalid integrity metadata.`);
  const expected = Buffer.from(match[2]!, 'base64');
  const actual = createHash(match[1]!).update(bytes).digest();
  if (expected.byteLength !== actual.byteLength || !timingSafeEqual(expected, actual)) throw new Error(`VX design-system asset '${label}' failed integrity verification during bundling.`);
}

async function buildResponsiveImages(options: AssetPipelineOptions): Promise<ResponsiveImageManifestEntry[]> {
  if (options.responsiveImages.length === 0) return [];
  const transformer = await createSharpImageTransformer();
  const outputDirectory = path.join(options.clientDir, 'assets', 'images');
  const entries: ResponsiveImageManifestEntry[] = [];
  for (const request of [...options.responsiveImages].sort((a, b) => a.sourcePath.localeCompare(b.sourcePath))) {
    const sourcePath = path.resolve(options.root, request.sourcePath);
    const root = path.resolve(options.root);
    if (sourcePath !== root && !sourcePath.startsWith(`${root}${path.sep}`)) throw new Error(`Responsive image source escapes the project root: '${request.sourcePath}'.`);
    if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) throw new Error(`Responsive image source was not found: '${request.sourcePath}'.`);
    const source = fs.readFileSync(sourcePath);
    const metadata = inspectAssetMetadata(sourcePath, source);
    const variants = await generateResponsiveImageVariants(request, source, outputDirectory, '/assets/images', transformer, options.integrity);
    const placeholder = request.placeholder === 'blur'
      ? await generateBlurPlaceholder(source, request.sourcePath, metadata, transformer)
      : undefined;
    const relativeSource = path.relative(options.root, sourcePath).split(path.sep).join('/');
    const publicRoot = path.resolve(options.publicDir);
    const publicRelative = sourcePath === publicRoot || sourcePath.startsWith(`${publicRoot}${path.sep}`)
      ? path.relative(publicRoot, sourcePath).split(path.sep).join('/')
      : undefined;
    entries.push(Object.freeze({
      sourcePath: relativeSource,
      ...(publicRelative ? { sourcePublicPath: `/${publicRelative}` } : {}),
      ...(metadata ? { metadata } : {}),
      ...(placeholder ? { placeholder } : {}),
      variants
    }));
  }
  return entries;
}

async function generateBlurPlaceholder(
  source: Uint8Array,
  sourcePath: string,
  metadata: { width?: number; height?: number } | undefined,
  transformer: ImageTransformer
): Promise<ResponsiveImagePlaceholder> {
  const width = Math.max(1, Math.min(32, metadata?.width ?? 32));
  const transformed = await transformer({ source, sourcePath, width, format: 'webp', quality: 35 });
  const height = metadata?.width && metadata.height
    ? Math.max(1, Math.round((metadata.height / metadata.width) * width))
    : undefined;
  return Object.freeze({
    format: 'webp',
    dataUri: `data:image/webp;base64,${Buffer.from(transformed).toString('base64')}`,
    width,
    ...(height ? { height } : {}),
    bytes: transformed.byteLength
  });
}

function copyPublicAssets(options: AssetPipelineOptions): void {
  if (!fs.existsSync(options.publicDir)) return;
  for (const sourcePath of walkFiles(options.publicDir)) {
    const relative = safeRelative(options.publicDir, sourcePath);
    assertPublishableAsset(relative);
    // Every deployment target serves `/assets/*` as immutable for one year, which is only correct for
    // names that change with their content. A file kept under its own name there could never be updated.
    if (relative.startsWith('assets/') && options.publicAssetMode !== 'hashed') {
      throw new Error(`Public file '${relative}' would be served from '/assets/', which is reserved for content-hashed build output cached for one year. Move it to another public folder (for example 'public/static/') or set assets.publicAssetMode to 'hashed'.`);
    }
    const original = fs.readFileSync(sourcePath);
    const optimized = options.optimize ? optimizeAsset(sourcePath, original) : original;
    const extension = path.extname(relative);
    const basename = relative.slice(0, Math.max(0, relative.length - extension.length));
    const hashed = `${basename}.${contentHash(optimized)}${extension}`;
    if (options.publicAssetMode !== 'hashed') writeFile(path.join(options.clientDir, relative), optimized);
    if (options.publicAssetMode !== 'preserve') writeFile(path.join(options.clientDir, hashed), optimized);
  }
}

function collectOutputAssets(options: AssetPipelineOptions): AssetRecord[] {
  const records: AssetRecord[] = [];
  const criticalAssets = new Set(options.criticalAssets.map(normalizePublicPath));
  for (const outputPath of walkFiles(options.clientDir)) {
    const relative = safeRelative(options.clientDir, outputPath);
    if (relative === 'vx.assets.json' || relative === 'vx.hints.json') continue;
    const optimized = fs.readFileSync(outputPath);
    const hash = contentHash(optimized);
    const kind = classifyAsset(relative);
    // A file copied from the public folder under its own name can change without changing its address,
    // so only a name that carries this exact content hash may be cached forever.
    const preservedPublicFile = fs.existsSync(path.join(options.publicDir, relative));
    const immutable = preservedPublicFile
      ? relative.includes(`-${hash}`) || relative.includes(`.${hash}`)
      : hasContentHash(relative, hash) || relative.startsWith('assets/');
    const metadata = inspectAssetMetadata(relative, optimized);
    const record: AssetRecord = {
      id: stableId(relative),
      sourcePath: inferSourcePath(options, relative, hash),
      outputPath: relative,
      publicPath: `/${relative}`,
      kind,
      bytes: optimized.byteLength,
      contentHash: hash,
      ...(options.integrity ? { integrity: integrityHash(optimized, options.integrity) } : {}),
      immutable,
      ...(criticalAssets.has(`/${relative}`) ? { critical: true } : {}),
      ...(metadata ? { metadata } : {})
    };
    records.push(Object.freeze(record));
  }
  return records.sort((a, b) => a.outputPath.localeCompare(b.outputPath));
}

function inferSourcePath(options: AssetPipelineOptions, relative: string, hash: string): string {
  if (!fs.existsSync(options.publicDir)) return relative;
  const direct = path.join(options.publicDir, relative);
  if (fs.existsSync(direct)) return path.relative(options.root, direct).split(path.sep).join('/');
  const extension = path.extname(relative);
  const suffix = `.${hash}${extension}`;
  if (relative.endsWith(suffix)) {
    const unhashed = `${relative.slice(0, -suffix.length)}${extension}`;
    const source = path.join(options.publicDir, unhashed);
    if (fs.existsSync(source)) return path.relative(options.root, source).split(path.sep).join('/');
  }
  return relative;
}

function normalizePublicPath(value: string): string {
  const normalized = value.replaceAll('\\', '/');
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

function hasContentHash(relative: string, hash: string): boolean {
  return relative.includes(`-${hash}`) || relative.includes(`.${hash}`) || /[.-][a-f0-9]{8,64}(?=\.)/i.test(relative);
}

function walkFiles(directory: string): string[] {
  if (!fs.existsSync(directory)) return [];
  const output: string[] = [];
  const stack = [directory];
  while (stack.length) {
    const current = stack.pop()!;
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Asset pipeline refuses symbolic link '${full}'.`);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) output.push(full);
    }
  }
  return output.sort();
}

function safeRelative(root: string, filePath: string): string {
  const relative = path.relative(root, filePath);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`Unsafe asset path '${filePath}'.`);
  return relative.split(path.sep).join('/');
}
function assertPublishableAsset(relative: string): void {
  const segments = relative.split('/');
  const name = segments.at(-1)?.toLowerCase() ?? '';
  if (segments.some((segment) => ['.git', '.vx', 'node_modules'].includes(segment))) throw new Error(`Sensitive directory cannot be published as an asset: '${relative}'.`);
  if (name === '.env' || name.startsWith('.env.') || /(?:^|[._-])(?:credentials|service-account|private-key)(?:[._-]|$)/i.test(name)) throw new Error(`Sensitive configuration cannot be published as an asset: '${relative}'.`);
  if (/\.(?:key|pem|p12|pfx|jks|keystore)$/i.test(name) || /^(?:id_rsa|id_ed25519)(?:\.pub)?$/i.test(name)) throw new Error(`Private key material cannot be published as an asset: '${relative}'.`);
}

function writeFile(filePath: string, content: Uint8Array): void { fs.mkdirSync(path.dirname(filePath), { recursive: true }); fs.writeFileSync(filePath, content); }
function stableJson(value: unknown): string { return `${JSON.stringify(sortValue(value), null, 2)}\n`; }
function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, sortValue(child)]));
}
