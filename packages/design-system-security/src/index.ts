export { DESIGN_SYSTEM_ATTESTATION_SCHEMA, DESIGN_SYSTEM_LOCK_SCHEMA } from './types.js';
export type { DesignSystemAttestation, DesignSystemAttestationPayload, DesignSystemLockEntry, DesignSystemLockfile, DesignSystemSupplyChainInput, DesignSystemSupplyChainVerification, SignedDesignSystemAttestation } from './types.js';
export { designSystemSourceIntegrity, isSha512Integrity } from './integrity.js';
export { canonicalizeDesignSystemAttestation } from './canonical.js';
export { createDesignSystemAttestation, signDesignSystemAttestation, signDesignSystemAttestationWithProvider, verifyDesignSystemAttestation } from './attestation.js';
export { DEFAULT_DESIGN_SYSTEM_LOCKFILE, createDesignSystemLockfile, parseDesignSystemLockfile, readDesignSystemLockfile, writeDesignSystemLockfile } from './lockfile.js';
export { preflightDesignSystemSupplyChain, validateDesignSystemSecurityConfig, verifyDesignSystemLockCandidate, verifyDesignSystemSupplyChain } from './policy.js';
export { MAX_DESIGN_SYSTEM_SOURCE_BYTES, readDesignSystemSource } from './source.js';
export { createDesignSystemImportCacheKey, readDesignSystemImportCache, writeDesignSystemImportCache } from './cache.js';
export type { DesignSystemImportCacheInput } from './cache.js';
export { createDesignSystemSecurityAudit } from './audit.js';
export type { DesignSystemSecurityAudit } from './audit.js';

export { assertDesignSystemSigningMode } from './signing-policy.js';
export type { DesignSystemSigningMode } from './signing-policy.js';

export { MAX_DESIGN_SYSTEM_ASSET_BYTES, verifyDesignSystemAssets } from './assets.js';
export type { VerifiedDesignSystemAsset, VerifyDesignSystemAssetsInput } from './assets.js';
