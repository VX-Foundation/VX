import { PWA_DEPLOYMENT_ARTIFACT, PWA_DEPLOYMENT_HREF, type PWADeploymentArtifact } from './contract.js';

export type PWADeploymentDiagnosticCode =
  | 'VX_PWA_DEPLOYMENT_DESCRIPTOR_INVALID'
  | 'VX_PWA_DEPLOYMENT_FETCH_FAILED'
  | 'VX_PWA_DEPLOYMENT_SERVICE_WORKER_CACHE_INVALID'
  | 'VX_PWA_DEPLOYMENT_MANIFEST_CACHE_INVALID'
  | 'VX_PWA_DEPLOYMENT_METADATA_CACHE_INVALID'
  | 'VX_PWA_DEPLOYMENT_IMMUTABLE_ASSET_CACHE_INVALID';

export interface PWADeploymentDiagnostic {
  readonly code: PWADeploymentDiagnosticCode;
  readonly severity: 'error';
  readonly resource?: string;
  readonly expected?: string;
  readonly actual?: string;
  readonly reason?: string;
}

export interface PWADeploymentValidationResult {
  readonly ok: boolean;
  readonly artifact: PWADeploymentArtifact;
  readonly diagnostics: readonly PWADeploymentDiagnostic[];
  readonly checked: readonly string[];
}

type HeadersLike = { get(name: string): string | null };
type ResponseLike = { ok: boolean; status: number; headers: HeadersLike; json?(): Promise<unknown> };
type FetchLike = (input: string, init?: Readonly<Record<string, unknown>>) => Promise<ResponseLike>;

const PWA_DEPLOYMENT_METADATA_PATHS = new Set<string>([
  '/vx.service-worker.json',
  '/vx.precache.json',
  '/vx.runtime-cache.json',
  '/vx.offline.json',
  '/vx.updates.json',
  '/vx.pwa-security.json',
  '/vx.pwa-deployment.json'
]);

/** Parses the build-owned P13 deployment header contract. */
export function parsePWADeploymentArtifact(value: unknown): PWADeploymentArtifact {
  if (!record(value) || value['schema'] !== 'vx.pwa-deployment' || value['version'] !== 1 || typeof value['adapter'] !== 'string' || value['adapter'].trim().length === 0) fail('descriptor root');
  const serviceWorker = value['serviceWorker'];
  const manifest = value['manifest'];
  const immutableAssets = value['immutableAssets'];
  const metadata = value['metadata'];
  const defaultStatic = value['defaultStatic'];
  const validation = value['validation'];
  if (serviceWorker !== false && (!record(serviceWorker) || serviceWorker['href'] !== '/vx-service-worker.js' || serviceWorker['cacheControl'] !== 'no-cache')) fail('service worker policy');
  if (!record(manifest) || manifest['href'] !== '/manifest.webmanifest' || manifest['cacheControl'] !== 'public, max-age=0, must-revalidate') fail('manifest policy');
  if (!record(immutableAssets) || immutableAssets['pattern'] !== '/assets/*' || immutableAssets['cacheControl'] !== 'public, max-age=31536000, immutable' || !Array.isArray(immutableAssets['samples']) || immutableAssets['samples'].length > 8 || immutableAssets['samples'].some((entry) => typeof entry !== 'string' || !entry.startsWith('/assets/'))) fail('immutable asset policy');
  if (!Number.isInteger(value['immutableAssetCount']) || (value['immutableAssetCount'] as number) < 0 || (immutableAssets['samples'] as unknown[]).length > (value['immutableAssetCount'] as number)) fail('immutable asset count');
  if (!record(metadata) || metadata['cacheControl'] !== 'no-cache' || !Array.isArray(metadata['paths'])) fail('metadata policy');
  const metadataPaths = metadata['paths'];
  if (metadataPaths.some((entry) => typeof entry !== 'string' || !PWA_DEPLOYMENT_METADATA_PATHS.has(entry)) || new Set(metadataPaths).size !== metadataPaths.length || !metadataPaths.includes(PWA_DEPLOYMENT_HREF)) fail('metadata paths');
  if (!record(defaultStatic) || defaultStatic['cacheControl'] !== 'public, max-age=0, must-revalidate') fail('default static policy');
  if (!record(validation)
    || validation['mode'] !== 'fail-closed'
    || validation['serviceWorker'] !== (serviceWorker === false ? 'not-applicable' : 'exact-no-cache')
    || validation['manifest'] !== 'revalidate'
    || validation['revisionedAssets'] !== 'long-lived-immutable'
    || validation['metadata'] !== 'no-cache') fail('validation mode');
  if (!Array.isArray(value['rules'])) fail('header rules');
  const expectedRules = [
    ...(serviceWorker === false ? [] : [{ kind: 'service-worker', pattern: '/vx-service-worker.js', cacheControl: 'no-cache' }]),
    { kind: 'manifest', pattern: '/manifest.webmanifest', cacheControl: 'public, max-age=0, must-revalidate' },
    ...metadataPaths.map((pattern) => ({ kind: 'metadata', pattern, cacheControl: 'no-cache' })),
    { kind: 'immutable-assets', pattern: '/assets/*', cacheControl: 'public, max-age=31536000, immutable' },
    { kind: 'default-static', pattern: '/*', cacheControl: 'public, max-age=0, must-revalidate' }
  ] as const;
  if (value['rules'].length !== expectedRules.length || value['rules'].some((candidate, index) => {
    const expected = expectedRules[index]!;
    return !record(candidate) || candidate['kind'] !== expected.kind || candidate['pattern'] !== expected.pattern || candidate['cacheControl'] !== expected.cacheControl || candidate['required'] !== true || typeof candidate['rationale'] !== 'string' || candidate['rationale'].trim().length === 0;
  })) fail('header rules');
  return value as unknown as PWADeploymentArtifact;
}

/**
 * Probes a deployed PWA and verifies the response cache semantics that P13 requires.
 * The helper is read-only: it never registers/updates the Service Worker and never mutates storage.
 */
export async function validatePWADeployment(baseURL: string, options: Readonly<{ fetch?: FetchLike; artifact?: unknown; maxImmutableSamples?: number }> = {}): Promise<PWADeploymentValidationResult> {
  const origin = deploymentOrigin(baseURL);
  const fetcher = options.fetch ?? ((globalThis as unknown as { fetch?: FetchLike }).fetch);
  if (!fetcher) throw new Error('VX_PWA_DEPLOYMENT_FETCH_UNAVAILABLE: No fetch implementation is available.');
  const diagnostics: PWADeploymentDiagnostic[] = [];
  const checked: string[] = [];
  let artifact: PWADeploymentArtifact;
  let descriptorCacheControl: string | undefined;
  if (options.artifact !== undefined) {
    artifact = parsePWADeploymentArtifact(options.artifact);
  } else {
    const descriptorURL = new URL(PWA_DEPLOYMENT_HREF, origin).href;
    let response: ResponseLike;
    try { response = await fetcher(descriptorURL, { method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error' }); }
    catch (error) { throw new Error(`VX_PWA_DEPLOYMENT_FETCH_FAILED: ${message(error)}`); }
    if (!response.ok || typeof response.json !== 'function') throw new Error(`VX_PWA_DEPLOYMENT_FETCH_FAILED: ${descriptorURL} returned ${response.status}.`);
    descriptorCacheControl = response.headers.get('cache-control') ?? undefined;
    artifact = parsePWADeploymentArtifact(await response.json());
  }

  if (artifact.serviceWorker) await inspect(fetcher, origin, artifact.serviceWorker.href, artifact.serviceWorker.cacheControl, 'VX_PWA_DEPLOYMENT_SERVICE_WORKER_CACHE_INVALID', diagnostics, checked);
  await inspect(fetcher, origin, artifact.manifest.href, artifact.manifest.cacheControl, 'VX_PWA_DEPLOYMENT_MANIFEST_CACHE_INVALID', diagnostics, checked);
  for (const resource of artifact.metadata.paths) {
    if (resource === PWA_DEPLOYMENT_HREF && descriptorCacheControl !== undefined) {
      checked.push(resource);
      const actual = normalizeCacheControl(descriptorCacheControl);
      if (actual !== normalizeCacheControl(artifact.metadata.cacheControl)) diagnostics.push(Object.freeze({ code: 'VX_PWA_DEPLOYMENT_METADATA_CACHE_INVALID', severity: 'error', resource, expected: artifact.metadata.cacheControl, actual: actual || '(missing)' }));
      continue;
    }
    await inspect(fetcher, origin, resource, artifact.metadata.cacheControl, 'VX_PWA_DEPLOYMENT_METADATA_CACHE_INVALID', diagnostics, checked);
  }
  const sampleLimit = bounded(options.maxImmutableSamples ?? 3, 0, 8);
  for (const resource of artifact.immutableAssets.samples.slice(0, sampleLimit)) {
    await inspect(fetcher, origin, resource, artifact.immutableAssets.cacheControl, 'VX_PWA_DEPLOYMENT_IMMUTABLE_ASSET_CACHE_INVALID', diagnostics, checked);
  }
  return Object.freeze({ ok: diagnostics.length === 0, artifact, diagnostics: Object.freeze(diagnostics), checked: Object.freeze(checked) });
}

export function assertPWADeployment(result: PWADeploymentValidationResult): void {
  if (result.ok) return;
  const first = result.diagnostics[0]!;
  throw new Error(`${first.code}: ${first.resource ?? 'deployment'} expected '${first.expected ?? 'valid'}' but received '${first.actual ?? first.reason ?? 'invalid'}'.`);
}

async function inspect(fetcher: FetchLike, origin: string, resource: string, expected: string, code: PWADeploymentDiagnosticCode, diagnostics: PWADeploymentDiagnostic[], checked: string[]): Promise<void> {
  checked.push(resource);
  let response: ResponseLike;
  try { response = await fetcher(new URL(resource, origin).href, { method: 'HEAD', cache: 'no-store', credentials: 'omit', redirect: 'error' }); }
  catch (error) { diagnostics.push(Object.freeze({ code: 'VX_PWA_DEPLOYMENT_FETCH_FAILED', severity: 'error', resource, reason: message(error) })); return; }
  if (!response.ok) { diagnostics.push(Object.freeze({ code: 'VX_PWA_DEPLOYMENT_FETCH_FAILED', severity: 'error', resource, reason: `HTTP ${response.status}` })); return; }
  const actual = normalizeCacheControl(response.headers.get('cache-control'));
  if (actual !== normalizeCacheControl(expected)) diagnostics.push(Object.freeze({ code, severity: 'error', resource, expected, actual: actual || '(missing)' }));
}

function deploymentOrigin(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { throw new TypeError('VX_PWA_DEPLOYMENT_URL_INVALID: baseURL must be an absolute http(s) URL.'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new TypeError('VX_PWA_DEPLOYMENT_URL_INVALID: baseURL must use http(s).');
  url.pathname = '/'; url.search = ''; url.hash = '';
  return url.href;
}
function normalizeCacheControl(value: string | null): string { return (value ?? '').split(',').map((item) => item.trim().toLowerCase()).filter(Boolean).sort().join(', '); }
function bounded(value: number, min: number, max: number): number { if (!Number.isInteger(value) || value < min || value > max) throw new TypeError(`VX_PWA_DEPLOYMENT_SAMPLE_LIMIT_INVALID: expected ${min}..${max}.`); return value; }
function message(value: unknown): string { return value instanceof Error ? value.message : String(value); }
function fail(reason: string): never { throw new Error(`VX_PWA_DEPLOYMENT_DESCRIPTOR_INVALID: Invalid ${reason}.`); }
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }

export { PWA_DEPLOYMENT_ARTIFACT, PWA_DEPLOYMENT_HREF };
