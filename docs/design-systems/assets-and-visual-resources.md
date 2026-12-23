# Assets and visual resources

Design systems can declare governed assets.

```ts
assets: {
  logo: {
    kind: 'image',
    source: {
      kind: 'project',
      path: 'design/assets/logo.svg'
    },
    mediaType: 'image/svg+xml',
    integrity: 'sha384-...'
  }
}
```

Asset kinds are `font`, `image`, `icon`, `illustration`, and `other`.

Source kinds are `project` and `package`. Package sources additionally require a package identity.

## Integrity

Declared SRI is always verified when present.

```ts
designSystemSecurity: {
  requireAssetIntegrity: true
}
```

makes SRI mandatory for every declared asset.

The security package verifies project/package boundaries, safe filesystem behavior, declared bytes, and the digest.

## Public path

Verified assets receive a content-addressed path under:

```text
/assets/vx-design/
```

## Resource-safe visual contract

The IR validator prevents arbitrary URL injection in governed visual resource properties. Where a role requires a governed asset reference, arbitrary `url(...)` is not an acceptable substitute.
