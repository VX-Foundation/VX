import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import {
  type OrganizationTransparencyArtifactKind,
  type OrganizationTransparencyLogEntry,
  type OrganizationTrustStore
} from './types.js';
import {
  createOrganizationTransparencyConsistencyProof,
  createOrganizationTransparencyInclusionProof,
  createOrganizationTransparencyLogCheckpointDraftFromEntries,
  createOrganizationTransparencyLogEntry,
  signOrganizationTransparencyLogCheckpointDraftWithProvider,
  validateOrganizationTransparencyLog
} from './transparency-log.js';
import type { GovernanceSigningProvider } from './signing-provider.js';
import { canonicalizeGovernanceValue, verifyDetachedEd25519 } from './signing.js';
import { validateOrganizationTrustStore } from './validate.js';
import { parseStrictGovernanceJson } from './json.js';

export interface OrganizationTransparencyHttpStore {
  readEntries(): Promise<readonly OrganizationTransparencyLogEntry[]>;
  /** Must atomically reject any append whose index is not the current log length. */
  appendIfNext(entry: OrganizationTransparencyLogEntry): Promise<void>;
}

export interface OrganizationTransparencyHttpAuthorizationContext {
  method: 'POST';
  path: '/v1/entries';
  authorization: string | undefined;
  remoteAddress: string | undefined;
}

export interface OrganizationTransparencyHttpServiceOptions {
  organization: string;
  store: OrganizationTransparencyHttpStore;
  checkpointSigner: GovernanceSigningProvider;
  trustStore: OrganizationTrustStore;
  authorizeWrite: (context: OrganizationTransparencyHttpAuthorizationContext) => boolean | Promise<boolean>;
  maxBodyBytes?: number;
  maxEntriesPerRead?: number;
  now?: () => Date;
}

export class InMemoryOrganizationTransparencyStore implements OrganizationTransparencyHttpStore {
  readonly #entries: OrganizationTransparencyLogEntry[] = [];
  async readEntries(): Promise<readonly OrganizationTransparencyLogEntry[]> { return Object.freeze([...this.#entries]); }
  async appendIfNext(entry: OrganizationTransparencyLogEntry): Promise<void> {
    if (entry.index !== this.#entries.length) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_HTTP_APPEND_RACE: Expected index ${this.#entries.length}, received ${entry.index}.`);
    if (this.#entries.length > 0 && Date.parse(entry.recordedAt) < Date.parse(this.#entries[this.#entries.length - 1]!.recordedAt)) throw new Error('VX_GOVERNANCE_TRANSPARENCY_HTTP_TIME_ROLLBACK: Entry timestamp predates the current log head.');
    this.#entries.push(entry);
  }
}

export function createOrganizationTransparencyHttpHandler(options: OrganizationTransparencyHttpServiceOptions): (request: IncomingMessage, response: ServerResponse) => void {
  const organization = safeText(options.organization, 'transparencyHttp.organization', 256);
  const maxBodyBytes = bounded(options.maxBodyBytes ?? 64 * 1024, 'transparencyHttp.maxBodyBytes', 1024, 1024 * 1024);
  const maxEntriesPerRead = bounded(options.maxEntriesPerRead ?? 1000, 'transparencyHttp.maxEntriesPerRead', 1, 10_000);
  const trustStore = validateOrganizationTrustStore(options.trustStore);
  const witnessKey = trustStore.transparency ? ownString(trustStore.transparency.publicKeys, options.checkpointSigner.signer) : undefined;
  if (!witnessKey) throw new Error(`VX_GOVERNANCE_TRANSPARENCY_HTTP_SIGNER_DENIED: Checkpoint signer '${options.checkpointSigner.signer}' is not a trusted transparency witness.`);
  const trustedWitnessKey = witnessKey;
  return (request, response) => { void handle(request, response).catch((error: unknown) => {
    const status = error instanceof HttpError ? error.status : 500;
    sendJson(response, status, { error: status === 500 ? 'internal_error' : errorCode(error), message: status === 500 ? 'VX transparency service request failed.' : errorMessage(error) });
  }); };

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    setSecurityHeaders(response);
    const method = request.method ?? '';
    const url = parseRequestUrl(request);
    if (method === 'GET' && url.pathname === '/healthz') return sendJson(response, 200, { status: 'ok', service: 'vx-governance-transparency', organization });
    if (method === 'GET' && url.pathname === '/v1/entries') {
      const from = integerQuery(url, 'from', 0);
      const limit = Math.min(integerQuery(url, 'limit', maxEntriesPerRead), maxEntriesPerRead);
      const entries = validateOrganizationTransparencyLog(await options.store.readEntries());
      if (from > entries.length) throw new HttpError(416, 'VX_GOVERNANCE_TRANSPARENCY_HTTP_RANGE_INVALID: from exceeds tree size.');
      return sendJson(response, 200, { organization, treeSize: entries.length, entries: entries.slice(from, from + limit) });
    }
    if (method === 'GET' && url.pathname === '/v1/checkpoint') {
      const entries = validateOrganizationTransparencyLog(await options.store.readEntries());
      if (entries.length === 0) throw new HttpError(404, 'VX_GOVERNANCE_TRANSPARENCY_HTTP_EMPTY: Cannot checkpoint an empty log.');
      assertOrganization(entries, organization);
      const issuedAt = (options.now?.() ?? new Date()).toISOString();
      const draft = createOrganizationTransparencyLogCheckpointDraftFromEntries(entries, issuedAt);
      const checkpoint = await signOrganizationTransparencyLogCheckpointDraftWithProvider(draft, options.checkpointSigner);
      const ownSignature = checkpoint.signatures.find((entry) => entry.signer === options.checkpointSigner.signer);
      if (!ownSignature || !verifyDetachedEd25519(canonicalizeGovernanceValue(draft), ownSignature.signature, trustedWitnessKey)) throw new Error('VX_GOVERNANCE_TRANSPARENCY_HTTP_SIGNER_INVALID: Checkpoint provider returned an invalid witness signature.');
      return sendJson(response, 200, checkpoint);
    }
    if (method === 'GET' && url.pathname === '/v1/proofs/inclusion') {
      const entries = validateOrganizationTransparencyLog(await options.store.readEntries());
      assertOrganization(entries, organization);
      const index = integerQuery(url, 'index');
      const treeSize = integerQuery(url, 'treeSize', entries.length);
      return sendJson(response, 200, createOrganizationTransparencyInclusionProof(entries, index, treeSize));
    }
    if (method === 'GET' && url.pathname === '/v1/proofs/consistency') {
      const entries = validateOrganizationTransparencyLog(await options.store.readEntries());
      assertOrganization(entries, organization);
      const firstSize = integerQuery(url, 'firstSize');
      const secondSize = integerQuery(url, 'secondSize', entries.length);
      return sendJson(response, 200, createOrganizationTransparencyConsistencyProof(entries, firstSize, secondSize));
    }
    if (method === 'POST' && url.pathname === '/v1/entries') {
      const allowed = await options.authorizeWrite({ method: 'POST', path: '/v1/entries', authorization: header(request, 'authorization'), remoteAddress: socketAddress(request.socket) });
      if (!allowed) throw new HttpError(403, 'VX_GOVERNANCE_TRANSPARENCY_HTTP_WRITE_DENIED: Append authorization failed.');
      requireJson(request);
      const body = record(await readJsonBody(request, maxBodyBytes), 'transparency HTTP append');
      exact(body, new Set(['artifactKind','artifactDigest','recordedAt']), 'transparency HTTP append');
      const entries = validateOrganizationTransparencyLog(await options.store.readEntries());
      assertOrganization(entries, organization);
      const recordedAt = body['recordedAt'] === undefined ? (options.now?.() ?? new Date()).toISOString() : canonicalTime(body['recordedAt'], 'transparencyHttp.recordedAt');
      const entry = createOrganizationTransparencyLogEntry({ index: entries.length, recordedAt, organization, artifactKind: artifactKind(body['artifactKind']), artifactDigest: integrity(body['artifactDigest'], 'transparencyHttp.artifactDigest') });
      await options.store.appendIfNext(entry);
      return sendJson(response, 201, entry);
    }
    response.setHeader('allow', 'GET, POST');
    throw new HttpError(404, 'VX_GOVERNANCE_TRANSPARENCY_HTTP_ROUTE_NOT_FOUND: Unknown endpoint.');
  }
}

export function createOrganizationTransparencyHttpServer(options: OrganizationTransparencyHttpServiceOptions): Server {
  const server = createServer(createOrganizationTransparencyHttpHandler(options));
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 1000;
  return server;
}

class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }
function setSecurityHeaders(response: ServerResponse): void { response.setHeader('content-type','application/json; charset=utf-8');response.setHeader('cache-control','no-store');response.setHeader('x-content-type-options','nosniff');response.setHeader('referrer-policy','no-referrer');response.setHeader('content-security-policy',"default-src 'none'; frame-ancestors 'none'"); }
function sendJson(response: ServerResponse, status: number, body: unknown): void { if (response.writableEnded) return; const bytes=Buffer.from(`${JSON.stringify(body)}\n`,'utf8');response.statusCode=status;response.setHeader('content-length',String(bytes.length));response.end(bytes); }
function parseRequestUrl(request: IncomingMessage): URL { const raw=request.url??'/';if(raw.length>2048)throw new HttpError(414,'VX_GOVERNANCE_TRANSPARENCY_HTTP_URL_TOO_LONG: Request URL exceeds 2048 bytes.');return new URL(raw,'http://127.0.0.1'); }
function integerQuery(url: URL, name: string, fallback?: number): number { const raw=url.searchParams.get(name);if(raw===null){if(fallback!==undefined)return fallback;throw new HttpError(400,`VX_GOVERNANCE_TRANSPARENCY_HTTP_QUERY_REQUIRED: '${name}' is required.`);}if(!/^(?:0|[1-9][0-9]{0,15})$/u.test(raw))throw new HttpError(400,`VX_GOVERNANCE_TRANSPARENCY_HTTP_QUERY_INVALID: '${name}' must be a non-negative integer.`);const n=Number(raw);if(!Number.isSafeInteger(n))throw new HttpError(400,`VX_GOVERNANCE_TRANSPARENCY_HTTP_QUERY_INVALID: '${name}' is too large.`);return n; }
async function readJsonBody(request: IncomingMessage, max: number): Promise<unknown> { const chunks:Buffer[]=[];let total=0;for await(const chunk of request){const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);total+=bytes.length;if(total>max)throw new HttpError(413,'VX_GOVERNANCE_TRANSPARENCY_HTTP_BODY_TOO_LARGE: Request body exceeds configured limit.');chunks.push(bytes);}try{return parseStrictGovernanceJson(Buffer.concat(chunks).toString('utf8'));}catch{throw new HttpError(400,'VX_GOVERNANCE_TRANSPARENCY_HTTP_JSON_INVALID: Request body is not strict governance JSON.');} }
function requireJson(request: IncomingMessage): void { const value=header(request,'content-type')?.split(';',1)[0]?.trim().toLowerCase();if(value!=='application/json')throw new HttpError(415,'VX_GOVERNANCE_TRANSPARENCY_HTTP_MEDIA_TYPE_INVALID: application/json is required.'); }
function header(request: IncomingMessage, name: string): string|undefined { const value=request.headers[name];return typeof value==='string'?value:Array.isArray(value)?value[0]:undefined; }
function socketAddress(socket: Socket): string|undefined { return socket.remoteAddress; }
function assertOrganization(entries: readonly OrganizationTransparencyLogEntry[], organization:string):void{if(entries.length>0&&entries[0]!.organization!==organization)throw new Error('VX_GOVERNANCE_TRANSPARENCY_HTTP_STORE_ORGANIZATION_MISMATCH: Store belongs to another organization.');}
function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new HttpError(400,`VX ${label} must be an object.`);return value as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const key of Object.keys(raw))if(!allowed.has(key))throw new HttpError(400,`Unknown VX ${label} field '${key}'.`);}
function safeText(value:unknown,label:string,max:number):string{if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value))throw new TypeError(`VX ${label} is invalid.`);return value;}
function canonicalTime(value:unknown,label:string):string{const v=safeText(value,label,64);const t=Date.parse(v);if(!Number.isFinite(t)||new Date(t).toISOString()!==v)throw new HttpError(400,`VX ${label} must be canonical ISO-8601 UTC time.`);return v;}
function integrity(value:unknown,label:string):string{const v=safeText(value,label,128);if(!/^sha256-[A-Za-z0-9+/]{43}=$/u.test(v))throw new HttpError(400,`VX ${label} must be sha256 integrity.`);return v;}
function artifactKind(value:unknown):OrganizationTransparencyArtifactKind{if(value!=='policy-bundle'&&value!=='governance-evidence'&&value!=='release-attestation'&&value!=='root-ceremony'&&value!=='recovery-ceremony'&&value!=='break-glass')throw new HttpError(400,'VX transparencyHttp.artifactKind is invalid.');return value;}
function bounded(value:number,label:string,min:number,max:number):number{if(!Number.isSafeInteger(value)||value<min||value>max)throw new TypeError(`VX ${label} must be between ${min} and ${max}.`);return value;}
function errorCode(error: unknown): string { const message=errorMessage(error);const match=/^(VX_[A-Z0-9_]+)/u.exec(message);return match?.[1]??'bad_request'; }
function errorMessage(error: unknown): string { return error instanceof Error?error.message:'VX transparency service request failed.'; }

function ownString(map:Readonly<Record<string,string>>,key:string):string|undefined{if(!Object.prototype.hasOwnProperty.call(map,key))return undefined;const d=Object.getOwnPropertyDescriptor(map,key);return d&&!d.get&&!d.set&&typeof d.value==='string'?d.value:undefined;}
