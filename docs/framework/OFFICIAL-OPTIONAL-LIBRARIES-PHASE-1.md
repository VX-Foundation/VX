# Official Optional Libraries — Phase 1 neutral External Framework Adapter

Phase 1 introduces the first executable part of the new Official Optional Libraries architecture: a small, versioned, fail-closed `ExternalFrameworkAdapter` ABI. The ABI is neutral. It describes how VX can host an external component technology without teaching the mandatory foundation the identity or internals of any concrete framework.

> Fidelity note: this phase defines the adapter contract only. It does **not** yet discover optional packages, register an installed adapter, route compiler or bundler work through that adapter, enforce one adapter per application, or extract the existing concrete integrations. Those responsibilities belong to later phases. Existing VX 0.2.0 behavior remains in place while migration infrastructure is built beside it.

## Phase 1 deliverables

Phase 1 ships all evidence required by the Official Optional Libraries delivery contract:

- implementation in `packages/interop/src/adapter.ts`;
- a core-facing export in `packages/core/src/external-framework-adapter.ts`;
- behavior and architecture tests in `tests/architecture/official-optional-libraries-phase1.test.mts`;
- machine-readable ABI evidence in `quality/official-optional-libraries/phase1-adapter-contract.json`;
- a neutral example in `quality/official-optional-libraries/examples/phase1-neutral-adapter.ts`;
- canonical documentation under `docs/framework/`;
- generated portal documentation under `/internals/official-optional-libraries-phase-1`;
- explicit adapter diagnostics;
- release verification through `verify:optional-libraries:phase1`.

## Architectural boundary

The mandatory VX foundation may know that an `ExternalFrameworkAdapter` exists. It must not know which external framework implements it.

The intended dependency direction is:

```text
VX Core / compiler-facing infrastructure
                |
                v
      ExternalFrameworkAdapter ABI
                |
                v
    future Optional Library Registry
                |
                v
      installed optional adapter
```

Phase 1 adds only the ABI boundary. The future registry is deliberately absent.

## Public ABI

The canonical ABI version is exported as:

```ts
EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION === 1
```

An adapter has five pieces of identity and contract state:

```ts
interface ExternalFrameworkAdapter {
  readonly abiVersion: 1;
  readonly id: string;
  readonly version: string;
  readonly extensions: readonly string[];
  readonly capabilities: readonly ExternalFrameworkAdapterCapability[];
  readonly hooks: Readonly<ExternalFrameworkAdapterHooks>;
}
```

`defineExternalFrameworkAdapter()` validates the complete definition and returns a frozen adapter. Invalid definitions throw `ExternalFrameworkAdapterError` containing structured diagnostics.

The ABI is exported from `@vx-foundation/interop/adapter` and re-exported by `@vx-foundation/core/external-framework-adapter`. The core re-export is intentional: callers that operate at the VX foundation boundary do not need to reach into an implementation-specific package.

## Explicit source ownership

An adapter must declare between 1 and 32 source extensions. Extensions must be lowercase, begin with `.`, and satisfy the ABI validation rules.

Example:

```ts
extensions: ['.widget']
```

This declaration does **not** activate an adapter and it does not introduce source autodetection. Phase 2 will define how an installed Official Optional Library becomes recognized and registered. Later compiler/bundler phases will consult the registry. Phase 1 only provides the ownership field required by that future handshake.

## Capabilities

The ABI defines seven capabilities:

- `compile` — compile an owned source file into a JavaScript-family loader result;
- `transform` — transform already-generated code while retaining optional source-map continuity;
- `ssr` — produce server-rendered output for an external island request;
- `hydration` — describe the runtime module and exports required to mount/hydrate/update/destroy an island;
- `hmr` — declare whether a development update is accepted and which modules require invalidation;
- `source-map` — produce or finalize a source map;
- `diagnostics` — return adapter-owned structured diagnostics.

Capabilities are explicit. VX must never infer a capability from the existence of a hook.

## Hook/capability symmetry

The contract is fail-closed in both directions:

1. declaring a capability without its required hook is invalid;
2. providing a hook without declaring the corresponding capability is invalid.

For example, this is rejected:

```ts
capabilities: ['compile'],
hooks: {
  compile(request) { /* ... */ },
  hmr(request) { /* invalid: hmr was not declared */ }
}
```

Likewise, this is rejected:

```ts
capabilities: ['compile', 'hmr'],
hooks: {
  compile(request) { /* invalid: hmr hook is missing */ }
}
```

This rule prevents hidden behavior from appearing simply because adapter code happens to expose another function.

## Host capability grants

Declared support is not the same thing as VX granting permission to execute that capability.

`assertExternalAdapterCapability(adapter, grantedCapabilities, capability)` requires all three conditions to be true:

- the capability is part of the ABI vocabulary;
- the adapter explicitly declared it;
- the host explicitly granted it for the current operation.

If the host did not grant the capability, execution fails with `VX_EXTERNAL_ADAPTER_CAPABILITY_DENIED`.

`createExternalAdapterRequestContext()` creates the immutable request context that later host layers can pass to adapter hooks. `invokeExternalAdapterCapability()` is the governed invocation path: it checks the grant before calling the hook, wraps hook failures, and validates the runtime result shape before returning it. It contains only:

- build mode;
- target (`client` or `server`);
- an opaque `rootId`;
- the explicit capability grant set.

No filesystem object, process handle, environment map, package-manager handle, compiler AST, compiler service, or arbitrary host callback is part of this contract.

This is an architectural capability boundary. Stronger runtime/package isolation is still a dedicated Phase 15 responsibility.

## Compile contract

The compile hook receives source text and metadata through `ExternalAdapterCompileRequest` and returns:

- generated `code`;
- a loader category: `js`, `jsx`, `ts`, or `tsx`;
- an optional source map;
- optional dependency specifiers;
- optional structured diagnostics.

The hook does not receive an internal VX compiler instance.

## Transform contract

The transform hook receives generated code plus an optional incoming source map. It returns transformed code, an optional replacement map, and optional diagnostics.

Keeping compile and transform separate allows a future optional adapter to model a compiler stage and a later code transformation stage without forcing every adapter to implement both.

## SSR contract

The SSR hook receives:

- a module id;
- export name;
- serialized props;
- the neutral request context.

It returns HTML, an optional serializable payload, and diagnostics. Phase 13 will bind this contract to the VX-owned External Island SSR boundary and preserve Router/Render Fabric/runtime sovereignty.

Phase 1 does not replace the current SSR path yet.

## Hydration contract

The hydration hook returns a neutral runtime plan rather than handing the core a concrete framework runtime object. The plan identifies:

- runtime module;
- mount export;
- optional hydrate export;
- optional update export;
- optional destroy export.

The request also carries the VX external-island activation strategy (`load`, `lazy`, `idle`, `visible`, `interaction`, or `none`).

This keeps hydration orchestration owned by VX while allowing an adapter to describe how its own island runtime is entered.

## HMR contract

The HMR hook receives the changed source identity and changed module set. It returns:

- whether the update was accepted;
- optional module ids to invalidate;
- optional diagnostics.

Phase 1 only defines this common vocabulary. The central bundler does not consume it until the later bundler extraction phase.

## Source maps

Source-map support is an explicit capability and hook. It accepts generated code and an optional previous map and returns the adapter-owned map string.

A source-map hook cannot silently appear on an adapter that did not declare `source-map`.

## Diagnostics contract

Every adapter diagnostic has:

- stable `code`;
- severity (`error`, `warning`, or `info`);
- message;
- optional suggestion;
- optional source location containing file, line, column, and length.

This shape is intentionally common so later compiler, CLI, DevTools, and migration layers can display adapter diagnostics without depending on a framework-specific error object.

## Phase 1 diagnostics

The ABI currently emits or reserves the following contract diagnostics:

- `VX_EXTERNAL_ADAPTER_INVALID` — the adapter definition is not a valid object;
- `VX_EXTERNAL_ADAPTER_ABI_MISMATCH` — adapter ABI does not exactly match the VX ABI;
- `VX_EXTERNAL_ADAPTER_INVALID_ID` — adapter id violates the neutral id format;
- `VX_EXTERNAL_ADAPTER_INVALID_VERSION` — adapter version is not an accepted semantic version;
- `VX_EXTERNAL_ADAPTER_EXTENSION_INVALID` — source extension declaration is missing or invalid;
- `VX_EXTERNAL_ADAPTER_DUPLICATE_EXTENSION` — an extension is declared twice;
- `VX_EXTERNAL_ADAPTER_CAPABILITY_INVALID` — capabilities are missing, duplicated, or unknown;
- `VX_EXTERNAL_ADAPTER_HOOK_MISSING` — a declared capability has no required hook;
- `VX_EXTERNAL_ADAPTER_CAPABILITY_UNDECLARED` — a hook is present without an explicit capability declaration;
- `VX_EXTERNAL_ADAPTER_CAPABILITY_DENIED` — VX did not grant a requested capability;
- `VX_EXTERNAL_ADAPTER_RESULT_INVALID` — a hook returned a result that does not satisfy the runtime ABI shape;
- `VX_EXTERNAL_ADAPTER_HOOK_FAILED` — a hook threw or rejected during governed invocation.

The broader extraction plan still reserves diagnostics such as `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED` and `VX_EXTERNAL_FRAMEWORK_CONFLICT`, but those do not belong to Phase 1 because no registry or active adapter selection exists yet.

## Fail-closed compatibility

ABI matching is exact in Phase 1. An adapter declaring another ABI number is rejected; VX does not guess whether it is “close enough.”

Adapter versions and ABI versions are separate:

- adapter `version` identifies the optional integration package implementation;
- `abiVersion` identifies the host contract shape understood by VX.

Phase 2/15 will add package metadata and VX-version compatibility policy around this base ABI.

## Neutrality gate

The release test reads the ABI implementation and rejects direct coupling to concrete framework names or privileged host facilities. This is intentional architectural enforcement, not documentation convention.

The neutral ABI must not import or embed:

- a concrete external framework identity;
- a concrete external framework compiler/plugin;
- `node:fs`;
- child-process execution;
- `process.env` access;
- internal compiler source modules.

Future changes that need one of those privileges must go through a reviewed capability/isolation design rather than quietly expanding the ABI.

## Example

A fictional neutral adapter can be declared as:

```ts
import {
  EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  defineExternalFrameworkAdapter
} from '@vx-foundation/core/external-framework-adapter';

export const adapter = defineExternalFrameworkAdapter({
  abiVersion: EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  id: '@example/vx-widget-adapter',
  version: '1.0.0',
  extensions: ['.widget'],
  capabilities: ['compile', 'hydration', 'diagnostics'],
  hooks: {
    compile(request) {
      return { code: request.source, loader: 'js' };
    },
    hydration() {
      return {
        runtimeModule: '@example/vx-widget-adapter/runtime',
        mountExport: 'mount',
        hydrateExport: 'hydrate'
      };
    },
    diagnostics() {
      return [];
    }
  }
});
```

The repository keeps the executable example at `quality/official-optional-libraries/examples/phase1-neutral-adapter.ts`.

## DevTools applicability

Phase 1 adds no active adapter registry and no runtime adapter selection, so there is no new runtime state for DevTools to inspect yet.

The diagnostic shape and hydration/HMR result vocabulary are deliberately structured so Phase 14 can consume them through the common protocol. The DevTools must not import concrete adapter internals.

## What Phase 1 intentionally does not do

Phase 1 does not:

- create `@vx-foundation/react`, `@vx-foundation/vue`, or `@vx-foundation/svelte`;
- create the Official Optional Library Registry;
- scan `node_modules` for adapters;
- activate an adapter because a source extension was found;
- change compiler source resolution;
- change bundler plugin loading;
- enforce the one-external-framework rule;
- change existing external-island SSR/hydration runtime behavior;
- remove legacy concrete code from `packages/interop`;
- promise that one-command external framework installation is already available.

Those exclusions are part of the contract. They prevent Phase 1 from becoming an accidental partial implementation of later phases.

## Release gate

Phase 1 is verified by:

```bash
pnpm test:optional-libraries:phase1
pnpm verify:optional-libraries:phase1
```

The verifier checks ABI evidence, package exports, core ownership, diagnostics, neutrality, governed hook invocation, runtime result validation, documentation evidence, delivery-contract completeness, and the Phase 1 behavior suite.

The stable/conformance gates include the Phase 1 verifier, so a release cannot silently remove or widen this ABI without updating the governed evidence.

## Next phase

Phase 2 will build the **Official Optional Library Registry** on top of this ABI. That registry will identify installed optional libraries through explicit package metadata. It will not activate an external framework by merely discovering a matching source file extension.
