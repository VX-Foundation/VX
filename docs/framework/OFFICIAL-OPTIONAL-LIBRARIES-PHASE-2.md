# Official Optional Libraries — Phase 2 registry and package metadata

Phase 2 makes Official Optional Libraries discoverable through an explicit, versioned package metadata contract. VX no longer needs a future integration to be inferred from source files: a package must be installed as a direct project dependency and must declare valid `package.json#vx.optionalLibrary` metadata before the registry will recognize it.

> **Fidelity note:** Phase 2 implements package metadata validation, installed-package discovery, and the neutral in-memory registry. It does **not** yet create the React, Vue, or Svelte packages, enforce one external framework per application, route compiler/bundler work through the registry, or migrate legacy projects. Existing external-framework support remains on the legacy path until its later extraction phases.

## Phase 2 deliverables

Phase 2 ships the complete evidence required by the Official Optional Libraries delivery contract:

- implementation in `packages/interop/src/optional-library-registry.ts`;
- a core-facing export in `packages/core/src/optional-library-registry.ts`;
- Official Optional Library metadata on the existing `@vx-foundation/pwa` package;
- behavior and architecture tests in `tests/architecture/official-optional-libraries-phase2.test.mjs`;
- machine-readable evidence in `quality/official-optional-libraries/phase2-registry-contract.json`;
- a neutral metadata example in `quality/official-optional-libraries/examples/phase2-package-metadata.json`;
- canonical documentation under `docs/framework/`;
- generated portal documentation under `/internals/official-optional-libraries-phase-2`;
- explicit registry diagnostics;
- release verification through `verify:optional-libraries:phase2`.

## Registry purpose

`OfficialOptionalLibraryRegistry` answers a narrow question: **which installed direct dependencies have explicitly declared themselves as compatible Official Optional Libraries for the active VX release?**

The registry does not inspect application source files and does not infer a framework from file extensions. Discovery is package-metadata driven.

```text
application package.json
        |
        v
installed direct dependencies
        |
        v
package.json#vx.optionalLibrary
        |
        v
metadata validation
        |
        v
OfficialOptionalLibraryRegistry
```

A source file by itself is never sufficient to populate this registry.

## Metadata schema

The metadata schema version introduced by Phase 2 is:

```text
OFFICIAL_OPTIONAL_LIBRARY_METADATA_SCHEMA_VERSION === 1
```

The metadata lives at `vx.optionalLibrary` in the library package manifest.

A neutral external-framework library would declare the following shape:

```json
{
  "name": "@vx-foundation/example-library",
  "version": "0.2.0",
  "exports": {
    ".": "./dist/index.js",
    "./adapter": "./dist/adapter.js"
  },
  "vx": {
    "optionalLibrary": {
      "schemaVersion": 1,
      "authority": "vx-foundation",
      "official": true,
      "id": "@vx-foundation/example-library",
      "kind": "external-framework",
      "compatibility": {
        "minVXVersion": "0.2.0",
        "maxVXVersionExclusive": "0.3.0"
      },
      "adapter": {
        "abiVersion": 1,
        "entrypoint": "./adapter"
      }
    }
  }
}
```

This is a neutral example only. It is not one of the concrete framework integrations scheduled for Phases 4–6.

## Official identity

Registration is fail-closed around identity:

- `authority` must be exactly `vx-foundation`;
- `official` must be exactly `true`;
- the package must use the `@vx-foundation/` npm scope;
- `vx.optionalLibrary.id` must exactly equal `package.json#name`;
- the metadata schema version must be supported by the running VX host.

A package cannot become an Official Optional Library by placing an arbitrary file in an application or by merely imitating an adapter hook.

The `authority` field is a **declarative registry marker, not a cryptographic signature**. In Phase 2, official identity is established by the reserved `@vx-foundation/` package scope plus validated package metadata. Integrity/signature enforcement and stronger package trust are intentionally deferred to the Phase 15 security boundary.

Phase 15 will add the stronger security/isolation policy for adapter execution. Phase 2 establishes the package-level identity and compatibility handshake that those later controls can build on.

## Library kinds

Phase 2 defines two generic kinds:

### `capability`

An optional capability that extends VX without implementing the External Framework Adapter ABI.

`@vx-foundation/pwa` is the first real package using this kind.

### `external-framework`

An Official Optional Library that will expose an `ExternalFrameworkAdapter` entrypoint.

A package of this kind must provide adapter metadata containing:

- the exact supported adapter ABI version;
- a safe package subpath such as `./adapter`;
- a matching `package.json#exports` entry.

The registry validates this metadata but does not import or execute the adapter during discovery.

## PWA is the first registered optional-library metadata contract

The existing `packages/pwa/package.json` now contains:

```json
{
  "vx": {
    "optionalLibrary": {
      "schemaVersion": 1,
      "authority": "vx-foundation",
      "official": true,
      "id": "@vx-foundation/pwa",
      "kind": "capability",
      "compatibility": {
        "minVXVersion": "0.2.0",
        "maxVXVersionExclusive": "0.3.0"
      }
    }
  }
}
```

This records what is already true architecturally: PWA is an official optional capability, not part of the mandatory foundation and not an external component framework.

## Compatibility window

Every Optional Library must declare:

- `minVXVersion` — inclusive lower bound;
- `maxVXVersionExclusive` — exclusive upper bound.

The host version must satisfy:

```text
minVXVersion <= active VX version < maxVXVersionExclusive
```

Invalid semantic versions, inverted ranges, and host versions outside the declared window fail registration. No best-effort fallback is performed.

## Installed-package discovery

`discoverInstalledOfficialOptionalLibraries()` operates from a project root and an explicit active VX version.

By default it examines the project's direct:

- `dependencies`;
- `devDependencies`;
- `optionalDependencies`.

Only installed packages in the `@vx-foundation/` scope are candidates. For each installed candidate, VX reads its `package.json`. Packages without `vx.optionalLibrary` metadata are ignored as normal foundation/package dependencies.

Discovery does **not**:

- scan `src/`;
- enumerate `.tsx`, `.jsx`, `.vue`, `.svelte`, or any other application source extension;
- activate an integration because a file exists;
- execute the optional package's JavaScript;
- import its adapter;
- install packages automatically.

This is the key Phase 2 architectural rule: **installation plus valid metadata creates eligibility; source files do not.**

## Explicit load

`loadInstalledOfficialOptionalLibrary(root, packageName, hostVXVersion)` validates one explicitly named package.

If it is not installed, VX fails with `VX_OPTIONAL_LIBRARY_NOT_INSTALLED`. It does not attempt an implicit package-manager operation.

This API is useful for later configuration/CLI flows that already know which optional capability the user selected.

## Registry API

The registry is exported from:

```text
@vx-foundation/interop/optional-library-registry
@vx-foundation/core/optional-library-registry
```

The core-facing surface includes:

- `OfficialOptionalLibraryRegistry`;
- `OfficialOptionalLibraryRegistryError`;
- `discoverInstalledOfficialOptionalLibraries()`;
- `loadInstalledOfficialOptionalLibrary()`;
- `hasOfficialOptionalLibraryMetadata()`;
- `validateOfficialOptionalLibraryPackageManifest()`;
- `OFFICIAL_OPTIONAL_LIBRARY_METADATA_SCHEMA_VERSION`;
- `OFFICIAL_OPTIONAL_LIBRARY_AUTHORITY`.

Registered descriptors and their metadata are immutable.

## Duplicate registration

A registry cannot contain two descriptors with the same optional-library identity. A duplicate registration fails with `VX_OPTIONAL_LIBRARY_DUPLICATE`.

This prevents two installed package instances from silently competing for one official identity.

## External-framework adapter metadata

For `kind: "external-framework"`, registration additionally requires:

```json
{
  "adapter": {
    "abiVersion": 1,
    "entrypoint": "./adapter"
  }
}
```

`abiVersion` must equal the Phase 1 `EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION`. The entrypoint must be a safe package export subpath and must actually be present in the package `exports` map.

Phase 2 validates only the package handshake. Actual adapter definition validation remains owned by the Phase 1 ABI when the adapter is loaded in a later phase.

## No framework exclusivity yet

Phase 2 intentionally allows the registry to contain more than one `external-framework` descriptor.

That is **not** the final application policy. It prevents Phase 2 from smuggling Phase 3 behavior into the registry.

Phase 3 will turn the set of discovered eligible libraries into one legal application state and will reject multiple external-framework integrations with `VX_EXTERNAL_FRAMEWORK_CONFLICT`.

## No source-extension autodetection

The registry implementation has a dedicated neutrality gate. It may know the generic string `external-framework`, but it must not contain concrete framework names or source-directory scanning logic.

The Phase 2 release gate rejects regressions that add concrete framework identities or file-tree discovery to `packages/interop/src/optional-library-registry.ts`.

Later compiler and bundler phases will consult registered adapter ownership. They will not reconstruct the old behavior by scanning extensions in the registry.

## Phase 2 diagnostics

The governed Phase 2 diagnostics are:

- `VX_OPTIONAL_LIBRARY_MANIFEST_INVALID`;
- `VX_OPTIONAL_LIBRARY_METADATA_MISSING`;
- `VX_OPTIONAL_LIBRARY_METADATA_SCHEMA_UNSUPPORTED`;
- `VX_OPTIONAL_LIBRARY_AUTHORITY_INVALID`;
- `VX_OPTIONAL_LIBRARY_IDENTITY_INVALID`;
- `VX_OPTIONAL_LIBRARY_IDENTITY_MISMATCH`;
- `VX_OPTIONAL_LIBRARY_PACKAGE_VERSION_INVALID`;
- `VX_OPTIONAL_LIBRARY_HOST_VERSION_INVALID`;
- `VX_OPTIONAL_LIBRARY_KIND_INVALID`;
- `VX_OPTIONAL_LIBRARY_COMPATIBILITY_INVALID`;
- `VX_OPTIONAL_LIBRARY_VERSION_INCOMPATIBLE`;
- `VX_OPTIONAL_LIBRARY_ADAPTER_METADATA_INVALID`;
- `VX_OPTIONAL_LIBRARY_ADAPTER_ABI_MISMATCH`;
- `VX_OPTIONAL_LIBRARY_ADAPTER_EXPORT_MISSING`;
- `VX_OPTIONAL_LIBRARY_DUPLICATE`;
- `VX_OPTIONAL_LIBRARY_NOT_INSTALLED`;
- `VX_OPTIONAL_LIBRARY_PROJECT_ROOT_INVALID`.

The release/audit layer additionally uses `VX_OPTIONAL_LIBRARY_REGISTRY_RELEASE_CONTRACT_MISSING`, `VX_OPTIONAL_LIBRARY_REGISTRY_AUTODETECTION_FORBIDDEN`, and `VX_OPTIONAL_LIBRARY_REGISTRY_TEST_FAILURE`.

## DevTools applicability

Phase 2 has no runtime-selected external framework and therefore does not add an `External Framework` DevTools panel yet.

The registry now provides the neutral package identity/version/kind data that later phases can expose through a common DevTools protocol. Runtime selection, island counts, hydration state and adapter diagnostics are Phase 14 responsibilities.

## Example

The canonical package metadata example is:

```text
quality/official-optional-libraries/examples/phase2-package-metadata.json
```

It intentionally uses a neutral example package name rather than one of the concrete external frameworks.

## What Phase 2 intentionally does not do

Phase 2 does not:

- enforce one external framework per application;
- create the three concrete external-framework libraries;
- route compiler source ownership through the registry;
- route bundler plugins/toolchains through the registry;
- remove legacy compiler/bundler autodetection;
- alter Router, Forms, Render Fabric, server or runtime sovereignty;
- migrate existing projects;
- implement the final adapter sandbox/isolation model;
- promise that the future one-command external-framework packages are already available.

Those boundaries keep the phase reviewable and prevent partially migrated behavior from being mistaken for the final architecture.

## Release gate

Phase 2 is gated by:

```bash
pnpm test:optional-libraries:phase2
pnpm verify:optional-libraries:phase2
```

`verify:optional-libraries:phase2` verifies:

- metadata schema and authority;
- PWA's real optional-library metadata;
- package exports for the registry;
- fail-closed compatibility and adapter metadata rules;
- absence of concrete framework names/source-tree scanning in the registry;
- required implementation/tests/docs/apps/docs/examples/diagnostics evidence;
- inclusion in `verify:conformance` and `release:stable:check`;
- the Phase 2 behavior test suite.

## Next phase

Phase 3 will implement **external-framework exclusivity**. Discovery may find multiple eligible packages, but the project state resolver will permit only `Pure VX` or one active external-framework integration and will emit `VX_EXTERNAL_FRAMEWORK_CONFLICT` when that invariant is violated.
