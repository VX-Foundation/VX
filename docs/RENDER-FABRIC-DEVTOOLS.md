# Render Fabric Inspector

VX exposes Render Fabric diagnostics to development tooling without making the production application expose cache internals.

## Development contract

`vx dev` enables the private same-origin `/_vx/devtools/render-fabric` endpoint. Production server applications keep the endpoint disabled unless tooling explicitly opts in.

The endpoint returns a bounded diagnostics summary, new events since an optional sequence cursor, the structural render dependency graph, and optional adapter capability explanations. Responses are `no-store` and include only stable cache-key fingerprints; raw render-cache keys are never transported.

The browser runtime installs the VX DevTools bridge only during Vite HMR. `@vx-foundation/devtools` polls the inspector endpoint and forwards snapshots into the `render-fabric` DevTools category. A missing or disabled endpoint stops polling quietly.

## Runtime APIs

Server applications expose `renderInspectorSnapshot(sinceSequence?)` for tests and custom development tools. Existing `renderDiagnosticsSnapshot()` and `renderDiagnosticsSummary()` remain the lower-level observability APIs.

## Safety

The inspector is not an administrative API. It cannot mutate cache state, invalidate entries, execute actions, or reveal raw cache keys. Observer and DevTools failures are isolated from request execution.
