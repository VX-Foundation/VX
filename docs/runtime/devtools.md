# VX DevTools

> The complete framework-wide DevTools manual lives in [`docs/devtools/README.md`](../devtools/README.md). This Runtime chapter focuses on how the integrated inspector observes runtime, rendering, and browser state.

VX DevTools is the development-only visual inspector installed automatically by `vx dev`. Package-manager scripts such as `npm run dev`, `pnpm dev`, `yarn dev`, and `bun run dev` get the same experience when their `dev` script invokes `vx dev`.

The browser experience has two surfaces backed by one protocol:

- a compact floating VX status pill for build state and problem count;
- an integrated inspector panel for application structure, runtime state, rendering, Visual data, accessibility, and build participation.

The overlay is mounted in a Shadow DOM so application styles do not style DevTools and DevTools styles do not leak into the application. It is imported from the generated browser entry only behind the Vite `import.meta.hot` development branch. Production builds do not install the bridge, overlay, overlay stylesheet, manifest endpoint, or HMR listeners.

## Open and close

Click the floating VX pill or press `Ctrl/Cmd + Shift + .`. The panel can be closed without disabling the development bridge. The element picker is canceled with `Escape`.

## One observational protocol

VX does not maintain separate debugging models for the browser overlay and runtime instrumentation. `@vx-foundation/devtools` consumes the same sanitized event protocol used by the runtime, HMR, router, Render Fabric, compiler diagnostics, and development manifest.

Current event categories are:

```text
component state derive effect query action cache route hydration island
boundary seo visual accessibility source bundle diagnostic build performance
memory hmr server-payload render-fabric
```

The protocol is observational. Application execution must never depend on DevTools being installed.

## Components

The Components tab exposes both the mounted `.vx` tree and the compiled component graph.

Mounted nodes are discovered through compiler-owned `data-vx-source` / `data-vx-widget` markers. Source identifiers are globally unique across compiled components, so the same mapping works across SSR, client rendering, layouts, and islands.

For each compiled component DevTools can show:

- source file;
- static or interactive status;
- component dependencies;
- development source and generated Visual CSS byte counts;
- source-map entries from mounted DOM nodes back to the `.vx` span;
- the reason the component participates in the application graph, such as route page, inherited layout, route boundary, parent import, interactive behavior, or fragment-cache ownership.

The byte values in this tab are development graph measurements. They are not presented as compressed production-chunk sizes.

## Reactivity

The Reactivity tab consumes runtime registrations for `state`, `derive`, and `effect` nodes.

Derived values and effects publish the dependency IDs captured by the actual reactive subscription pass. DevTools therefore shows runtime-observed relationships such as:

```text
state:1 + state:2 -> derive:3
```

rather than inferring dependencies from source text.

Values are sanitized before entering the bridge. Functions and DOM nodes are represented descriptively, collections are bounded, deep payloads are truncated, and secret-like keys are redacted.

## Queries, actions, cache, and tags

The Data tab combines active managed-data entities with route and Render Fabric observations.

Queries expose their canonical key/hash, policy, enabled state, and tags as they become available. Actions use the same runtime entity lifecycle. Route cache policy, cache tags, vary dimensions, and recent Render Fabric cache observations are shown from compiler/server-owned metadata rather than reconstructed from network traffic.

## Route and layouts

The Route tab resolves the current pathname against the development route manifest and shows:

- current route and route name;
- page module;
- inherited layout chain;
- loading/error/not-found boundaries;
- rendering mode;
- hydration mode;
- streaming and preload policy;
- declared route queries and actions;
- route metadata.

The Router also emits the currently active route through the DevTools protocol after adoption and navigation.

## Resolved SEO

The SEO tab reads the document that the user agent actually received after SSR/navigation and reports resolved:

- title;
- description;
- robots directive;
- canonical URL;
- document language;
- Open Graph metadata;
- Twitter metadata.

The Router additionally emits the resolved SEO record through the bridge. The inspector intentionally distinguishes the resolved document from the route's declared metadata.

## Hydration and islands

The Hydration tab reads compiler/runtime hydration state and development measurements.

It reports:

- hydration mode;
- SSR route marker;
- measured application startup/hydration time;
- measured island hydration time when island mode is active;
- interactive component count;
- development source-byte estimate for interactive components;
- hydration islands;
- external islands whose module IDs are not owned by the compiled VX manifest.

Timing values come from `performance.now()` measurements made by the development browser entry and are emitted only through the HMR development branch.

## Visual, DOM, CSS, tokens, and `.vx` source

The Visual tab contains an element picker. Picking a VX-managed DOM node highlights its actual viewport bounds without adding styles to the application document.

For the selected node DevTools correlates:

```text
DOM node
  -> widget marker / Visual roles / state
  -> globally unique VX source ID
  -> .vx file + source span
  -> matching VX CSS rules
  -> computed --vx-* Visual/design-token values
```

Matched CSS rules are read from accessible browser stylesheets. Cross-origin stylesheets that the browser refuses to expose through CSSOM are skipped rather than bypassing browser security.

## Accessibility

The A11y tab runs a bounded development quick audit over the mounted document and maps issues back to `.vx` source where compiler markers are available.

The built-in checks currently cover high-signal issues such as missing image alternative text, unnamed buttons/links, unlabeled form controls, and duplicate IDs. This is a development aid, not a replacement for complete WCAG testing, assistive-technology testing, or the compiler's source-provable accessibility diagnostics.

## Bundle participation

The Bundle tab explains why a `.vx` component participates in the current application/build graph. Reasons come from route roots, inherited layouts and boundaries, component dependencies, interactivity, and fragment-cache ownership.

The tab also reports development source + generated CSS sizes. Exact compressed production chunks remain the responsibility of the production bundle-analysis artifact; DevTools does not pretend a development module size is a final transfer size.

## PWA

The PWA tab observes the framework-owned Service Worker, Manifest, precache/runtime/page caches, network/update state, managed storage, Push/Notifications/Background capability state, and recent P10 diagnostics. Its **Why cached?** selector traces a managed resource back to the real cache policy, revision, last update, and source such as `VX Router route /products`. The inspector is read-only: it does not register/update the worker, create cache entries, request permission, or change Push subscriptions.

## Problems, HMR, and the floating indicator

Compiler warnings/errors, HMR compatibility events, build state, runtime exceptions, rejected promises, and quick-audit accessibility issues feed the Problems experience.

The floating indicator remains compact:

- `ready` when the current development graph is healthy;
- `building` while an HMR compile is active;
- an error count when build/runtime problems exist.

HMR diagnostics and the compiler's structured diagnostic code, file, line, and column are preserved instead of being flattened into console strings.

## Development manifest

`vitePluginVX()` exposes a same-origin, no-store endpoint only while the Vite development server is active:

```text
/_vx/devtools/manifest
```

It contains project-relative paths, route/component graph metadata, source-map locations, cache/query metadata, and development size information. Absolute project-root paths are not published through the manifest.

Render Fabric keeps its separate development inspector endpoint because its snapshots are server-owned and bounded independently.

## Security and privacy

DevTools follows these rules:

1. development-only installation;
2. Shadow DOM UI isolation;
3. same-origin development endpoints;
4. bounded/redacted event payloads;
5. no arbitrary filesystem/browser-to-server inspection API;
6. no application execution dependency on tooling;
7. browser/CSSOM security boundaries are respected;
8. project-relative paths are preferred over absolute host paths;
9. production bundles must not mount `#vx-devtools-root` or install the bridge/HMR overlay client.

`emitDevtoolsEvent()` remains a no-op when no compatible bridge is installed. `devtoolsRegistration()` provides register/remove lifecycle helpers and `measureDevtools()` emits performance or memory measurements.
