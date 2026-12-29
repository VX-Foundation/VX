# @vx-foundation/design-system-acquisition

> **Stability: experimental.** Published for evaluation. Its API can change or be removed in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Controlled remote acquisition for VX Design Systems. This package is the network trust boundary between a configured remote source and the provider/supply-chain pipeline. It does not parse design-system semantics and it never authorizes compiler access by itself.

Official documentation: https://vx.veellv.tech/packages/design-system-acquisition

## Security model

Remote access is disabled by default. A project must explicitly enable `designSystemSecurity.remote` and list every permitted hostname exactly. Wildcards, HTTP, embedded URL credentials, query strings, redirects, unexpected content encodings, oversized responses, and non-JSON content are rejected.

Credentials are referenced by environment-variable name. Secret values are added only to the outbound request and are not included in deterministic request fingerprints, remote cache records, design-system lock provenance, or audit output.

The production HTTPS transport resolves the hostname before connection, rejects private/non-public destinations by default, pins the vetted DNS result into the connection, and keeps normal TLS hostname/certificate verification enabled.

## Supported sources

- `https`: bounded JSON from an exact HTTPS endpoint.
- `figma`: the Figma Variables REST source selected by file key. Authentication is supplied through an environment-backed Figma token or an explicitly selected bearer credential.

Provider parsing remains in `@vx-foundation/design-system-providers`. Network acquisition intentionally returns raw verified bytes plus provenance metadata; the caller must still enforce the Design System supply-chain lock and IR validation.

## Cache and offline behavior

The optional raw-response cache is content-checked and request-fingerprinted. ETag/Last-Modified conditional requests are supported. Cache entries are revalidated against the current byte limit and source integrity before reuse.

Offline remote builds require an existing cache entry **and** a frozen Design System lockfile. The cache is never treated as a trust root.

## Trust-mint cache bypass

Remote acquisition supports an explicit `cacheMode: 'bypass'` for trust-establishment workflows. In that mode cached bytes and validators are ignored, offline mode is rejected, HTTP 304 is rejected, and the acquisition must return a fresh bounded HTTPS 200 response. VX uses this mode when creating a new design-system lockfile.
