# Reproducibility verification

`reproducible` defaults to `true`, but its current enforcement is intentionally specific.

Before deleting `outDir`, VX can establish a comparison baseline only when:

- incremental cache loading is enabled;
- the cached source fingerprint matches the current source fingerprint;
- `outDir` exists;
- the current `outDir` artifact fingerprint still equals the cached artifact fingerprint.

VX then rebuilds from scratch into the cleared output directory. If the new artifact fingerprint differs from that valid previous fingerprint, the build fails with a reproducible-build violation.

## What this proves

It detects a case where the **same VX source fingerprint and intact previous output** produce different build bytes on the next non-reused build.

## What it does not prove

- With `incremental: false`, the bundler does not load the prior cache record, so no cross-build fingerprint comparison is available.
- A missing/tampered previous output cannot serve as the baseline.
- It is not a hermetic container, dependency lock verifier, compiler provenance service, or clean-room build farm by itself.
- Custom plugins/adapters/transforms can introduce external nondeterminism unless separately governed.

Use lockfiles, pinned toolchains, CI isolation, and release evidence in addition to this check for high-assurance releases.
