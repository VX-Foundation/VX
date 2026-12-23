import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import type { OrganizationPolicyDocument, OrganizationPolicyBundle, OrganizationTrustStore } from './types.js';
import { validateOrganizationPolicy } from './validate.js';
import { signDetachedEd25519WithProvider, type GovernanceSigningProvider } from './signing-provider.js';

export function canonicalizeGovernanceValue(value: unknown): string {
  return JSON.stringify(sort(value));
}

export function canonicalizeOrganizationPolicy(policy: OrganizationPolicyDocument): string {
  const { signature: _signature, ...unsigned } = policy;
  return canonicalizeGovernanceValue(unsigned);
}

export function canonicalizeOrganizationPolicyBundle(bundle: OrganizationPolicyBundle): string {
  // Authority co-signatures are detached from the bundle payload so every signer
  // authorizes the exact same bytes and adding a co-signature cannot invalidate
  // signatures already collected.
  const { signature: _signature, authorizations: _authorizations, ...unsigned } = bundle;
  return canonicalizeGovernanceValue(unsigned);
}

export function signOrganizationPolicyDraft(value: unknown, signer: string, privateKey: string): OrganizationPolicyDocument {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX organization policy draft must be an object.');
  const raw=value as Record<string,unknown>;
  const candidate={...raw,signer,signatureAlgorithm:'ed25519' as const,signature:Buffer.alloc(64).toString('base64')};
  const validated=validateOrganizationPolicy(candidate);
  const signature=sign(null,Buffer.from(canonicalizeOrganizationPolicy(validated)),createPrivateKey(privateKey)).toString('base64');
  return validateOrganizationPolicy({...validated,signature});
}

export async function signOrganizationPolicyDraftWithProvider(value: unknown, provider: GovernanceSigningProvider): Promise<OrganizationPolicyDocument> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX organization policy draft must be an object.');
  const raw=value as Record<string,unknown>;
  const candidate={...raw,signer:provider.signer,signatureAlgorithm:'ed25519' as const,signature:Buffer.alloc(64).toString('base64')};
  const validated=validateOrganizationPolicy(candidate);
  const authorization=await signDetachedEd25519WithProvider(canonicalizeOrganizationPolicy(validated),provider);
  return validateOrganizationPolicy({...validated,signature:authorization.signature});
}

export function signOrganizationPolicy(policy: Omit<OrganizationPolicyDocument,'signer'|'signatureAlgorithm'|'signature'>, signer: string, privateKey: string): OrganizationPolicyDocument {
  const candidate={...policy,signer,signatureAlgorithm:'ed25519' as const,signature:Buffer.alloc(64).toString('base64')};
  const validated=validateOrganizationPolicy(candidate);
  const signature=sign(null,Buffer.from(canonicalizeOrganizationPolicy(validated)),createPrivateKey(privateKey)).toString('base64');
  return validateOrganizationPolicy({...validated,signature});
}

export function verifyOrganizationPolicySignature(policy: OrganizationPolicyDocument, publicKey: string): boolean {
  const signature=Buffer.from(policy.signature,'base64');
  if(signature.length!==64)return false;
  return verify(null,Buffer.from(canonicalizeOrganizationPolicy(policy)),createPublicKey(publicKey),signature);
}

export function verifyDetachedEd25519(payload: string, signatureBase64: string, publicKey: string): boolean {
  const signature = Buffer.from(signatureBase64, 'base64');
  if (signature.length !== 64) return false;
  try { return verify(null, Buffer.from(payload), createPublicKey(publicKey), signature); }
  catch { return false; }
}

export function signDetachedEd25519(payload: string, privateKey: string): string {
  return sign(null, Buffer.from(payload), createPrivateKey(privateKey)).toString('base64');
}

export function organizationPolicyFingerprint(policy: OrganizationPolicyDocument): string {
  return sha256Integrity(canonicalizeOrganizationPolicy(policy));
}

export function organizationTrustStoreFingerprint(trustStore: OrganizationTrustStore): string {
  return sha256Integrity(canonicalizeGovernanceValue(trustStore));
}

export function organizationPolicyBundleHash(bundle: OrganizationPolicyBundle): string {
  return sha256Integrity(canonicalizeGovernanceValue(bundle));
}

export function sha256Integrity(value: string | Buffer): string {
  return `sha256-${createHash('sha256').update(value).digest('base64')}`;
}

function sort(value:unknown):unknown{
  if(Array.isArray(value))return value.map(sort);
  if(!value||typeof value!=='object')return value;
  const r=value as Record<string,unknown>;
  return Object.fromEntries(Object.keys(r).sort().filter((k)=>r[k]!==undefined).map((k)=>[k,sort(r[k])]));
}
