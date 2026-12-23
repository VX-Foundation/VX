import fs from 'node:fs';
import path from 'node:path';
import type { AssetManifest } from './assets/types.js';

export const VX_PWA_DEPLOYMENT_MANIFEST = 'vx.pwa-deployment.json' as const;
export const VX_PWA_SERVICE_WORKER_CACHE_CONTROL = 'no-cache' as const;
export const VX_PWA_MANIFEST_CACHE_CONTROL = 'public, max-age=0, must-revalidate' as const;
export const VX_PWA_METADATA_CACHE_CONTROL = 'no-cache' as const;
export const VX_PWA_IMMUTABLE_ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable' as const;
export const VX_PWA_DEFAULT_STATIC_CACHE_CONTROL = 'public, max-age=0, must-revalidate' as const;

export type PWADeploymentRuleKind = 'service-worker' | 'manifest' | 'metadata' | 'immutable-assets' | 'default-static';
export type PWADeploymentEnforcement = 'runtime' | 'adapter-file' | 'adapter-routes' | 'platform-default' | 'not-applicable';

export interface PWADeploymentHeaderRule {
  readonly kind: PWADeploymentRuleKind;
  readonly pattern: string;
  readonly cacheControl: string;
  readonly required: boolean;
  readonly rationale: string;
}

export interface PWADeploymentManifest {
  readonly schema: 'vx.pwa-deployment';
  readonly version: 1;
  readonly adapter: string;
  readonly serviceWorker: false | Readonly<{ href: '/vx-service-worker.js'; cacheControl: typeof VX_PWA_SERVICE_WORKER_CACHE_CONTROL }>;
  readonly manifest: Readonly<{ href: '/manifest.webmanifest'; cacheControl: typeof VX_PWA_MANIFEST_CACHE_CONTROL }>;
  readonly immutableAssets: Readonly<{ pattern: '/assets/*'; cacheControl: typeof VX_PWA_IMMUTABLE_ASSET_CACHE_CONTROL; samples: readonly string[] }>;
  readonly metadata: Readonly<{ cacheControl: typeof VX_PWA_METADATA_CACHE_CONTROL; paths: readonly string[] }>;
  readonly defaultStatic: Readonly<{ cacheControl: typeof VX_PWA_DEFAULT_STATIC_CACHE_CONTROL }>;
  readonly rules: readonly PWADeploymentHeaderRule[];
  readonly immutableAssetCount: number;
  readonly validation: Readonly<{
    mode: 'fail-closed';
    serviceWorker: 'exact-no-cache' | 'not-applicable';
    manifest: 'revalidate';
    revisionedAssets: 'long-lived-immutable';
    metadata: 'no-cache';
  }>;
}

const PWA_METADATA_PATHS = Object.freeze([
  '/vx.service-worker.json',
  '/vx.precache.json',
  '/vx.runtime-cache.json',
  '/vx.offline.json',
  '/vx.updates.json',
  '/vx.pwa-security.json',
  '/vx.pwa-deployment.json'
] as const);

export function createPWADeploymentManifest(adapter: string, clientDir: string, assetManifest?: AssetManifest): PWADeploymentManifest | undefined {
  if (!isPWAOutput(clientDir)) return undefined;
  const immutableRecords = assetManifest?.assets.filter((asset) => asset.immutable) ?? [];
  const immutableAssetCount = immutableRecords.length || countImmutableAssets(clientDir);
  const immutableSamples = Object.freeze(immutableRecords.map((asset) => asset.publicPath).filter((value) => value.startsWith('/assets/')).slice(0, 8));
  const hasServiceWorker = fs.existsSync(path.join(clientDir, 'vx-service-worker.js'));
  const metadataPaths = Object.freeze(PWA_METADATA_PATHS.filter((resource) => resource === '/vx.pwa-deployment.json' || fs.existsSync(path.join(clientDir, resource.slice(1)))));
  const rules: PWADeploymentHeaderRule[] = [
    ...(hasServiceWorker ? [rule('service-worker', '/vx-service-worker.js', VX_PWA_SERVICE_WORKER_CACHE_CONTROL, 'The browser must revalidate the framework-owned Service Worker on every update check.')] : []),
    rule('manifest', '/manifest.webmanifest', VX_PWA_MANIFEST_CACHE_CONTROL, 'The Web App Manifest remains cacheable only with mandatory revalidation.'),
    ...metadataPaths.map((pattern) => rule('metadata', pattern, VX_PWA_METADATA_CACHE_CONTROL, 'VX PWA deployment/security metadata must not become a stale source of truth.')),
    rule('immutable-assets', '/assets/*', VX_PWA_IMMUTABLE_ASSET_CACHE_CONTROL, 'Content-addressed browser assets are safe to retain for one year because their URLs change with content.'),
    rule('default-static', '/*', VX_PWA_DEFAULT_STATIC_CACHE_CONTROL, 'Unrevisioned static output must revalidate instead of inheriting long-lived immutable caching.')
  ];
  return Object.freeze({
    schema: 'vx.pwa-deployment',
    version: 1,
    adapter,
    serviceWorker: hasServiceWorker ? Object.freeze({ href: '/vx-service-worker.js' as const, cacheControl: VX_PWA_SERVICE_WORKER_CACHE_CONTROL }) : false,
    manifest: Object.freeze({ href: '/manifest.webmanifest', cacheControl: VX_PWA_MANIFEST_CACHE_CONTROL }),
    immutableAssets: Object.freeze({ pattern: '/assets/*', cacheControl: VX_PWA_IMMUTABLE_ASSET_CACHE_CONTROL, samples: immutableSamples }),
    metadata: Object.freeze({ cacheControl: VX_PWA_METADATA_CACHE_CONTROL, paths: metadataPaths }),
    defaultStatic: Object.freeze({ cacheControl: VX_PWA_DEFAULT_STATIC_CACHE_CONTROL }),
    rules: Object.freeze(rules),
    immutableAssetCount,
    validation: Object.freeze({ mode: 'fail-closed', serviceWorker: hasServiceWorker ? 'exact-no-cache' : 'not-applicable', manifest: 'revalidate', revisionedAssets: 'long-lived-immutable', metadata: 'no-cache' })
  });
}

export function writePWADeploymentManifest(adapter: string, clientDir: string, assetManifest?: AssetManifest): Readonly<{ path: string; manifest: PWADeploymentManifest }> | undefined {
  const manifest = createPWADeploymentManifest(adapter, clientDir, assetManifest);
  if (!manifest) return undefined;
  const filePath = path.join(clientDir, VX_PWA_DEPLOYMENT_MANIFEST);
  fs.writeFileSync(filePath, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o644 });
  return Object.freeze({ path: filePath, manifest });
}

export function readPWADeploymentManifest(clientDir: string): PWADeploymentManifest | undefined {
  const filePath = path.join(clientDir, VX_PWA_DEPLOYMENT_MANIFEST);
  if (!fs.existsSync(filePath)) return undefined;
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
  return validatePWADeploymentManifest(parsed);
}

export function validatePWADeploymentManifest(value: unknown): PWADeploymentManifest {
  if (!record(value) || value['schema'] !== 'vx.pwa-deployment' || value['version'] !== 1 || typeof value['adapter'] !== 'string' || value['adapter'].trim().length === 0) {
    throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Invalid deployment header contract.');
  }
  const serviceWorker = value['serviceWorker'];
  const manifest = value['manifest'];
  const immutableAssets = value['immutableAssets'];
  const metadata = value['metadata'];
  const defaultStatic = value['defaultStatic'];
  const validation = value['validation'];
  if (serviceWorker !== false && (!record(serviceWorker) || serviceWorker['href'] !== '/vx-service-worker.js' || serviceWorker['cacheControl'] !== VX_PWA_SERVICE_WORKER_CACHE_CONTROL)) throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Service Worker cache policy drifted.');
  if (!record(manifest) || manifest['href'] !== '/manifest.webmanifest' || manifest['cacheControl'] !== VX_PWA_MANIFEST_CACHE_CONTROL) throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Manifest cache policy drifted.');
  if (!record(immutableAssets) || immutableAssets['pattern'] !== '/assets/*' || immutableAssets['cacheControl'] !== VX_PWA_IMMUTABLE_ASSET_CACHE_CONTROL || !Array.isArray(immutableAssets['samples']) || immutableAssets['samples'].length > 8 || immutableAssets['samples'].some((entry) => typeof entry !== 'string' || !entry.startsWith('/assets/'))) throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Immutable asset cache policy drifted.');
  if (!Number.isInteger(value['immutableAssetCount']) || (value['immutableAssetCount'] as number) < 0 || (immutableAssets['samples'] as unknown[]).length > (value['immutableAssetCount'] as number)) throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Immutable asset count is invalid.');
  if (!record(metadata) || metadata['cacheControl'] !== VX_PWA_METADATA_CACHE_CONTROL || !Array.isArray(metadata['paths'])) throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Metadata cache policy drifted.');
  const metadataPaths = metadata['paths'];
  if (metadataPaths.some((entry) => typeof entry !== 'string' || !(PWA_METADATA_PATHS as readonly string[]).includes(entry)) || new Set(metadataPaths).size !== metadataPaths.length || !metadataPaths.includes('/vx.pwa-deployment.json')) throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Metadata paths are not canonical.');
  if (!record(defaultStatic) || defaultStatic['cacheControl'] !== VX_PWA_DEFAULT_STATIC_CACHE_CONTROL) throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Default static cache policy drifted.');
  if (!record(validation)
    || validation['mode'] !== 'fail-closed'
    || validation['serviceWorker'] !== (serviceWorker === false ? 'not-applicable' : 'exact-no-cache')
    || validation['manifest'] !== 'revalidate'
    || validation['revisionedAssets'] !== 'long-lived-immutable'
    || validation['metadata'] !== 'no-cache') throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Deployment validation policy drifted.');
  if (!Array.isArray(value['rules'])) throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Header rules are missing.');
  const expectedRules: readonly Readonly<{ kind: PWADeploymentRuleKind; pattern: string; cacheControl: string }>[] = [
    ...(serviceWorker === false ? [] : [{ kind: 'service-worker' as const, pattern: '/vx-service-worker.js', cacheControl: VX_PWA_SERVICE_WORKER_CACHE_CONTROL }]),
    { kind: 'manifest', pattern: '/manifest.webmanifest', cacheControl: VX_PWA_MANIFEST_CACHE_CONTROL },
    ...metadataPaths.map((pattern) => ({ kind: 'metadata' as const, pattern, cacheControl: VX_PWA_METADATA_CACHE_CONTROL })),
    { kind: 'immutable-assets', pattern: '/assets/*', cacheControl: VX_PWA_IMMUTABLE_ASSET_CACHE_CONTROL },
    { kind: 'default-static', pattern: '/*', cacheControl: VX_PWA_DEFAULT_STATIC_CACHE_CONTROL }
  ];
  const rules = value['rules'];
  if (rules.length !== expectedRules.length || rules.some((candidate, index) => {
    const expected = expectedRules[index]!;
    return !record(candidate) || candidate['kind'] !== expected.kind || candidate['pattern'] !== expected.pattern || candidate['cacheControl'] !== expected.cacheControl || candidate['required'] !== true || typeof candidate['rationale'] !== 'string' || candidate['rationale'].trim().length === 0;
  })) throw new Error('VX_PWA_DEPLOYMENT_MANIFEST_INVALID: Header rules are not canonical.');
  return value as unknown as PWADeploymentManifest;
}

export function renderPortableHeaders(manifest: PWADeploymentManifest): string {
  // Portable platform header files receive only non-overlapping protected rules.
  // The broad default remains part of the canonical contract/runtime validator because hosts may merge matching rules.
  const lines: string[] = [];
  for (const rule of manifest.rules) {
    if (rule.kind === 'default-static') continue;
    lines.push(rule.pattern, `  Cache-Control: ${rule.cacheControl}`, '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}


export function mergePortableHeaders(existing: string | undefined, manifest: PWADeploymentManifest): string {
  const generated = renderPortableHeaders(manifest);
  if (!existing || !existing.trim()) return generated;
  assertNoProtectedCacheControl(existing, manifest);
  return `${existing.trimEnd()}\n\n# VX PWA P13 managed cache headers\n${generated}`;
}

function assertNoProtectedCacheControl(existing: string, manifest: PWADeploymentManifest): void {
  let pattern: string | undefined;
  const probes = [...(manifest.serviceWorker ? [manifest.serviceWorker.href] : []), manifest.manifest.href, ...manifest.metadata.paths, '/assets/vx-p13-probe.js'];
  for (const raw of existing.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (!/^\s/.test(raw)) { pattern = line; continue; }
    if (!pattern || !/^cache-control\s*:/i.test(line)) continue;
    if (probes.some((probe) => portablePatternMatches(pattern!, probe))) {
      throw new Error(`VX_PWA_DEPLOYMENT_CUSTOM_CACHE_CONTROL_CONFLICT: Existing _headers rule '${pattern}' can affect a VX PWA protected resource. Let the official adapter own Cache-Control for Service Worker, manifest, PWA metadata and revisioned assets.`);
    }
  }
}

function portablePatternMatches(pattern: string, pathname: string): boolean {
  const pathPattern = pattern.startsWith('http://') || pattern.startsWith('https://') ? (() => { try { return new URL(pattern).pathname; } catch { return pattern; } })() : pattern;
  if (pathPattern === pathname) return true;
  const star = pathPattern.indexOf('*');
  if (star < 0) return false;
  const prefix = pathPattern.slice(0, star);
  const suffix = pathPattern.slice(star + 1);
  return pathname.startsWith(prefix) && pathname.endsWith(suffix);
}

export function vercelHeaderRoutes(manifest: PWADeploymentManifest): readonly Readonly<Record<string, unknown>>[] {
  return Object.freeze(manifest.rules.filter((rule) => rule.kind !== 'default-static').map((rule) => Object.freeze({
    src: vercelPattern(rule.pattern),
    headers: Object.freeze({ 'Cache-Control': rule.cacheControl }),
    continue: true
  })));
}

export function deploymentCacheControlForPath(manifest: PWADeploymentManifest, pathname: string): string | undefined {
  if (!pathname.startsWith('/') || pathname.includes('\\') || pathname.includes('\0')) return undefined;
  if (manifest.serviceWorker && pathname === manifest.serviceWorker.href) return manifest.serviceWorker.cacheControl;
  if (pathname === manifest.manifest.href) return manifest.manifest.cacheControl;
  if (manifest.metadata.paths.includes(pathname)) return manifest.metadata.cacheControl;
  if (pathname.startsWith('/assets/')) return manifest.immutableAssets.cacheControl;
  return manifest.defaultStatic.cacheControl;
}

function rule(kind: PWADeploymentRuleKind, pattern: string, cacheControl: string, rationale: string): PWADeploymentHeaderRule {
  return Object.freeze({ kind, pattern, cacheControl, required: true, rationale });
}

function isPWAOutput(clientDir: string): boolean {
  return fs.existsSync(path.join(clientDir, 'manifest.webmanifest'));
}

function countImmutableAssets(clientDir: string): number {
  const directory = path.join(clientDir, 'assets');
  if (!fs.existsSync(directory)) return 0;
  let count = 0;
  const stack = [directory];
  while (stack.length) {
    const current = stack.pop()!;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const target = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(target);
      else if (entry.isFile()) count += 1;
    }
  }
  return count;
}

function vercelPattern(pattern: string): string {
  if (pattern === '/*') return '/(.*)';
  if (pattern.endsWith('/*')) return `${escapeRegex(pattern.slice(0, -1))}(.*)`;
  return escapeRegex(pattern);
}

function escapeRegex(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
