# Rendering diagnostics and DevTools

Rendering diagnostics exist at several layers and feed the integrated development-only VX DevTools experience described in [Runtime DevTools](../runtime/devtools.md).

## Hydration

`HydrationDiagnostic` reports missing/mismatched nodes, external mutations, unclaimed nodes, and boundary recovery with source/path context.

During `vx dev`, the generated browser entry also measures application startup/hydration and island hydration with `performance.now()`. Those measurements are sent through the observational DevTools bridge only from the HMR development branch.

The Hydration inspector correlates those timings with the compiler/runtime hydration mode, interactive components, serialized islands, and external island module IDs.

## DOM, Visual, CSS, and source mapping

Compiler-owned `data-vx-source` markers are component-qualified and emitted consistently by client and SSR code generation. DevTools uses them to connect the live DOM to `.vx` file spans. For the selected DOM node the inspector also shows Visual roles/state, computed `--vx-*` tokens, and matching VX CSS rules exposed through the browser CSSOM.

This is an observational mapping. DevTools does not mutate application styling to perform inspection and does not bypass browser restrictions on inaccessible cross-origin stylesheets.

## Router and Render Fabric

`ServerApplication` exposes:

```text
renderDiagnosticsSnapshot()
renderDiagnosticsSummary()
clearRenderDiagnostics()
renderInspectorSnapshot()
renderDependencySnapshot()
```

Render Fabric events cover route cache, fragment cache, navigation payload cache, leases, invalidation, dependency binding, platform purge, background revalidation, errors, and streamed fragment deferral.

Cache keys are represented in diagnostics through a privacy-safe fingerprint rather than retained as clear request-sensitive strings.

The DevTools Data tab combines recent Render Fabric observations with managed query/action entities, route cache policy, tags, and vary dimensions.

## Development endpoints

`vx dev` exposes two same-origin tooling endpoints:

```text
/_vx/devtools/manifest
/_vx/devtools/render-fabric
```

The manifest endpoint is owned by the Vite development plugin and contains project-relative component/route/source metadata for the visual inspector. Render Fabric owns the second bounded server snapshot endpoint.

Neither endpoint is a general filesystem API. Production applications do not receive the browser DevTools manifest endpoint, and Render Fabric DevTools remains disabled unless development tooling explicitly enables it.

## Problems and HMR

Compiler diagnostics are transported with their diagnostic code and source location. HMR publishes build state and compatibility information. Runtime exceptions and rejected promises are normalized into the same Problems surface rather than requiring a separate overlay implementation.
