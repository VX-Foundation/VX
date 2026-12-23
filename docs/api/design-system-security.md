# @vx-foundation/design-system-security

VX Design System supply-chain security: provenance attestations, Ed25519 trust roots, exact lockfiles, and policy enforcement.

Current package line: `0.3.0`.

## Public entries

- `.` -> `./dist/index.d.ts`

## Exported symbols

- `assertDesignSystemSigningMode` - function in `signing-policy.ts`
- `canonicalizeDesignSystemAttestation` - function in `canonical.ts`
- `createDesignSystemAttestation` - function in `attestation.ts`
- `createDesignSystemImportCacheKey` - function in `cache.ts`
- `createDesignSystemLockfile` - function in `lockfile.ts`
- `createDesignSystemSecurityAudit` - function in `audit.ts`
- `DEFAULT_DESIGN_SYSTEM_LOCKFILE` - const in `lockfile.ts`
- `DESIGN_SYSTEM_ATTESTATION_SCHEMA` - const in `types.ts`
- `DESIGN_SYSTEM_LOCK_SCHEMA` - const in `types.ts`
- `DesignSystemAttestation` - type in `types.ts`
- `DesignSystemAttestationPayload` - interface in `types.ts`
- `DesignSystemImportCacheInput` - interface in `cache.ts`
- `DesignSystemLockEntry` - interface in `types.ts`
- `DesignSystemLockfile` - interface in `types.ts`
- `DesignSystemSecurityAudit` - interface in `audit.ts`
- `DesignSystemSigningMode` - type in `signing-policy.ts`
- `designSystemSourceIntegrity` - function in `integrity.ts`
- `DesignSystemSupplyChainInput` - interface in `types.ts`
- `DesignSystemSupplyChainVerification` - interface in `types.ts`
- `ensureSafeDirectory` - function in `filesystem.ts`
- `isSha512Integrity` - function in `integrity.ts`
- `MAX_DESIGN_SYSTEM_ASSET_BYTES` - const in `assets.ts`
- `MAX_DESIGN_SYSTEM_SOURCE_BYTES` - const in `source.ts`
- `parseDesignSystemLockfile` - function in `lockfile.ts`
- `preflightDesignSystemSupplyChain` - function in `policy.ts`
- `readDesignSystemImportCache` - function in `cache.ts`
- `readDesignSystemLockfile` - function in `lockfile.ts`
- `readDesignSystemSource` - function in `source.ts`
- `readVerifiedBytesWithin` - function in `filesystem.ts`
- `readVerifiedProjectBytes` - function in `filesystem.ts`
- `readVerifiedProjectFile` - function in `filesystem.ts`
- `signDesignSystemAttestation` - function in `attestation.ts`
- `SignedDesignSystemAttestation` - interface in `types.ts`
- `validateDesignSystemSecurityConfig` - function in `policy.ts`
- `VerifiedDesignSystemAsset` - interface in `assets.ts`
- `VerifiedProjectBytes` - interface in `filesystem.ts`
- `VerifiedProjectFile` - interface in `filesystem.ts`
- `verifyDesignSystemAssets` - function in `assets.ts`
- `VerifyDesignSystemAssetsInput` - interface in `assets.ts`
- `verifyDesignSystemAttestation` - function in `attestation.ts`
- `verifyDesignSystemLockCandidate` - function in `policy.ts`
- `verifyDesignSystemSupplyChain` - function in `policy.ts`
- `writeDesignSystemImportCache` - function in `cache.ts`
- `writeDesignSystemLockfile` - function in `lockfile.ts`
- `writeProjectFileAtomic` - function in `filesystem.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
