# DevTools troubleshooting and documentation fidelity

This chapter records common limits and the source-of-truth files that keep the DevTools documentation aligned with implementation.

## “The floating indicator did not appear”

Confirm that the running development command ultimately invokes `vx dev`. DevTools browser setup is generated for Vite `serve`; it is deliberately absent from production `build` entries.

Also check browser/runtime errors that might prevent the generated application browser entry from starting.

## “The panel works but Components/Route data is empty”

The overlay can operate with bridge-only runtime observations when the development manifest cannot be fetched. Confirm that:

```text
/_vx/devtools/manifest
```

is reachable from the same development origin and returns a version-1 application manifest.

## “The selected element has no `.vx` source”

Only nodes with a compiler-owned source marker that exists in the current development manifest can map back to `.vx` source. Third-party DOM, browser extension DOM, manually injected DOM, or stale nodes after replacement may not map.

Refresh the panel after HMR if the browser currently contains nodes from an older graph.

## “Some CSS is missing from the Visual inspector”

The browser can refuse CSSOM access to cross-origin stylesheets. VX skips inaccessible sheets and does not bypass that security boundary.

The Visual panel also focuses its display on VX-specific matching rules/tokens rather than trying to reproduce the browser's complete Styles panel.

## “Hydration cost shows no measurement”

Timing metrics are development browser-entry measurements. Island timing may be absent when island hydration is not active or was not measured in the current lifecycle.

The interactive source-byte value is not a timing substitute.

## “Bundle says a component is large, but production output differs”

DevTools reports development `sourceBytes + cssBytes`. Production minification, chunking, compression, deduplication, caching, and transport behavior are intentionally outside that number.

## “A11y reports no problems, so is the page compliant?”

No. The built-in audit checks a bounded set of high-signal issues. Use compiler diagnostics plus dedicated accessibility tests and assistive-technology testing for release decisions.

## Sources of truth

The primary implementation sources are:

```text
packages/devtools/src/protocol.ts
packages/devtools/src/bridge.ts
packages/devtools/src/store.ts
packages/devtools/src/transport.ts
packages/devtools/src/inspector.ts
packages/devtools/src/overlay.ts
packages/devtools/src/render-fabric.ts
packages/runtime/src/devtools.ts
packages/runtime/src/state.ts
packages/runtime/src/query/resource.ts
packages/router/src/runtime/client.ts
packages/bundler/src/plugin.ts
packages/compiler/src/codegen/dom-emitter.ts
packages/compiler/src/codegen/server.ts
```

The development manifest implementation and production-isolation logic live in the bundler plugin. Source identity is compiler-owned. Runtime instrumentation owns the reactive/data observations it emits. Router owns current-route/SEO observations.

## Fidelity gates

The repository uses `verify:devtools` for structural implementation checks and a dedicated DevTools documentation verifier for canonical-manual/app-route parity and source-truth assertions.

Documentation should be updated whenever the public tab set, protocol categories, manifest shape, inspector checks, bridge sanitization rules, activation model, or production isolation changes.

## PWA tab says not registered

This is expected during a normal `vx dev` session because the development browser entry does not register the production Service Worker just to populate DevTools. Inspect a PWA build/preview or installed application when live Service Worker/cache state is required. Do not change the development registration policy merely to make the panel show `activated`.

## `Why cached?` does not list a resource

The selector intentionally lists only bounded VX-managed resources returned by the active worker. A network response that was never persisted, a cache owned by another library/scope, an entry whose P10 metadata failed integrity validation, or entries beyond the bounded inspector limit do not receive invented provenance. Check `truncatedResources` and recent P10 diagnostics before assuming a cache-policy bug.

## Storage totals differ from browser storage tools

`managedBytes` covers resources the VX worker can attribute to its managed caches. `navigator.storage.estimate()` is origin-wide and can include IndexedDB, unrelated Cache Storage, and other browser-managed data. The two values have intentionally different ownership boundaries.
