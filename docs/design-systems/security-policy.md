# Design-system security policy

`DesignSystemSecurityConfig` is the project-facing policy surface.

## Lock policy

```text
lockfile?
requireLockfile?
frozenLockfile?
```

## Signatures

```text
requireSignatures?
managedSigningRequired?
publicKeys?
allowedSigners?
```

Attestation signatures use Ed25519.

## Source and provider policy

```text
allowedSourceKinds?
deniedSourceKinds?
allowedFormats?
deniedFormats?
allowedDesignSystems?
deniedDesignSystems?
```

Source kinds are `inline`, `file`, `remote`, and `plugin`.

Provider formats are `vx-ir`, `dtcg`, `tokens-studio`, `figma-variables`, and `style-dictionary`.

## Organization approvals

```ts
approvalMode?: 'all' | 'remote'
```

Approvals can bind a design-system identity to `version`, `revision`, and/or `sourceIntegrity`.

## Asset integrity

`requireAssetIntegrity: true` requires SRI metadata for every declared design-system asset.

## Import cache

`cacheImports?: boolean` controls semantic import caching under policy.

## Remote policy

```text
enabled?
allowedHosts?
deniedHosts?
allowPrivateNetwork?
maxBytes?
timeoutMs?
cache?
offline?
```

Remote network access remains disabled when remote policy is absent.
