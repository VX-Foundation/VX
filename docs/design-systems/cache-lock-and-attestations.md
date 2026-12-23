# Cache, lock, attestations, and the trust-mint barrier

VX has multiple caches with different trust roles.

## Semantic import cache

Location:

```text
.vx/cache/design-systems/
```

Its key includes source integrity, configured provider format, design-system name/version, provider options, and pipeline version.

Cached results are reparsed, mappings revalidated, and semantic revision recalculated.

## Remote raw-response cache

Location:

```text
.vx/cache/design-systems/remote/
```

It stores controlled acquisition responses and HTTP validator metadata. It is not the semantic provider-result cache.

## Plugin deterministic cache

`context.cache()` is owned by the Plugin Host and bound to plugin identity/version/cache version/integrity.

## Cache modes

The implemented workflows use:

```text
normal
verify
bypass
```

`verify` compares fresh semantics with cached semantics and fails on divergence. `bypass` prevents persistent cache from becoming the source of truth for the operation.

## `design:lock` trust-mint barrier

`vx design:lock` loads the governed source with cache bypass.

```text
persistent cache
      X
fresh source/plugin computation
      |
      v
provider result
      |
      v
attestation
      |
      v
lockfile
```

A persistent cache cannot mint a new design-system trust lock.

## Lockfile

Default:

```text
vx.design.lock.json
```

The lock binds provider id/format/source/pipeline version, design-system name/version, source integrity, semantic revision, and optional signer/signature.

`sourceIntegrity` binds source bytes; `revision` binds canonical normalized `system + mappings`.

## Attestations

Attestations can be unsigned, Ed25519-signed with a local key, or signed through a governance signing provider.

`managedSigningRequired: true` requires provider-backed signing instead of a local private-key file for lock creation.
