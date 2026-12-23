# Design System Runtime Integrity & Atomic Hot Reload — P2

P2 closes the remaining runtime-consistency gap after the P0/P1 trust work. A design system may be cryptographically trusted and still be unsafe to consume if a watched file can race validation, if asynchronous reloads publish out of order, or if asset `integrity` metadata is never checked against the referenced bytes.

## Atomic hot reload

`@vx-foundation/design-system-providers` treats every file reload as a generation. Reading/importing may be asynchronous, but a generation that finishes after a newer generation has started is discarded before publication. Stale import failures are discarded for the same reason and cannot overwrite the diagnostic state of the newer source.

Provider-session apply callbacks are serialized. A second update cannot overlap the side effects of the first update, and `session.current` advances only after the consumer callback completes successfully. A failed consumer apply therefore leaves the previous committed revision intact.

The core development server stages the active design-system replacement together with module-graph invalidation/full-reload notification and restores the previous active system if that apply path throws.

## Watched-file filesystem boundary

Hot reload no longer validates a pathname and then reopens it later. The watched source must remain a regular non-symlink file and is read from an opened descriptor using `O_NOFOLLOW` where supported. VX compares `fstat` identity against the resolved pathname before and after the read and rejects symlink replacement, path replacement, oversize content, or containment drift.

This gives hot reload the same fail-closed filesystem posture as design-system source/lock/cache reads introduced in P0.3.

## Asset integrity enforcement

Design System IR asset SRI is now executable policy rather than descriptive metadata.

When an asset declares `sha256-`, `sha384-`, or `sha512-` integrity, VX resolves the referenced project/package asset, opens it through the verified FD boundary, hashes the exact bytes, and rejects a mismatch with `VX_DESIGN_ASSET_INTEGRITY_MISMATCH`.

`designSystemSecurity.requireAssetIntegrity` makes SRI mandatory for every declared asset. It is monotonic under central organization policy and is forced by `strict` and `locked-down` profiles. Baseline projects may opt in independently. Unpinned assets remain a compatibility feature only when the effective policy does not require integrity.

Package assets are resolved from the project's installed package graph and must remain inside the resolved package root. Symlink/path escapes inside an asset path are rejected before hashing.

Asset integrity is evaluated during normal provider loading, fresh lock minting, watched-file reload, and governed plugin publication resolution. Because asset SRI metadata is part of Design System IR, changing a pin also changes the provider semantic revision and therefore the design-system lock binding.

## Permanent conformance gate

`scripts/verify-design-system-runtime-integrity.mjs` covers:

- serialized provider apply callbacks;
- failed-apply non-commit;
- reverse-completion reload races;
- watched-file symlink replacement;
- project-asset SRI verification and tampering;
- mandatory asset pins under policy;
- package-asset resolution and SRI verification;
- core provider integration;
- central baseline opt-in and strict-profile mandatory integrity.
