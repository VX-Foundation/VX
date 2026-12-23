import { lookup } from 'node:dns/promises';
import { lstatSync, existsSync, readFileSync, realpathSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { parseStrictGovernanceJson } from './json.js';
import { validateOrganizationPolicyDistribution, verifyOrganizationPolicyDistribution } from './bundle.js';
import { organizationPolicyBundleHash, organizationPolicyFingerprint, organizationTrustStoreFingerprint } from './signing.js';
import { createOrganizationGovernanceHistoryRecord, readOrganizationGovernanceHistory, validateOrganizationGovernanceState, assertGovernanceStateMatches } from './history.js';
import { validateOrganizationTrustStore } from './validate.js';
import {
  ORGANIZATION_GOVERNANCE_STATE_SCHEMA,
  ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA,
  type OrganizationGovernanceHistoryRecord,
  type OrganizationGovernanceState,
  type OrganizationPolicyDistribution
} from './types.js';

const MAX_DISTRIBUTION_BYTES = 32 * 1024 * 1024;
const MAX_TRUST_BYTES = 2 * 1024 * 1024;
const MAX_STATE_BYTES = 256 * 1024;
const MAX_HISTORY_BYTES = 64 * 1024 * 1024;
const ENV_NAME = /^[A-Z_][A-Z0-9_]{0,127}$/u;

export interface SyncOrganizationPolicyDistributionOptions {
  url: string;
  bootstrapTrustStoreFile: string;
  distributionFile: string;
  stateFile: string;
  historyFile: string;
  tokenEnv?: string;
  allowPrivateNetwork?: boolean;
  timeoutMs?: number;
  maxBytes?: number;
  now?: Date;
  root?: string;
}

export interface SyncOrganizationPolicyDistributionResult {
  organization: string;
  policyEpoch: number;
  trustEpoch: number;
  bundleHash: string;
  acceptedBundles: number;
  state: OrganizationGovernanceState;
}

export async function syncOrganizationPolicyDistribution(options: SyncOrganizationPolicyDistributionOptions): Promise<SyncOrganizationPolicyDistributionResult> {
  const url = validateDistributionUrl(options.url);
  const bootstrapFile = secureExistingFile(options.bootstrapTrustStoreFile, MAX_TRUST_BYTES, 'bootstrap trust store');
  const distributionFile = safeAbsoluteOutput(options.distributionFile, 'distribution');
  const stateFile = safeAbsoluteOutput(options.stateFile, 'state');
  const historyFile = safeAbsoluteOutput(options.historyFile, 'history');
  if (options.root) for (const [label, file] of [['bootstrap trust store', bootstrapFile], ['distribution', distributionFile], ['state', stateFile], ['history', historyFile]] as const) assertOutsideProject(options.root, file, label);

  const bootstrapTrustStore = validateOrganizationTrustStore(parseStrictGovernanceJson(readFileSync(bootstrapFile, 'utf8')));
  const timeoutMs = bounded(options.timeoutMs ?? 10_000, 250, 30_000, 'timeoutMs');
  const maxBytes = bounded(options.maxBytes ?? MAX_DISTRIBUTION_BYTES, 1024, MAX_DISTRIBUTION_BYTES, 'maxBytes');
  const headers: Readonly<Record<string, string>> = options.tokenEnv ? authorizationHeader(options.tokenEnv) : Object.freeze({});
  const response = await requestHttps({ url, timeoutMs, maxBytes, allowPrivateNetwork: options.allowPrivateNetwork === true, headers });
  if (response.status !== 200) throw new Error(`VX_GOVERNANCE_DISTRIBUTION_HTTP_ERROR: Central policy endpoint returned HTTP ${response.status}.`);
  const remoteRaw = parseStrictGovernanceJson(response.body);
  const verifiedRemote = verifyOrganizationPolicyDistribution(remoteRaw, { bootstrapTrustStore, now: options.now ?? new Date() });

  let currentState: OrganizationGovernanceState | undefined;
  const history = existsSync(historyFile) ? readOrganizationGovernanceHistory(secureExistingFile(historyFile, MAX_HISTORY_BYTES, 'history')) : Object.freeze({ records: Object.freeze([] as OrganizationGovernanceHistoryRecord[]), sequence: 0, head: null });
  if (existsSync(stateFile)) {
    currentState = validateOrganizationGovernanceState(parseStrictGovernanceJson(readFileSync(secureExistingFile(stateFile, MAX_STATE_BYTES, 'state'), 'utf8')));
    if (currentState.organization !== verifiedRemote.latest.organization) throw new Error('VX_GOVERNANCE_DISTRIBUTION_ORGANIZATION_MISMATCH: Central distribution belongs to another organization.');
    assertGovernanceStateMatches(currentState, {
      organization: currentState.organization,
      policyEpoch: currentState.policyEpoch,
      trustEpoch: currentState.trustEpoch,
      bundleHash: currentState.bundleHash,
      policyFingerprint: currentState.policyFingerprint,
      trustStoreFingerprint: currentState.trustStoreFingerprint
    }, history);
    if (verifiedRemote.latest.policyEpoch < currentState.policyEpoch) throw new Error(`VX_GOVERNANCE_ROLLBACK_DENIED: Central endpoint offered policy epoch ${verifiedRemote.latest.policyEpoch}, current accepted epoch is ${currentState.policyEpoch}.`);
    const anchor = verifiedRemote.distribution.bundles.find((bundle) => bundle.policyEpoch === currentState!.policyEpoch);
    if (!anchor || organizationPolicyBundleHash(anchor) !== currentState.bundleHash) throw new Error('VX_GOVERNANCE_DISTRIBUTION_FORK_DENIED: Central distribution no longer contains the previously accepted bundle chain head.');
  } else if (history.sequence !== 0) {
    throw new Error('VX_GOVERNANCE_HISTORY_ORPHANED: History exists without governance state.');
  }

  const acceptedAfter = currentState?.policyEpoch ?? 0;
  const newBundles = verifiedRemote.distribution.bundles.filter((bundle) => bundle.policyEpoch > acceptedAfter);
  let previousHash = history.head;
  const now = options.now ?? new Date();
  const newRecords: OrganizationGovernanceHistoryRecord[] = [];
  for (const bundle of newBundles) {
    const record = createOrganizationGovernanceHistoryRecord({
      sequence: history.sequence + newRecords.length + 1,
      recordedAt: now.toISOString(),
      event: 'bundle-accepted',
      organization: bundle.organization,
      policyEpoch: bundle.policyEpoch,
      trustEpoch: bundle.trustEpoch,
      bundleHash: organizationPolicyBundleHash(bundle),
      policyFingerprint: organizationPolicyFingerprint(bundle.policy),
      trustStoreFingerprint: organizationTrustStoreFingerprint(bundle.trustStore),
      previousHash
    });
    newRecords.push(record);
    previousHash = record.hash;
  }
  const historySequence = history.sequence + newRecords.length;
  const historyHead = previousHash;
  const state: OrganizationGovernanceState = Object.freeze({
    schema: ORGANIZATION_GOVERNANCE_STATE_SCHEMA,
    stateVersion: 1,
    organization: verifiedRemote.latest.organization,
    policyEpoch: verifiedRemote.latest.policyEpoch,
    trustEpoch: verifiedRemote.latest.trustEpoch,
    bundleHash: verifiedRemote.bundleHash,
    policyFingerprint: verifiedRemote.policyFingerprint,
    trustStoreFingerprint: verifiedRemote.trustStoreFingerprint,
    historySequence,
    historyHead,
    updatedAt: now.toISOString()
  });

  // State is the commit marker and is written last. Partial updates therefore fail closed on next load.
  atomicWriteJson(distributionFile, verifiedRemote.distribution, 0o600);
  if (newRecords.length > 0 || !existsSync(historyFile)) {
    const allRecords = [...history.records, ...newRecords];
    atomicWriteText(historyFile, allRecords.length ? `${allRecords.map((record) => JSON.stringify(record)).join('\n')}\n` : '', 0o600);
  }
  atomicWriteJson(stateFile, state, 0o600);

  return Object.freeze({
    organization: state.organization,
    policyEpoch: state.policyEpoch,
    trustEpoch: state.trustEpoch,
    bundleHash: state.bundleHash,
    acceptedBundles: newBundles.length,
    state
  });
}

export function mergeOrganizationPolicyDistributions(currentInput: unknown, incomingInput: unknown): OrganizationPolicyDistribution {
  const current = validateOrganizationPolicyDistribution(currentInput);
  const incoming = validateOrganizationPolicyDistribution(incomingInput);
  if (current.organization !== incoming.organization) throw new Error('VX_GOVERNANCE_DISTRIBUTION_ORGANIZATION_MISMATCH: Cannot merge distributions for different organizations.');
  const byEpoch = new Map<number, (typeof current.bundles)[number]>();
  for (const bundle of [...current.bundles, ...incoming.bundles]) {
    const previous = byEpoch.get(bundle.policyEpoch);
    if (previous && organizationPolicyBundleHash(previous) !== organizationPolicyBundleHash(bundle)) throw new Error(`VX_GOVERNANCE_EPOCH_EQUIVOCATION: Conflicting bundle at policy epoch ${bundle.policyEpoch}.`);
    byEpoch.set(bundle.policyEpoch, bundle);
  }
  const bundles = [...byEpoch.values()].sort((a, b) => a.policyEpoch - b.policyEpoch);
  return Object.freeze({ schema: ORGANIZATION_POLICY_DISTRIBUTION_SCHEMA, distributionVersion: 1, organization: current.organization, bundles: Object.freeze(bundles) });
}

async function requestHttps(input: { url: URL; timeoutMs: number; maxBytes: number; allowPrivateNetwork: boolean; headers: Readonly<Record<string, string>> }): Promise<{ status: number; body: string }> {
  const addresses = await lookup(input.url.hostname, { all: true, verbatim: true });
  if (addresses.length === 0) throw new Error('VX_GOVERNANCE_DISTRIBUTION_DNS_EMPTY: Central policy host did not resolve.');
  const allowed = addresses.filter((entry) => input.allowPrivateNetwork || !isPrivateAddress(entry.address));
  if (allowed.length !== addresses.length && !input.allowPrivateNetwork) throw new Error('VX_GOVERNANCE_DISTRIBUTION_PRIVATE_NETWORK_DENIED: Central policy hostname resolves to a private, loopback, link-local, or non-public address.');
  const selected = allowed[0]; if (!selected) throw new Error('VX_GOVERNANCE_DISTRIBUTION_DNS_DENIED: No permitted remote address remains.');
  return new Promise((resolvePromise, rejectPromise) => {
    let settled = false;
    const fail = (error: Error): void => { if (settled) return; settled = true; rejectPromise(error); };
    const req = httpsRequest(input.url, {
      method: 'GET', headers: input.headers, minVersion: 'TLSv1.2', rejectUnauthorized: true, servername: input.url.hostname,
      lookup(_hostname, _options, callback) { callback(null, selected.address, selected.family); }
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) { res.resume(); clearTimeout(timer); fail(new Error(`VX_GOVERNANCE_DISTRIBUTION_REDIRECT_DENIED: Central policy endpoint returned redirect status ${status}.`)); return; }
      const length = parseContentLength(res.headers['content-length']);
      if (length !== undefined && length > input.maxBytes) { res.resume(); clearTimeout(timer); fail(new Error(`VX_GOVERNANCE_DISTRIBUTION_RESPONSE_TOO_LARGE: Response exceeds ${input.maxBytes} bytes.`)); return; }
      const chunks: Buffer[] = []; let size = 0;
      res.on('data', (chunk: Buffer) => { size += chunk.length; if (size > input.maxBytes) { req.destroy(new Error(`VX_GOVERNANCE_DISTRIBUTION_RESPONSE_TOO_LARGE: Response exceeds ${input.maxBytes} bytes.`)); return; } chunks.push(Buffer.from(chunk)); });
      res.on('end', () => { clearTimeout(timer); if (settled) return; settled = true; resolvePromise({ status, body: Buffer.concat(chunks).toString('utf8') }); });
      res.on('error', (error) => { clearTimeout(timer); fail(error); });
    });
    const timer = setTimeout(() => req.destroy(new Error('VX_GOVERNANCE_DISTRIBUTION_TIMEOUT: Central policy request exceeded its deadline.')), input.timeoutMs);
    req.setNoDelay(true); req.on('error', (error) => { clearTimeout(timer); fail(error); }); req.end();
  });
}

function authorizationHeader(name: string): Readonly<Record<string, string>> {
  if (!ENV_NAME.test(name)) throw new TypeError('VX governance distribution tokenEnv must be an uppercase environment variable name.');
  const token = process.env[name];
  if (!token || token.length > 8192 || /[\0\r\n]/u.test(token)) throw new Error(`VX_GOVERNANCE_DISTRIBUTION_CREDENTIAL_MISSING: Environment credential '${name}' is missing or invalid.`);
  return Object.freeze({ authorization: `Bearer ${token}` });
}
function validateDistributionUrl(value: string): URL {
  if (typeof value !== 'string' || !value || value.length > 4096 || /[\0\r\n]/u.test(value)) throw new TypeError('VX governance distribution URL is invalid.');
  let url: URL; try { url = new URL(value); } catch { throw new TypeError('VX governance distribution URL is invalid.'); }
  if (url.protocol !== 'https:') throw new TypeError('VX governance distribution URL must use HTTPS.');
  if (url.username || url.password || url.hash || url.search) throw new TypeError('VX governance distribution URL cannot contain credentials, fragments, or query parameters.');
  if (url.port && url.port !== '443') throw new TypeError('VX governance distribution URL must use default HTTPS port 443.');
  if (!url.hostname || url.hostname.length > 253 || url.hostname.endsWith('.') || url.hostname.includes('*')) throw new TypeError('VX governance distribution hostname is invalid.');
  return url;
}
function secureExistingFile(input: string, max: number, label: string): string { if (!isAbsolute(input)) throw new Error(`VX_GOVERNANCE_EXTERNAL_PATH_ABSOLUTE_REQUIRED: ${label} path must be absolute.`); const path = resolve(input); if (!existsSync(path)) throw new Error(`VX_GOVERNANCE_FILE_MISSING: ${label} file is missing.`); const stat = lstatSync(path); if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`VX_GOVERNANCE_FILE_UNSAFE: ${label} must be a regular non-symlink file.`); if (stat.size > max) throw new Error(`VX_GOVERNANCE_FILE_TOO_LARGE: ${label} exceeds ${max} bytes.`); return realpathSync(path); }
function safeAbsoluteOutput(input: string, label: string): string { if (!isAbsolute(input) || input.length > 4096 || /[\0\r\n]/u.test(input)) throw new Error(`VX_GOVERNANCE_EXTERNAL_PATH_ABSOLUTE_REQUIRED: ${label} output path must be a safe absolute path.`); const path = resolve(input); if (existsSync(path)) { const stat = lstatSync(path); if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`VX_GOVERNANCE_FILE_UNSAFE: Existing ${label} output must be a regular non-symlink file.`); } const parent = realpathSync(dirname(path)); return resolve(parent, path.slice(dirname(path).length + 1)); }
function atomicWriteJson(path: string, value: unknown, mode: number): void { atomicWriteText(path, `${JSON.stringify(value, null, 2)}\n`, mode); }
function atomicWriteText(path: string, value: string, mode: number): void { const tmp = `${path}.tmp-${process.pid}-${randomBytes(8).toString('hex')}`; try { writeFileSync(tmp, value, { encoding: 'utf8', mode, flag: 'wx' }); renameSync(tmp, path); } finally { if (existsSync(tmp)) unlinkSync(tmp); } }
function bounded(value: number, min: number, max: number, label: string): number { if (!Number.isSafeInteger(value) || value < min || value > max) throw new TypeError(`VX governance ${label} must be between ${min} and ${max}.`); return value; }
function parseContentLength(value: string | undefined): number | undefined { if (value === undefined) return undefined; if (!/^\d+$/u.test(value)) throw new Error('VX_GOVERNANCE_DISTRIBUTION_CONTENT_LENGTH_INVALID: Content-Length is invalid.'); const number = Number(value); if (!Number.isSafeInteger(number)) throw new Error('VX_GOVERNANCE_DISTRIBUTION_CONTENT_LENGTH_INVALID: Content-Length is invalid.'); return number; }
function assertOutsideProject(root: string, file: string, label: string): void { const canonical = realpathSync(resolve(root)); const real = existsSync(file) ? realpathSync(file) : realpathSync(dirname(file)); if (real === canonical || real.startsWith(`${canonical}${sep}`)) throw new Error(`VX_GOVERNANCE_EXTERNAL_AUTHORITY_INSIDE_PROJECT: External organization ${label} must reside outside the project root.`); }

const privateNetworks = new BlockList();
privateNetworks.addSubnet('0.0.0.0', 8, 'ipv4'); privateNetworks.addSubnet('10.0.0.0', 8, 'ipv4'); privateNetworks.addSubnet('100.64.0.0', 10, 'ipv4'); privateNetworks.addSubnet('127.0.0.0', 8, 'ipv4'); privateNetworks.addSubnet('169.254.0.0', 16, 'ipv4'); privateNetworks.addSubnet('172.16.0.0', 12, 'ipv4'); privateNetworks.addSubnet('192.0.0.0', 24, 'ipv4'); privateNetworks.addSubnet('192.0.2.0', 24, 'ipv4'); privateNetworks.addSubnet('192.168.0.0', 16, 'ipv4'); privateNetworks.addSubnet('198.18.0.0', 15, 'ipv4'); privateNetworks.addSubnet('198.51.100.0', 24, 'ipv4'); privateNetworks.addSubnet('203.0.113.0', 24, 'ipv4'); privateNetworks.addSubnet('224.0.0.0', 4, 'ipv4'); privateNetworks.addSubnet('240.0.0.0', 4, 'ipv4'); privateNetworks.addSubnet('::', 128, 'ipv6'); privateNetworks.addSubnet('::1', 128, 'ipv6'); privateNetworks.addSubnet('fc00::', 7, 'ipv6'); privateNetworks.addSubnet('fe80::', 10, 'ipv6'); privateNetworks.addSubnet('ff00::', 8, 'ipv6'); privateNetworks.addSubnet('2001:db8::', 32, 'ipv6'); privateNetworks.addSubnet('64:ff9b::', 96, 'ipv6'); privateNetworks.addSubnet('64:ff9b:1::', 48, 'ipv6');
function isPrivateAddress(address: string): boolean { const version = isIP(address); if (version === 4) return privateNetworks.check(address, 'ipv4'); if (version === 6) return privateNetworks.check(address, 'ipv6'); return true; }
