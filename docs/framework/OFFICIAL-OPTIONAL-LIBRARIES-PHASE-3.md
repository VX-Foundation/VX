# Official Optional Libraries — Phase 3 external-framework exclusivity

Phase 3 turns the set of metadata-validated Official Optional Libraries from Phase 2 into a legal external-framework state for one VX application. The policy is deliberately separate from package discovery: the registry records eligible installed libraries, while the application-state resolver decides whether the external-framework combination is valid.

## Phase 3 deliverables

Phase 3 ships:

- `packages/interop/src/external-framework-state.ts` as the neutral application policy;
- `packages/core/src/external-framework-state.ts` as the core-facing export;
- `ExternalFrameworkApplicationState` version 1;
- deterministic `VX_EXTERNAL_FRAMEWORK_CONFLICT` rejection;
- behavior tests for zero, one, and multiple external frameworks;
- a release contract under `quality/official-optional-libraries/phase3-external-framework-state-contract.json`;
- generated portal documentation under `/internals/official-optional-libraries-phase-3`;
- an application-state example under `quality/official-optional-libraries/examples/phase3-application-state.json`.

Phase 3 still does **not** create or extract the concrete React, Vue, or Svelte packages. Those remain Phases 4–6.

## Why exclusivity is a separate policy layer

`OfficialOptionalLibraryRegistry` answers a discovery question:

```text
Which installed direct dependencies carry valid VX Official Optional Library metadata?
```

`resolveExternalFrameworkApplicationState()` answers a different application question:

```text
Can this validated set represent one legal VX external-framework state?
```

Keeping those responsibilities separate matters. Phase 2 can continue to inspect and report every eligible package, while Phase 3 can reject an invalid application combination without weakening package metadata validation or hiding discovered records.

## Legal application states

The external-framework dimension has two neutral runtime-independent states:

```text
pure-vx
external-framework
```

`pure-vx` means no `kind: "external-framework"` Official Optional Library is installed in the discovered application dependency set.

`external-framework` means exactly one validated `kind: "external-framework"` library is installed.

The concrete future user-facing states map onto this neutral contract as:

```text
Pure VX       -> mode: pure-vx
VX + React    -> mode: external-framework
VX + Vue      -> mode: external-framework
VX + Svelte   -> mode: external-framework
```

The policy implementation itself does not contain those concrete framework names. It operates only on validated package identity and `kind`.

## Capability libraries remain orthogonal

Official Optional Libraries with:

```json
{
  "kind": "capability"
}
```

do not participate in the external-framework conflict count.

This is required for libraries such as `@vx-foundation/pwa`. A future project can therefore legally have:

```text
PWA capability
+
one external framework
```

without being interpreted as two framework toolchains.

The Phase 3 term `pure-vx` is specifically the **external-framework mode**. Other optional capability libraries may still be installed without changing that external-framework mode.

## Resolution algorithm

The application policy performs these steps:

1. receive an already validated `OfficialOptionalLibraryRegistry`;
2. list registered descriptors;
3. filter only `kind: "external-framework"`;
4. order identities deterministically;
5. return immutable `pure-vx` state when the count is zero;
6. return immutable `external-framework` state when the count is one;
7. fail closed with `VX_EXTERNAL_FRAMEWORK_CONFLICT` when the count is greater than one.

It does not inspect application source files and does not select a framework because a source extension exists.

## Conflict behavior

A project with two validated external-framework Official Optional Libraries is rejected.

The diagnostic contains the conflicting package identities in deterministic lexical order so output does not depend on dependency enumeration order.

Conceptually:

```text
validated optional libraries
        |
        +-- capability A
        +-- external-framework A
        +-- external-framework B
                    |
                    v
       VX_EXTERNAL_FRAMEWORK_CONFLICT
```

The suggested correction is to remove all but one external-framework Official Optional Library from the application dependencies.

There is no winner selection, priority rule, first-match behavior, fallback, or hidden disablement. Multiple framework integrations are structurally invalid.

## Discovery convenience API

`discoverExternalFrameworkApplicationState()` composes the Phase 2 discovery path with Phase 3 state resolution:

```text
project direct dependencies
        |
        v
Phase 2 metadata discovery + validation
        |
        v
OfficialOptionalLibraryRegistry
        |
        v
Phase 3 external-framework state resolution
```

The discovery path still reads package manifests only. Phase 3 does not import or execute adapter package JavaScript while deciding exclusivity.

## Public API

The policy is exported from:

```text
@vx-foundation/interop/external-framework-state
@vx-foundation/core/external-framework-state
```

The core-facing surface includes:

- `EXTERNAL_FRAMEWORK_APPLICATION_STATE_VERSION`;
- `ExternalFrameworkApplicationStateError`;
- `resolveExternalFrameworkApplicationState()`;
- `discoverExternalFrameworkApplicationState()`;
- `ExternalFrameworkApplicationState`;
- `PureVXExternalFrameworkState`;
- `EnabledExternalFrameworkState`;
- common diagnostic and mode types.

## Fail-closed diagnostics

Phase 3 governs:

- `VX_EXTERNAL_FRAMEWORK_CONFLICT` — more than one external-framework Official Optional Library is present;
- `VX_EXTERNAL_FRAMEWORK_STATE_INVALID` — application-state resolution was invoked without a valid registry contract.

The release/audit layer additionally uses:

- `VX_EXTERNAL_FRAMEWORK_STATE_RELEASE_CONTRACT_MISSING`;
- `VX_EXTERNAL_FRAMEWORK_STATE_NEUTRALITY_BROKEN`;
- `VX_EXTERNAL_FRAMEWORK_STATE_TEST_FAILURE`.

## No adapter execution in Phase 3

Phase 3 decides only **which application state is legal**.

It does not:

- import an adapter entrypoint;
- invoke compile/SSR/hydration/HMR hooks;
- grant adapter capabilities;
- instantiate a framework runtime;
- load a bundler plugin;
- modify compiler source ownership.

Those behaviors belong to later phases after the concrete integrations exist.

## Relationship to Phase 2

Phase 2 intentionally continues to allow multiple `external-framework` descriptors inside a registry instance. Its tests retain that behavior.

Phase 3 adds the application-level invariant on top:

```text
registry representation: 0..N eligible external-framework records
application validity:     0..1 enabled external framework
```

This prevents architectural responsibility from leaking backward into package discovery.

## No extension autodetection

Neither state resolver scans `src/` nor looks for `.tsx`, `.jsx`, `.vue`, or `.svelte` files.

Those legacy extension-based behaviors still exist elsewhere in VX 0.2.0 and are intentionally preserved until the extraction and cleanup phases. Phase 3 does not add another copy of that behavior.

## DevTools applicability

Phase 3 now defines the neutral state that Phase 14 will eventually expose as the `External Framework` area, but it does not add that DevTools panel yet.

There is still no concrete new adapter runtime selected through the Phase 1 ABI, and island/hydration telemetry remains on the legacy path. Implementing the final inspector now would create a misleading partial integration.

The Phase 3 state is nevertheless intentionally shaped so later DevTools code can render `None` or one active official integration without embedding concrete framework internals.

## Example

The canonical machine-readable example is:

```text
quality/official-optional-libraries/examples/phase3-application-state.json
```

It uses neutral package identities and shows valid zero/one states plus the invalid multiple-framework diagnostic.

## What Phase 3 intentionally does not do

Phase 3 does not:

- create `@vx-foundation/react`;
- create `@vx-foundation/vue`;
- create `@vx-foundation/svelte`;
- move JSX/TSX, SFC, or Svelte compilation out of the compiler/bundler;
- remove the existing framework-specific files from `packages/interop`;
- change compiler or bundler extension autodetection;
- change Router, Forms, Render Fabric, server, or global VX lifecycle ownership;
- implement migration of existing projects;
- implement final adapter security/isolation;
- expose the final DevTools External Framework panel.

That keeps Phase 3 focused on one invariant: **an application may have at most one external-framework Official Optional Library.**

## Release gate

Phase 3 is gated by:

```bash
pnpm test:optional-libraries:phase3
pnpm verify:optional-libraries:phase3
```

The verifier also requires P3 to participate in `verify:conformance` and `release:stable:check`.

## Next phase

Phase 4 can now create `@vx-foundation/react` and move the current React-specific compiler, bundler, runtime, island, hydration, SSR, HMR, source-map, and diagnostic behavior behind the neutral Phase 1 adapter contract and Phase 2/3 registry policy.
