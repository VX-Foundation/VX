# Trusted Design-System Lock Minting — P0.2

A design-system lockfile is a trust anchor. VX therefore treats creating or replacing that lock differently from normal development/runtime loading.

## Trust-minting invariant

`vx design:lock` must derive the candidate attestation from freshly imported source semantics. Neither the normalized import cache nor the remote HTTP cache is allowed to become an authority for new trust.

For provider sources the core loader exposes three cache modes:

- `normal` — normal runtime/development behavior; a valid content-addressed import cache may be reused.
- `verify` — always performs a fresh deterministic import and fails if an existing import-cache entry differs from the fresh result.
- `bypass` — neither reads nor writes the import cache. This mode is mandatory for trust minting.

`design:verify` and `design:audit` use `verify`; `design:lock` uses `bypass`.

## Fresh remote acquisition

When a lock is minted from a remote provider, cache bypass propagates into the controlled acquisition boundary. Trust minting:

- does not read a prior remote response cache;
- does not send conditional `If-None-Match` / `If-Modified-Since` headers from cache state;
- does not accept HTTP `304 Not Modified` as source bytes;
- does not write a response cache as a side effect of minting; and
- rejects offline mode because a new trust anchor cannot be derived from cached bytes alone.

A remote mint therefore requires a fresh bounded HTTPS `200` response that still passes the existing host, SSRF, TLS, content-type, content-encoding, credential-isolation, size and supply-chain policy.

## Verify before commit

The CLI builds the complete candidate lockfile in memory and passes it to `verifyDesignSystemLockCandidate()` before writing anything. The candidate is checked against the same source identity, provider format, source integrity, semantic revision, organization approval, signer allowlist, public trust roots and signature verification rules used by runtime verification.

If candidate verification fails, no lockfile is created or replaced.

`frozenLockfile=true` is also enforced before minting starts. `vx design:lock` cannot be used to silently rewrite a lock that policy declares frozen.

## Atomic durable commit

`writeDesignSystemLockfile()` now commits through a temporary file in the same directory:

1. create a unique non-existing temporary file with restrictive permissions;
2. write the complete serialized lock;
3. `fsync` the temporary file;
4. atomically rename it over the target; and
5. flush the containing directory where the platform supports directory fsync.

Temporary files are removed on failure. The old lock therefore remains intact until the new candidate has been completely written and verified.

## Fail-closed invariants

- cache can accelerate normal loading, but cannot mint trust;
- internally self-consistent poisoned cache content does not become a lock source;
- cache verification compares cached semantics against a fresh deterministic import;
- remote offline/304 reuse cannot mint trust;
- a forged candidate signature is rejected before filesystem commit;
- frozen locks cannot be rewritten by `design:lock`;
- lockfile replacement is atomic rather than truncate-and-rewrite.

The permanent attack gate is `scripts/verify-design-system-trusted-lock-minting.mjs`.
