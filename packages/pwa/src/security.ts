import {
  PWA_SECURITY_ARTIFACT,
  PWA_SECURITY_HREF,
  type PWASecurityArtifact
} from './contract.js';

export type PWASecurityDiagnosticCode =
  | 'VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED'
  | 'VX_PWA_SET_COOKIE_CACHE_DENIED'
  | 'VX_PWA_VARY_CACHE_DENIED'
  | 'VX_PWA_CACHE_KEY_DENIED'
  | 'VX_PWA_CACHE_REDIRECT_DENIED'
  | 'VX_PWA_CACHE_BUDGET_EXCEEDED'
  | 'VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED'
  | 'VX_PWA_SERVICE_WORKER_CODE_INTEGRITY_FAILED'
  | 'VX_PWA_SERVICE_WORKER_OWNERSHIP_MISMATCH'
  | 'VX_PWA_STORAGE_PURGED';

export interface PWASecurityDiagnostic {
  code: PWASecurityDiagnosticCode;
  severity?: 'info' | 'warning' | 'error';
  pathname?: string;
  resource?: string;
  reason?: string;
  deleted?: number;
}

type EventTargetLike = {
  addEventListener?(type: string, listener: (event: unknown) => void): void;
  removeEventListener?(type: string, listener: (event: unknown) => void): void;
  dispatchEvent?(event: unknown): boolean;
  CustomEvent?: new (type: string, init?: { detail?: unknown }) => unknown;
};

interface BuildResultLike {
  pwaSecurity?: unknown;
  security?: unknown;
}

/** Reads the build-owned P10 security/storage summary. */
export function resolvePWASecurityArtifact(buildResult: unknown): PWASecurityArtifact | undefined {
  if (!record(buildResult)) return undefined;
  const value = (buildResult as BuildResultLike).pwaSecurity ?? (buildResult as BuildResultLike).security;
  if (!record(value)) return undefined;
  if (value['schema'] !== 'vx.pwa-security' || value['version'] !== 1) throw new Error('VX_PWA_SECURITY_ARTIFACT_INVALID: Bundler returned an invalid P10 security contract.');
  const scope = exactScope(value['scope']);
  const scopeFingerprint = exactHex(value['scopeFingerprint'], 20, 'scope fingerprint');
  const effectiveRevision = sha256(value['effectiveRevision'], 'effective revision');
  const scriptFingerprint = sha256(value['scriptFingerprint'], 'script fingerprint');
  const storage = value['storage']; const privateResponses = value['privateResponses']; const cacheKey = value['cacheKey'];
  if (!record(storage) || storage['schemaVersion'] !== 1 || storage['migration'] !== 'scope-registry-plus-fingerprinted-cache-names' || storage['purge'] !== 'explicit-current-scope-registry') throw new Error('VX_PWA_SECURITY_ARTIFACT_INVALID: Storage governance is invalid.');
  if (!record(privateResponses) || privateResponses['default'] !== 'deny' || privateResponses['vary'] !== 'empty-only') throw new Error('VX_PWA_SECURITY_ARTIFACT_INVALID: Private-response governance is invalid.');
  if (!record(cacheKey) || cacheKey['normalization'] !== 'origin-plus-canonical-path') throw new Error('VX_PWA_SECURITY_ARTIFACT_INVALID: Cache-key governance is invalid.');
  const maxManagedCaches = boundedInt(storage['maxManagedCaches'], 1, 32, 'maxManagedCaches');
  const maxManagedBytes = boundedInt(storage['maxManagedBytes'], 0, 256 * 1024 * 1024, 'maxManagedBytes');
  return Object.freeze({ href: PWA_SECURITY_HREF, descriptorArtifact: PWA_SECURITY_ARTIFACT, schemaVersion: 1, scope, scopeFingerprint, effectiveRevision, scriptFingerprint, maxManagedCaches, maxManagedBytes, privateResponses: 'deny', vary: 'empty-only', cacheKey: 'origin-plus-canonical-path', migration: 'scope-registry-plus-fingerprinted-cache-names', purge: 'explicit-current-scope-registry' });
}

/** Subscribes to fail-closed P10 runtime diagnostics emitted by the framework-owned worker. */
export function onPWASecurityDiagnostic(listener: (diagnostic: PWASecurityDiagnostic) => void): () => void {
  if (typeof listener !== 'function') throw new TypeError('VX PWA security diagnostic listener must be a function.');
  const browser = globalThis as unknown as EventTargetLike;
  if (!browser.addEventListener) return () => {};
  const handler = (event: unknown) => { const detail = record((event as { detail?: unknown })?.detail) ? (event as { detail: Record<string, unknown> }).detail : undefined; if (!detail || !isCode(detail['code'])) return; listener(Object.freeze({ code: detail['code'], ...(isSeverity(detail['severity']) ? { severity: detail['severity'] } : {}), ...(text(detail['pathname']) ? { pathname: text(detail['pathname'])! } : {}), ...(text(detail['resource']) ? { resource: text(detail['resource'])! } : {}), ...(text(detail['reason']) ? { reason: text(detail['reason'])! } : {}), ...(Number.isInteger(detail['deleted']) ? { deleted: detail['deleted'] as number } : {}) })); };
  browser.addEventListener('vx:pwa:security-diagnostic', handler);
  return () => browser.removeEventListener?.('vx:pwa:security-diagnostic', handler);
}

/** Requests an explicit purge of VX-managed caches for the current worker revision/scope. */
export function purgePWAStorage(): boolean {
  const browser = globalThis as unknown as EventTargetLike;
  if (!browser.dispatchEvent || !browser.CustomEvent) return false;
  browser.dispatchEvent(new browser.CustomEvent('vx:pwa:purge-storage'));
  return true;
}

const CODES = new Set<PWASecurityDiagnosticCode>(['VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED','VX_PWA_SET_COOKIE_CACHE_DENIED','VX_PWA_VARY_CACHE_DENIED','VX_PWA_CACHE_KEY_DENIED','VX_PWA_CACHE_REDIRECT_DENIED','VX_PWA_CACHE_BUDGET_EXCEEDED','VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED','VX_PWA_SERVICE_WORKER_CODE_INTEGRITY_FAILED','VX_PWA_SERVICE_WORKER_OWNERSHIP_MISMATCH','VX_PWA_STORAGE_PURGED']);
function isCode(value: unknown): value is PWASecurityDiagnosticCode { return typeof value === 'string' && CODES.has(value as PWASecurityDiagnosticCode); }
function isSeverity(value: unknown): value is 'info'|'warning'|'error' { return value === 'info' || value === 'warning' || value === 'error'; }
function text(value: unknown): string | undefined { return typeof value === 'string' && value.length > 0 ? value : undefined; }
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function sha256(value: unknown, label: string): string { if (typeof value !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(value)) throw new Error(`VX_PWA_SECURITY_ARTIFACT_INVALID: Invalid ${label}.`); return value; }
function exactHex(value: unknown, length: number, label: string): string { if (typeof value !== 'string' || !new RegExp(`^[a-f0-9]{${length}}$`).test(value)) throw new Error(`VX_PWA_SECURITY_ARTIFACT_INVALID: Invalid ${label}.`); return value; }
function exactScope(value: unknown): string { if (typeof value !== 'string' || !value.startsWith('/') || !value.endsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('?') || value.includes('#') || value.split('/').some((v) => v === '..')) throw new Error('VX_PWA_SECURITY_ARTIFACT_INVALID: Invalid scope.'); return value; }
function boundedInt(value: unknown, min: number, max: number, label: string): number { if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) throw new Error(`VX_PWA_SECURITY_ARTIFACT_INVALID: Invalid ${label}.`); return value as number; }
