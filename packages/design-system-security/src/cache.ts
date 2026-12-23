import { createHash } from 'node:crypto';
import { canonicalizeDesignSystemValue, parseDesignSystemIR, parseStrictDesignJson, validateDesignComponentMappings } from '@vx-foundation/design-system';
import type { DesignSystemProviderResult } from '@vx-foundation/design-system-providers';
import { readVerifiedProjectFile, writeProjectFileAtomic } from './filesystem.js';

const CACHE_SCHEMA = 'https://vx.veellv.tech/schemas/design-system-import-cache/v1' as const;
const CACHE_ROOT = '.vx/cache/design-systems';
const MAX_CACHE_BYTES = 8 * 1024 * 1024;

export interface DesignSystemImportCacheInput {
  sourceIntegrity: string;
  configuredFormat: string;
  name: string;
  version: string;
  providerOptions: unknown;
  pipelineVersion: 1;
}

export function createDesignSystemImportCacheKey(input: DesignSystemImportCacheInput): string {
  const digest = createHash('sha256').update(canonicalizeDesignSystemValue(input)).digest('hex');
  return `v1-${digest}`;
}

export function readDesignSystemImportCache(root: string, key: string): DesignSystemProviderResult | undefined {
  safeKey(key);
  const result = readVerifiedProjectFile(root, `${CACHE_ROOT}/${key}.json`, MAX_CACHE_BYTES, 'VX design-system import cache', false);
  if (!result) return undefined;
  try { return parseCacheRecord(result.source, key); }
  catch { return undefined; }
}

export function writeDesignSystemImportCache(root: string, key: string, result: DesignSystemProviderResult): string {
  safeKey(key);
  const record = { schema: CACHE_SCHEMA, cacheVersion: 1, key, result };
  const serialized = `${canonicalizeDesignSystemValue(record)}\n`;
  return writeProjectFileAtomic(root, `${CACHE_ROOT}/${key}.json`, serialized, MAX_CACHE_BYTES, 'VX design-system import cache');
}

function parseCacheRecord(source: string, expectedKey: string): DesignSystemProviderResult {
  if (Buffer.byteLength(source, 'utf8') > MAX_CACHE_BYTES) throw new Error('cache oversized');
  const raw = parseStrictDesignJson(source);
  if (!plain(raw) || raw['schema'] !== CACHE_SCHEMA || raw['cacheVersion'] !== 1 || raw['key'] !== expectedKey || !plain(raw['result'])) throw new Error('invalid cache record');
  const r = raw['result']; const metadata = r['metadata'];
  if (!plain(metadata) || typeof metadata['id'] !== 'string' || typeof metadata['format'] !== 'string' || metadata['deterministic'] !== true || metadata['pipelineVersion'] !== 1 || typeof r['revision'] !== 'string' || !Array.isArray(r['mappings']) || !Array.isArray(r['warnings'])) throw new Error('invalid cached result');
  const system = parseDesignSystemIR(r['system']); const mappings = validateDesignComponentMappings(system, r['mappings'] as never);
  const revision = `sha256-${createHash('sha256').update(canonicalizeDesignSystemValue({ system, mappings })).digest('base64')}`;
  if (revision !== r['revision']) throw new Error('cached semantic revision mismatch');
  const warnings = r['warnings']; if (warnings.some((item) => typeof item !== 'string')) throw new Error('invalid cached warnings');
  return Object.freeze({ metadata: Object.freeze({ id: metadata['id'], format: metadata['format'] as never, deterministic: true as const, pipelineVersion: 1 as const, ...(typeof metadata['source'] === 'string' ? { source: metadata['source'] } : {}) }), system, mappings, revision, warnings: Object.freeze([...warnings] as string[]) });
}
function safeKey(value: string): void { if (!/^v1-[a-f0-9]{64}$/u.test(value)) throw new TypeError('VX design-system import cache key is invalid.'); }
function plain(value: unknown): value is Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) return false; const p = Object.getPrototypeOf(value); return (p === Object.prototype || p === null) && Object.values(Object.getOwnPropertyDescriptors(value)).every((d) => !d.get && !d.set); }
