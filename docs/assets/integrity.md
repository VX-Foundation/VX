# Subresource integrity and byte identity

`build.assets.integrity` accepts:

```text
sha256
sha384
sha512
false
```

The normalized default is `sha384`.

When enabled, each collected client asset receives an SRI string in `vx.assets.json`.

```text
sha384-...
```

Deployment bootstrap preserves integrity for stylesheet assets and the client entry. Resource hints also carry integrity when available.

## Design System assets

Design System resources arrive with their own declared integrity. The asset pipeline verifies those bytes with a timing-safe digest comparison before copying them into the client tree. An invalid or mismatched Design System asset is a build failure.

## Scope

SRI metadata does not replace HTTPS, CSP, signature/trust policies for plugins, or authorization. It proves byte identity for the resource record being consumed.
