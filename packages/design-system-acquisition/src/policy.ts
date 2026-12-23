import { isIP } from 'node:net';
import type { DesignSystemRemoteCredentialConfig, DesignSystemRemoteSecurityConfig, DesignSystemRemoteSourceConfig } from '@vx-foundation/types';

const REMOTE_POLICY_FIELDS = new Set(['enabled','allowedHosts','deniedHosts','allowPrivateNetwork','maxBytes','timeoutMs','cache','offline']);
const HTTPS_FIELDS = new Set(['kind','url','credential']);
const FIGMA_FIELDS = new Set(['kind','fileKey','credentialEnv','authentication','host']);
const CREDENTIAL_FIELDS = new Set(['type','env','header']);
const SAFE_ENV = /^[A-Z_][A-Z0-9_]{0,127}$/u;
const SAFE_HEADER = /^[A-Za-z][A-Za-z0-9-]{0,127}$/u;
const BLOCKED_HEADERS = new Set(['authorization','host','connection','proxy-authorization','proxy-authenticate','cookie','set-cookie','content-length','transfer-encoding','upgrade']);

export function validateRemoteSecurityPolicy(input: DesignSystemRemoteSecurityConfig): DesignSystemRemoteSecurityConfig {
  assertPlain(input, 'VX designSystemSecurity.remote');
  exact(input as Record<string, unknown>, REMOTE_POLICY_FIELDS, 'VX designSystemSecurity.remote');
  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') throw new TypeError('VX designSystemSecurity.remote.enabled must be boolean.');
  if (input.allowPrivateNetwork !== undefined && typeof input.allowPrivateNetwork !== 'boolean') throw new TypeError('VX designSystemSecurity.remote.allowPrivateNetwork must be boolean.');
  if (input.cache !== undefined && typeof input.cache !== 'boolean') throw new TypeError('VX designSystemSecurity.remote.cache must be boolean.');
  if (input.offline !== undefined && typeof input.offline !== 'boolean') throw new TypeError('VX designSystemSecurity.remote.offline must be boolean.');
  if (input.deniedHosts !== undefined) {
    if (!Array.isArray(input.deniedHosts) || input.deniedHosts.length > 64) throw new TypeError('VX designSystemSecurity.remote.deniedHosts must contain at most 64 exact hosts.');
    const denied = new Set<string>();
    for (const host of input.deniedHosts) { if (typeof host !== 'string' || !isSafeHost(host) || denied.has(host.toLowerCase())) throw new TypeError(`VX designSystemSecurity.remote.deniedHosts contains invalid/duplicate host '${String(host)}'.`); denied.add(host.toLowerCase()); }
  }
  if (input.allowedHosts !== undefined) {
    if (!Array.isArray(input.allowedHosts) || input.allowedHosts.length === 0 || input.allowedHosts.length > 64) throw new TypeError('VX designSystemSecurity.remote.allowedHosts must contain 1..64 exact hosts.');
    const seen = new Set<string>();
    for (const host of input.allowedHosts) {
      if (typeof host !== 'string' || !isSafeHost(host) || seen.has(host.toLowerCase())) throw new TypeError(`VX designSystemSecurity.remote.allowedHosts contains invalid/duplicate host '${String(host)}'.`);
      seen.add(host.toLowerCase());
    }
  }
  if (input.maxBytes !== undefined && (!Number.isSafeInteger(input.maxBytes) || input.maxBytes < 1024 || input.maxBytes > 16 * 1024 * 1024)) throw new TypeError('VX designSystemSecurity.remote.maxBytes must be an integer between 1024 and 16777216.');
  if (input.timeoutMs !== undefined && (!Number.isSafeInteger(input.timeoutMs) || input.timeoutMs < 250 || input.timeoutMs > 30_000)) throw new TypeError('VX designSystemSecurity.remote.timeoutMs must be an integer between 250 and 30000.');
  return input;
}

export function validateRemoteSource(input: DesignSystemRemoteSourceConfig): DesignSystemRemoteSourceConfig {
  assertPlain(input, 'VX designSystemProvider.remote');
  if (input.kind === 'https') {
    exact(input as Record<string, unknown>, HTTPS_FIELDS, 'VX designSystemProvider.remote');
    validateHttpsUrl(input.url);
    if (input.credential !== undefined) validateCredential(input.credential);
    return input;
  }
  if (input.kind === 'figma') {
    exact(input as Record<string, unknown>, FIGMA_FIELDS, 'VX designSystemProvider.remote');
    if (typeof input.fileKey !== 'string' || !/^[A-Za-z0-9_-]{5,256}$/u.test(input.fileKey)) throw new TypeError('VX Figma remote fileKey is invalid.');
    if (!SAFE_ENV.test(input.credentialEnv)) throw new TypeError('VX Figma remote credentialEnv must be an uppercase environment-variable name.');
    if (input.authentication !== undefined && !['figma-token','bearer'].includes(input.authentication)) throw new TypeError('VX Figma remote authentication is unsupported.');
    if (input.host !== undefined && !['api.figma.com','api.figma-gov.com'].includes(input.host)) throw new TypeError('VX Figma remote host is unsupported.');
    return input;
  }
  throw new TypeError(`VX design-system remote kind '${String((input as {kind?:unknown}).kind)}' is unsupported.`);
}

export function assertRemoteAllowed(remote: DesignSystemRemoteSourceConfig, policyInput: DesignSystemRemoteSecurityConfig): URL {
  const policy = validateRemoteSecurityPolicy(policyInput);
  validateRemoteSource(remote);
  if (policy.enabled !== true) throw new Error('VX_DESIGN_REMOTE_DISABLED: Remote design-system acquisition requires designSystemSecurity.remote.enabled=true.');
  if (!policy.allowedHosts?.length) throw new Error('VX_DESIGN_REMOTE_HOSTS_REQUIRED: Remote design-system acquisition requires an exact allowedHosts list.');
  const url = remote.kind === 'figma'
    ? new URL(`https://${remote.host ?? 'api.figma.com'}/v1/files/${encodeURIComponent(remote.fileKey)}/variables/local`)
    : validateHttpsUrl(remote.url);
  const host = url.hostname.toLowerCase();
  if (policy.deniedHosts?.some((denied) => denied.toLowerCase() === host)) throw new Error(`VX_DESIGN_REMOTE_HOST_DENIED: Host '${host}' is explicitly denied by organization policy.`);
  if (!policy.allowedHosts.some((allowed) => allowed.toLowerCase() === host)) throw new Error(`VX_DESIGN_REMOTE_HOST_DENIED: Host '${host}' is not allowed by organization policy.`);
  return url;
}

export function validateCredential(input: DesignSystemRemoteCredentialConfig): void {
  assertPlain(input, 'VX design-system remote credential'); exact(input as Record<string,unknown>, CREDENTIAL_FIELDS, 'VX design-system remote credential');
  if (!SAFE_ENV.test(input.env)) throw new TypeError('VX remote credential env must be an uppercase environment-variable name.');
  if (input.type === 'bearer') { if ('header' in input && input.header !== undefined) throw new TypeError('VX bearer credential cannot declare header.'); return; }
  if (input.type !== 'header' || typeof input.header !== 'string' || !SAFE_HEADER.test(input.header) || BLOCKED_HEADERS.has(input.header.toLowerCase())) throw new TypeError('VX remote credential header is invalid or security-sensitive.');
}

function validateHttpsUrl(value: string): URL {
  if (typeof value !== 'string' || !value || value.length > 4096 || /[\0\r\n]/u.test(value)) throw new TypeError('VX remote URL is invalid.');
  let url: URL; try { url = new URL(value); } catch { throw new TypeError('VX remote URL is invalid.'); }
  if (url.protocol !== 'https:') throw new TypeError('VX remote URL must use HTTPS.');
  if (url.username || url.password) throw new TypeError('VX remote URL cannot embed credentials.');
  if (url.hash) throw new TypeError('VX remote URL cannot contain fragments.');
  if (url.search) throw new TypeError('VX remote URL cannot contain query parameters; put credentials in environment-backed headers and use a stable endpoint.');
  if (!isSafeHost(url.hostname)) throw new TypeError('VX remote URL hostname is invalid.');
  if (url.port && url.port !== '443') throw new TypeError('VX remote URL must use the default HTTPS port 443.');
  return url;
}
function isSafeHost(host: string): boolean { return host.length <= 253 && host === host.trim() && !host.includes('*') && !host.endsWith('.') && (isIP(host) !== 0 || /^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)*[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/u.test(host)); }
function assertPlain(value: unknown, label: string): void { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${label} must be a plain object.`); const p=Object.getPrototypeOf(value); if (p!==Object.prototype && p!==null) throw new TypeError(`${label} must use a plain object prototype.`); for (const [k,d] of Object.entries(Object.getOwnPropertyDescriptors(value))) if (d.get||d.set) throw new TypeError(`${label} field '${k}' cannot be an accessor.`); }
function exact(value: Record<string,unknown>, allowed: ReadonlySet<string>, label: string): void { for (const key of Object.keys(value)) if (!allowed.has(key)) throw new TypeError(`Unknown field '${key}' in ${label}.`); }
