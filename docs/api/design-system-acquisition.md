# @vx-foundation/design-system-acquisition

Controlled remote acquisition for VX Design Systems with SSRF defenses, isolated credentials, bounded HTTPS, and offline response cache.

Current package line: `0.3.0`.

## Public entries

- `.` -> `./dist/index.d.ts`

## Exported symbols

- `assertRemoteAllowed` - function in `policy.ts`
- `buildRemoteCredentialHeaders` - function in `credentials.ts`
- `createRemoteRequestFingerprint` - function in `cache.ts`
- `isPrivateAddress` - function in `network.ts`
- `nodeHttpsTransport` - const in `network.ts`
- `readRemoteCache` - function in `cache.ts`
- `readVerifiedCacheFile` - function in `filesystem.ts`
- `REMOTE_ACQUISITION_PIPELINE_VERSION` - const in `types.ts`
- `RemoteAcquireInput` - interface in `types.ts`
- `RemoteAcquisitionEnvironment` - interface in `types.ts`
- `RemoteCacheRecord` - interface in `cache.ts`
- `RemoteDesignSystemAcquisition` - interface in `types.ts`
- `RemoteDesignSystemCacheMode` - type in `types.ts`
- `RemoteHttpRequest` - interface in `types.ts`
- `RemoteHttpResponse` - interface in `types.ts`
- `RemoteHttpTransport` - interface in `types.ts`
- `remoteSourceId` - function in `cache.ts`
- `validateCredential` - function in `policy.ts`
- `validateRemoteSecurityPolicy` - function in `policy.ts`
- `validateRemoteSource` - function in `policy.ts`
- `writeCacheFileAtomic` - function in `filesystem.ts`
- `writeRemoteCache` - function in `cache.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
