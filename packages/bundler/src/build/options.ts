import fs from 'node:fs';
import path from 'node:path';
import type { AdapterConfig, AdapterName, BuildTarget } from '@vx-foundation/types';
import type { BuildOptions, NormalizedBuildOptions } from './types.js';
import { adapterCapabilities, normalizeAdapterName } from '../adapters/registry.js';
import { validateBuildOptionsInput } from './validation.js';
import { normalizeSEOConfig } from '@vx-foundation/router/seo';
import { validateDocumentLinks } from '../document-links.js';
import { validateServiceWorkers } from '../service-workers.js';

const DEFAULT_TARGETS: Readonly<Record<string, readonly BuildTarget[]>> = Object.freeze({
  node: ['browser', 'server'],
  'node-standalone': ['browser', 'server'],
  docker: ['browser', 'server'],
  static: ['browser', 'server', 'static'],
  'cloudflare-workers': ['browser', 'edge'],
  'cloudflare-pages': ['browser', 'edge'],
  vercel: ['browser', 'server'],
  netlify: ['browser', 'server'],
  'aws-lambda': ['browser', 'server'],
  serverless: ['browser', 'server'],
  'generic-serverless': ['browser', 'server'],
  bun: ['browser', 'server'],
  deno: ['browser', 'edge'],
  edge: ['browser', 'edge'],
  'edge-runtime': ['browser', 'edge']
});

export function normalizeBuildOptions(options: BuildOptions): NormalizedBuildOptions {
  validateBuildOptionsInput(options);
  const root = path.resolve(options.root);
  const outDir = options.outDir ? path.resolve(root, options.outDir) : path.join(root, 'dist');
  assertContainedDirectory(root, outDir, 'outDir', false);
  const srcDir = options.srcDir ?? 'src';
  // The output directory is deleted before every build, so it can never hold or be the application source.
  const sourceRoot = path.resolve(root, srcDir);
  if (outDir === sourceRoot || sourceRoot.startsWith(`${outDir}${path.sep}`) || outDir.startsWith(`${sourceRoot}${path.sep}`)) {
    throw new TypeError(`VX outDir '${path.relative(root, outDir)}' overlaps the source directory '${path.relative(root, sourceRoot) || '.'}'; the build would delete it.`);
  }
  const outDirTopLevel = path.relative(root, outDir).split(path.sep)[0];
  if (outDirTopLevel === 'node_modules' || outDirTopLevel === '.git') {
    throw new TypeError(`VX outDir cannot be inside '${outDirTopLevel}'.`);
  }
  const adapter = normalizeAdapter(options.adapter ?? 'node');
  const adapterName = normalizeAdapterName(adapter.name);
  const targetDefaults: readonly BuildTarget[] = DEFAULT_TARGETS[adapterName] ?? (['browser', 'server'] as const);
  const targets: readonly BuildTarget[] = Object.freeze(deduplicate<BuildTarget>(options.targets ?? targetDefaults));
  const mode = options.mode ?? 'production';
  validateTargets(targets, adapterName, typeof adapter.options?.['module'] === 'string');
  const serviceWorkers = validateServiceWorkers(options.serviceWorkers ?? []);
  if (serviceWorkers.length > 0 && !targets.includes('browser')) throw new TypeError('VX service-worker registration requires the browser build target.');
  const assets = options.assets ?? {};
  const publicDir = path.resolve(root, assets.publicDir ?? 'public');
  assertContainedDirectory(root, publicDir, 'assets.publicDir', false);
  if (publicDir === outDir || publicDir.startsWith(`${outDir}${path.sep}`)) throw new TypeError('VX public assets directory cannot be inside the build output directory.');
  const dependency = options.dependencyOptimization ?? {};
  const chunk = options.chunkPolicy ?? {};
  const styles = options.styles ?? {};
  const styleFiles = (styles.files ?? []).map((file) => {
    const absolute = path.resolve(root, file);
    assertContainedDirectory(root, absolute, 'styles.files', true);
    if (!fs.existsSync(absolute) || fs.lstatSync(absolute).isSymbolicLink() || !fs.statSync(absolute).isFile()) {
      throw new TypeError(`VX styles file '${file}' must be a regular file inside the project root.`);
    }
    return path.relative(root, absolute).split(path.sep).join('/');
  });
  return {
    root,
    outDir,
    srcDir,
    pagesDir: path.join(srcDir, 'pages'),
    publicDir,
    adapter: Object.freeze({ ...adapter, name: adapterName }),
    mode,
    targets,
    sourceMaps: options.sourceMaps ?? (mode === 'production' ? 'hidden' : 'linked'),
    incremental: options.incremental ?? true,
    deterministic: options.deterministic ?? true,
    reproducible: options.reproducible ?? true,
    bundleAnalysis: options.bundleAnalysis ?? true,
    chunkPolicy: Object.freeze({
      maxInitialBytes: chunk.maxInitialBytes ?? 350_000,
      maxAsyncBytes: chunk.maxAsyncBytes ?? 500_000,
      maxChunkBytes: chunk.maxChunkBytes ?? 750_000,
      maxChunkCount: chunk.maxChunkCount ?? 120,
      minimumSharedBytes: chunk.minimumSharedBytes ?? 20_000,
      enforce: chunk.enforce ?? false
    }),
    dependencyOptimization: Object.freeze({
      enabled: dependency.enabled ?? true,
      include: Object.freeze([...(dependency.include ?? [])]),
      exclude: Object.freeze([...(dependency.exclude ?? [])]),
      force: dependency.force ?? false
    }),
    assets: Object.freeze({
      publicDir: assets.publicDir ?? 'public',
      publicAssetMode: assets.publicAssetMode ?? 'both',
      inlineLimitBytes: assets.inlineLimitBytes ?? 4_096,
      integrity: assets.integrity ?? 'sha384',
      preload: assets.preload ?? true,
      prefetch: assets.prefetch ?? false,
      optimize: assets.optimize ?? true,
      responsiveImages: Object.freeze([...(assets.responsiveImages ?? [])])
    }),
    styles: Object.freeze({ mode: styles.mode ?? 'static', files: Object.freeze(styleFiles) }),
    ...(options.favicon !== undefined ? { favicon: typeof options.favicon === 'object' && options.favicon !== null ? Object.freeze({ ...options.favicon }) : options.favicon } : {}),
    viewTransformers: Object.freeze([...(options.viewTransformers ?? [])]),
    routeMiddlewares: Object.freeze([...(options.routeMiddlewares ?? [])]),
    seo: normalizeSEOConfig(options.seo),
    documentLinks: validateDocumentLinks(options.documentLinks ?? []),
    serviceWorkers,
    externalFrameworkDiagnosticHints: Object.freeze([...(options.externalFrameworkDiagnosticHints ?? [])].map((hint) => Object.freeze({ ...hint, extensions: Object.freeze([...hint.extensions]) }))),
    ...(options.designSystem ? { designSystem: Object.freeze({ ...options.designSystem }) } : {}),
    ...(options.library ? { library: options.library } : {})
  };
}

function normalizeAdapter(value: AdapterName | AdapterConfig): AdapterConfig {
  return typeof value === 'string' ? { name: value } : { name: value.name, ...(value.options ? { options: Object.freeze({ ...value.options }) } : {}) };
}

function validateTargets(targets: readonly BuildTarget[], adapter: string, customAdapter: boolean): void {
  if (targets.length === 0) throw new TypeError('VX build requires at least one target.');
  if (!targets.includes('library') && !customAdapter) {
    const supported = adapterCapabilities(adapter).targets;
    for (const target of targets) if (!supported.includes(target)) throw new TypeError(`Adapter '${adapter}' does not support build target '${target}'.`);
  }
  if (targets.includes('static') && !targets.includes('browser')) throw new TypeError('Static generation requires the browser target.');
  if (targets.includes('static') && !targets.includes('server')) throw new TypeError('Static generation requires the server renderer target.');
  if (targets.includes('library') && targets.length > 1) throw new TypeError('Library builds cannot be combined with application targets.');
}

function deduplicate<T>(values: readonly T[]): T[] { return [...new Set(values)]; }

function assertContainedDirectory(root: string, directory: string, name: string, allowRoot: boolean): void {
  const relative = path.relative(root, directory);
  if (path.isAbsolute(relative) || relative.startsWith('..')) throw new TypeError(`VX ${name} must remain inside the project root.`);
  if (!allowRoot && relative === '') throw new TypeError(`VX ${name} cannot be the project root.`);
}
