import {
  ORGANIZATION_BREAK_GLASS_SCHEMA,
  type OrganizationAuthoritySignature,
  type OrganizationBreakGlassAuthorization,
  type OrganizationBreakGlassScope,
  type OrganizationTrustStore
} from './types.js';
import { canonicalizeGovernanceValue, sha256Integrity, signDetachedEd25519, verifyDetachedEd25519 } from './signing.js';
import { validateOrganizationTrustStore } from './validate.js';
import { assertOrganizationRegionalQuorum } from './federation.js';
import { signDetachedEd25519WithProvider, type GovernanceSigningProvider } from './signing-provider.js';

const IDENT = /^(?:@[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*|[A-Za-z0-9][A-Za-z0-9._/-]{0,255})$/u;
const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/u;
const AUTH_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/u;
const SCOPES = new Set<OrganizationBreakGlassScope>(['policy-distribution','transparency','release']);

export interface OrganizationBreakGlassAuthorizationDraft {
  schema: typeof ORGANIZATION_BREAK_GLASS_SCHEMA;
  authorizationVersion: 1;
  authorizationId: string;
  issuedAt: string;
  expiresAt: string;
  organization: string;
  policyEpoch: number;
  trustEpoch: number;
  scopes: readonly OrganizationBreakGlassScope[];
  ticket: string;
  reason: string;
}

export function createOrganizationBreakGlassAuthorizationDraft(input: Omit<OrganizationBreakGlassAuthorizationDraft,'schema'|'authorizationVersion'>): OrganizationBreakGlassAuthorizationDraft {
  return normalizeDraft({schema:ORGANIZATION_BREAK_GLASS_SCHEMA,authorizationVersion:1,...input});
}

export function signOrganizationBreakGlassAuthorizationDraft(value: unknown, signer: string, privateKey: string): OrganizationBreakGlassAuthorization {
  const draft=normalizeDraft(value); return finalize(draft,[signFor(draft,signer,privateKey)]);
}
export async function signOrganizationBreakGlassAuthorizationDraftWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationBreakGlassAuthorization> {
  const draft=normalizeDraft(value); const signature=await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft),provider); return finalize(draft,[signature]);
}
export function authorizeOrganizationBreakGlassAuthorization(value: unknown, signer:string, privateKey:string): OrganizationBreakGlassAuthorization {
  const authorization=validateOrganizationBreakGlassAuthorization(value); const identity=safeIdentity(signer,'breakGlass.signer'); if(authorization.signatures.some((entry)=>entry.signer===identity))throw new Error(`VX_GOVERNANCE_BREAK_GLASS_SIGNATURE_DUPLICATE: Authorization already has a signature from '${identity}'.`); const draft=authorizationDraft(authorization); return finalize(draft,[...authorization.signatures,signFor(draft,identity,privateKey)]);
}
export async function authorizeOrganizationBreakGlassAuthorizationWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationBreakGlassAuthorization> {
  const authorization=validateOrganizationBreakGlassAuthorization(value); const identity=safeIdentity(provider.signer,'breakGlass.signer'); if(authorization.signatures.some((entry)=>entry.signer===identity))throw new Error(`VX_GOVERNANCE_BREAK_GLASS_SIGNATURE_DUPLICATE: Authorization already has a signature from '${identity}'.`); const draft=authorizationDraft(authorization); const signature=await signDetachedEd25519WithProvider(canonicalizeGovernanceValue(draft),provider); return finalize(draft,[...authorization.signatures,signature]);
}

export function validateOrganizationBreakGlassAuthorization(value:unknown):OrganizationBreakGlassAuthorization{
  const raw=record(value,'break-glass authorization'); exact(raw,new Set(['schema','authorizationVersion','authorizationId','issuedAt','expiresAt','organization','policyEpoch','trustEpoch','scopes','ticket','reason','signatures','digestAlgorithm','digest']),'break-glass authorization');
  const draft=normalizeDraft({schema:raw['schema'],authorizationVersion:raw['authorizationVersion'],authorizationId:raw['authorizationId'],issuedAt:raw['issuedAt'],expiresAt:raw['expiresAt'],organization:raw['organization'],policyEpoch:raw['policyEpoch'],trustEpoch:raw['trustEpoch'],scopes:raw['scopes'],ticket:raw['ticket'],reason:raw['reason']});
  if(raw['digestAlgorithm']!=='sha256')throw new TypeError('VX break-glass digestAlgorithm must be sha256.'); const signatures=signaturesArray(raw['signatures']); const digest=integrity(raw['digest'],'breakGlass.digest'); if(digest!==authorizationDigest(draft,signatures))throw new Error('VX_GOVERNANCE_BREAK_GLASS_TAMPERED: Break-glass digest is invalid.'); return Object.freeze({...draft,signatures,digestAlgorithm:'sha256',digest});
}

export function verifyOrganizationBreakGlassAuthorization(value:unknown,options:{trustStore:OrganizationTrustStore;now?:Date;requiredScope?:OrganizationBreakGlassScope;expected?:Partial<Pick<OrganizationBreakGlassAuthorization,'organization'|'policyEpoch'|'trustEpoch'>>}):OrganizationBreakGlassAuthorization{
  const authorization=validateOrganizationBreakGlassAuthorization(value); const trustStore=validateOrganizationTrustStore(options.trustStore); const emergency=trustStore.breakGlass; if(!emergency)throw new Error('VX_GOVERNANCE_BREAK_GLASS_TRUST_REQUIRED: Trust store does not define break-glass authority.');
  const issued=Date.parse(authorization.issuedAt),expires=Date.parse(authorization.expiresAt); if(expires-issued>emergency.maxTtlSeconds*1000)throw new Error(`VX_GOVERNANCE_BREAK_GLASS_TTL_EXCEEDED: Authorization lifetime exceeds ${emergency.maxTtlSeconds} seconds.`); const now=(options.now??new Date()).getTime(); if(now<issued)throw new Error('VX_GOVERNANCE_BREAK_GLASS_NOT_YET_VALID: Authorization issuedAt is in the future.'); if(now>=expires)throw new Error(`VX_GOVERNANCE_BREAK_GLASS_EXPIRED: Authorization expired at ${authorization.expiresAt}.`);
  if(options.requiredScope&&!authorization.scopes.includes(options.requiredScope))throw new Error(`VX_GOVERNANCE_BREAK_GLASS_SCOPE_DENIED: Authorization does not grant '${options.requiredScope}'.`);
  if(options.expected){for(const key of ['organization','policyEpoch','trustEpoch'] as const)if(options.expected[key]!==undefined&&authorization[key]!==options.expected[key])throw new Error(`VX_GOVERNANCE_BREAK_GLASS_STATE_MISMATCH: Authorization ${key} does not match active governance state.`);}
  const payload=canonicalizeGovernanceValue(authorizationDraft(authorization)); const valid:string[]=[]; for(const signature of authorization.signatures){const key=ownString(emergency.publicKeys,signature.signer);if(!key)throw new Error(`VX_GOVERNANCE_BREAK_GLASS_SIGNER_DENIED: Emergency signer '${signature.signer}' is not trusted.`);if(!verifyDetachedEd25519(payload,signature.signature,key))throw new Error(`VX_GOVERNANCE_BREAK_GLASS_SIGNATURE_INVALID: Emergency signature from '${signature.signer}' is invalid.`);valid.push(signature.signer);} if(valid.length<emergency.threshold)throw new Error(`VX_GOVERNANCE_BREAK_GLASS_QUORUM_NOT_MET: Authorization has ${valid.length} valid signatures; ${emergency.threshold} required.`); assertOrganizationRegionalQuorum(valid,emergency.federation,'VX_GOVERNANCE_BREAK_GLASS_FEDERATION_NOT_MET','Break-glass authorization'); return authorization;
}

function finalize(draft:OrganizationBreakGlassAuthorizationDraft,signatures:readonly OrganizationAuthoritySignature[]):OrganizationBreakGlassAuthorization{const normalized=Object.freeze([...signatures].sort((a,b)=>a.signer.localeCompare(b.signer)));return validateOrganizationBreakGlassAuthorization({...draft,signatures:normalized,digestAlgorithm:'sha256',digest:authorizationDigest(draft,normalized)});}
function authorizationDigest(draft:OrganizationBreakGlassAuthorizationDraft,signatures:readonly OrganizationAuthoritySignature[]):string{return sha256Integrity(canonicalizeGovernanceValue({...draft,signatures,digestAlgorithm:'sha256'}));}
function signFor(draft:OrganizationBreakGlassAuthorizationDraft,signer:string,privateKey:string):OrganizationAuthoritySignature{const identity=safeIdentity(signer,'breakGlass.signer');return Object.freeze({signer:identity,signatureAlgorithm:'ed25519',signature:signDetachedEd25519(canonicalizeGovernanceValue(draft),privateKey)});}
function authorizationDraft(value:OrganizationBreakGlassAuthorization):OrganizationBreakGlassAuthorizationDraft{const{signatures:_s,digestAlgorithm:_a,digest:_d,...draft}=value;return draft;}
function normalizeDraft(value:unknown):OrganizationBreakGlassAuthorizationDraft{const raw=record(value,'break-glass authorization draft');exact(raw,new Set(['schema','authorizationVersion','authorizationId','issuedAt','expiresAt','organization','policyEpoch','trustEpoch','scopes','ticket','reason']),'break-glass authorization draft');if(raw['schema']!==ORGANIZATION_BREAK_GLASS_SCHEMA||raw['authorizationVersion']!==1)throw new TypeError('VX break-glass schema/version is unsupported.');const authorizationId=safeText(raw['authorizationId'],'breakGlass.authorizationId',128);if(!AUTH_ID.test(authorizationId))throw new TypeError('VX break-glass authorizationId is invalid.');const issuedAt=canonicalTime(raw['issuedAt'],'breakGlass.issuedAt'),expiresAt=canonicalTime(raw['expiresAt'],'breakGlass.expiresAt');if(Date.parse(expiresAt)<=Date.parse(issuedAt))throw new Error('VX_GOVERNANCE_BREAK_GLASS_EXPIRY_INVALID: expiresAt must be after issuedAt.');if(!Array.isArray(raw['scopes'])||raw['scopes'].length===0||raw['scopes'].length>SCOPES.size)throw new TypeError('VX break-glass scopes must contain 1..3 entries.');const seen=new Set<OrganizationBreakGlassScope>();for(const scope of raw['scopes']){if(typeof scope!=='string'||!SCOPES.has(scope as OrganizationBreakGlassScope))throw new TypeError(`VX break-glass scope '${String(scope)}' is invalid.`);if(seen.has(scope as OrganizationBreakGlassScope))throw new Error(`VX_GOVERNANCE_BREAK_GLASS_SCOPE_DUPLICATE: Duplicate scope '${scope}'.`);seen.add(scope as OrganizationBreakGlassScope);}return Object.freeze({schema:ORGANIZATION_BREAK_GLASS_SCHEMA,authorizationVersion:1,authorizationId,issuedAt,expiresAt,organization:safeText(raw['organization'],'breakGlass.organization',256),policyEpoch:positive(raw['policyEpoch'],'breakGlass.policyEpoch'),trustEpoch:positive(raw['trustEpoch'],'breakGlass.trustEpoch'),scopes:Object.freeze([...seen].sort()),ticket:safeText(raw['ticket'],'breakGlass.ticket',256),reason:safeText(raw['reason'],'breakGlass.reason',2048)});}
function signaturesArray(value:unknown):readonly OrganizationAuthoritySignature[]{if(!Array.isArray(value)||value.length===0||value.length>64)throw new TypeError('VX break-glass signatures must contain 1..64 entries.');const seen=new Set<string>();return Object.freeze(value.map((entry,index)=>{const raw=record(entry,`breakGlass.signatures[${index}]`);exact(raw,new Set(['signer','signatureAlgorithm','signature']),`breakGlass.signatures[${index}]`);const signer=safeIdentity(raw['signer'],`breakGlass.signatures[${index}].signer`);if(seen.has(signer))throw new Error(`VX_GOVERNANCE_BREAK_GLASS_SIGNATURE_DUPLICATE: Duplicate signer '${signer}'.`);seen.add(signer);if(raw['signatureAlgorithm']!=='ed25519')throw new TypeError('VX break-glass signatureAlgorithm must be ed25519.');return Object.freeze({signer,signatureAlgorithm:'ed25519' as const,signature:signature64(raw['signature'],`breakGlass.signatures[${index}].signature`)});}));}
function record(value:unknown,label:string):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError(`VX ${label} must be an object.`);const p=Object.getPrototypeOf(value);if(p!==Object.prototype&&p!==null)throw new TypeError(`VX ${label} must use a plain object prototype.`);for(const[k,d]of Object.entries(Object.getOwnPropertyDescriptors(value)))if(d.get||d.set)throw new TypeError(`VX ${label} field '${k}' cannot be an accessor.`);return value as Record<string,unknown>;}
function exact(raw:Record<string,unknown>,allowed:ReadonlySet<string>,label:string):void{for(const key of Object.keys(raw))if(!allowed.has(key))throw new TypeError(`Unknown VX ${label} field '${key}'.`);}
function safeText(value:unknown,label:string,max:number):string{if(typeof value!=='string'||!value.trim()||value.length>max||/[\0\r\n]/u.test(value))throw new TypeError(`VX ${label} is invalid.`);return value;}
function safeIdentity(value:unknown,label:string):string{const text=safeText(value,label,256);if(!IDENT.test(text))throw new TypeError(`VX ${label} identity '${text}' is invalid.`);return text;}
function positive(value:unknown,label:string):number{if(!Number.isSafeInteger(value)||Number(value)<1)throw new TypeError(`VX ${label} must be a positive safe integer.`);return Number(value);}
function canonicalTime(value:unknown,label:string):string{const text=safeText(value,label,64);const t=Date.parse(text);if(!Number.isFinite(t)||new Date(t).toISOString()!==text)throw new TypeError(`VX ${label} must be canonical ISO-8601 UTC time.`);return text;}
function integrity(value:unknown,label:string):string{const text=safeText(value,label,128);if(!HASH.test(text))throw new TypeError(`VX ${label} must be sha256 integrity.`);return text;}
function signature64(value:unknown,label:string):string{const text=safeText(value,label,16384);if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(text)||Buffer.from(text,'base64').length!==64)throw new TypeError(`VX ${label} is invalid.`);return text;}
function ownString(map:Readonly<Record<string,string>>,key:string):string|undefined{if(!Object.prototype.hasOwnProperty.call(map,key))return undefined;const d=Object.getOwnPropertyDescriptor(map,key);return d&&!d.get&&!d.set&&typeof d.value==='string'?d.value:undefined;}
