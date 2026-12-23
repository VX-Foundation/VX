# Design System Managed Signing & Typed Compiler Contract — P1

P1 closes two trust gaps in the VX design-system pipeline: enterprise attestation signing no longer needs private-key material inside the VX process/filesystem, and design-token semantic kinds remain available until the compiler decides whether a token may be used by a visual property.

## Managed signing

`@vx-foundation/design-system-security` accepts the governance `GovernanceSigningProvider` contract. The provider receives the canonical Design System Attestation v1 bytes and returns an Ed25519 signature. VX still verifies the final attestation locally against the public key selected by the design-system security policy; a successful HSM/KMS response is not itself trusted.

The governance adapters for AWS KMS, Azure Key Vault, GCP KMS, Vault Transit, PKCS#11 and challenge-bound remote signing can therefore be reused without moving cloud SDKs, provider credentials or private-key bytes into the design-system package. Provider SDK/client construction remains the responsibility of enterprise authority tooling outside the governance TCB.

`managedSigningRequired` is monotonic. A project may opt in, an organization policy may require it centrally, and `strict`/`locked-down` profiles force it. When active, local-key and unsigned minting fail with `VX_DESIGN_MANAGED_SIGNING_REQUIRED`. Local private-key signing remains only as an explicit baseline/development compatibility path.

`vx design:lock` keeps local-key flags for baseline workflows. Enterprise authority tooling should call the programmatic lock/attestation path with an injected `GovernanceSigningProvider`; the generic CLI intentionally does not load vendor SDKs or provider credentials.

## Typed compiler contract

Token kinds are no longer erased during compiler projection:

```text
Design System IR DesignTokenKind
        ↓
resolved token / alias kind
        ↓
VisualDesignSystem.tokenKinds
        ↓
property ↔ token-kind contract
        ↓
VisualResolvedProperty.tokenKind
        ↓
CSS emission
```

A token reference is accepted only when its kind is meaningful for the target visual property. For example, color properties accept `color`, spacing accepts `dimension`, opacity accepts `opacity`, and duration properties accept `duration`. Aliases retain the resolved target kind.

Generic `string` tokens are deliberately not accepted by resource-capable properties such as `backgroundImage`, `mask`, `filter` and related surfaces. VX will introduce an explicit asset/resource token contract rather than treating arbitrary `url(...)` strings as trusted resources.

Direct authoring of internal variables such as `var(--vx-token)` is rejected. This prevents application/design-system text from bypassing `theme.<token>` analysis and the token-kind checks.

For legacy hand-built `VisualDesignSystem` objects without `tokenKinds`, the compiler uses conservative value inference for compatibility. Validated Design System IR remains the authoritative path and preserves exact token kinds.

## Security invariants

- private keys and provider credentials are not inputs to the managed-signing contract;
- provider key identity substitution and invalid signatures fail closed;
- organization policy can require managed signing independently of project configuration;
- strict/locked-down cannot disable managed signing;
- token-kind compatibility is checked before CSS emission;
- direct internal VX CSS-variable references cannot bypass typed token resolution;
- distinct token/alias names cannot collapse onto the same compiler custom property (for example `color.brand` versus `color-brand`); collisions fail before CSS emission;
- generic string tokens cannot become implicit network/resource references.

The permanent regression gate is `scripts/verify-design-system-managed-signing-token-contract.mjs` and is part of `verify:design-system-security`.
