# Design System Trust Boundary — P0.1

VX treats design systems as security-sensitive compiler input. The active source must belong to exactly one trust class: `inline`, `file`, `remote`, or `plugin`.

## Source-kind policy

`designSystemSecurity.allowedSourceKinds` and `deniedSourceKinds` are enforced before a source reaches compiler projection. Organization governance applies a ceiling: `strict` excludes `inline`, while `locked-down` permits only `file` and `plugin` (remote acquisition is already disabled there). A project can narrow this set but cannot widen the organization ceiling.

Inline visual objects remain available for baseline/development scenarios, but they are structurally validated and cannot be used when lockfile, frozen-lock, or signature policy is required.

## Plugin publications are not transitively trusted

A plugin with `design-system-provider` capability is authorized only to propose serialized Design System IR. Publication does not make that IR trusted. VX records immutable plugin provenance including plugin identity/version, execution mode, deterministic flag, source kind/specifier, package version, source integrity, manifest integrity, signer, and detached-manifest state.

VX canonicalizes `{ plugin provenance, system, mappings }` into a deterministic synthetic source and exposes it to the existing design-system supply-chain verifier as `sourceKind=plugin` and `configuredFormat=vx-ir`. The lockfile therefore binds both the semantic design-system revision and the plugin provenance that produced it.

Acceptance requires two independent decisions:

1. the executable plugin must pass Plugin Security Foundation policy; and
2. the published design system must pass Design System Security policy (lock/signature/trust-root/identity/format/approval/source-kind).

Changing plugin source integrity, signer, version, execution provenance, IR, or mappings changes the synthetic source and invalidates the existing lock.

## Operational commands

`vx design:lock`, `vx design:verify`, and `vx design:audit` support either a declarative provider or one plugin publication. Inline objects are intentionally not lockable. When a plugin publication is used, the CLI first activates the plugin under its plugin policy, materializes the publication, and only then creates/verifies the independent design-system attestation.

## Fail-closed invariants

- more than one active source is an error;
- publication plugin identity must equal provenance identity;
- publication semantic revision is recomputed;
- source-kind policy is checked centrally;
- strict/locked-down profiles cannot re-enable inline sources;
- lock/signature policy cannot be satisfied by inline configuration;
- plugin authorization alone never authorizes the published design system.

The permanent gate is `scripts/verify-design-system-trust-boundary.mjs`.
