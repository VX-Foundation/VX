# JavaScript and TypeScript Interoperability

The `.vx` component graph is not an arbitrary JS/TS module graph. Native component resolution accepts `.vx` modules and VX package entries. React, Vue, and Svelte source can participate only through the explicit external-island contract defined below; those files never become native VX component modules.

## External framework source recognition

A static default import from an explicit local or configured TypeScript path-alias source ending in one of these extensions creates an external-component handle:

- `.tsx` or `.jsx` → React;
- `.vue` → Vue;
- `.svelte` → Svelte.

The external source path MUST canonicalize to a regular file inside the component/module boundary. Named imports from such source are not part of the external-component contract. Extensionless inference and arbitrary bare-package external-component imports are not defined by this specification version.

The external source MUST NOT be parsed, analyzed, or lowered as `.vx`. Its native framework toolchain owns compilation and framework-specific CSS.

## `External` boundary

An external-component handle MUST NOT be invoked as a native VX widget. It MUST be supplied to the compiler-known `External` widget through its `component` property.

The boundary owns:

- a VX host node;
- Visual roles applied to that host;
- optional VX fallback content;
- props serialization;
- external event bridging;
- island scheduling;
- server island registration;
- client cleanup and lifecycle disposal;
- source/revision identity and development-tooling metadata.

Visual MUST NOT implicitly cross from the VX host into the React/Vue/Svelte-owned subtree.

## Serializable props

`External.props` crosses a deterministic data boundary. The runtime accepts plain objects composed of `null`, strings, booleans, finite numbers, arrays, and plain nested objects. Functions, `undefined`, symbols, bigint values, non-finite numbers, class instances, DOM objects, cycles, and reserved prototype keys are rejected. Implementations MUST enforce bounded depth/cardinality so untrusted input cannot create unbounded serialization work.

Functions and runtime object handles MUST NOT be smuggled through the props object.

## External events

External output events are a separate callback bridge. A VX binding such as `selected => handler($event)` is exposed to the external adapter as the conventional callback prop `onSelected`. A serialized prop with the same generated callback name is a conflict and MUST fail rather than silently override either side.

`client: "none"` disables the external runtime; therefore event bindings on that boundary are invalid.

## Client strategies

The defined external island strategies are `load`, `lazy`, `idle`, `visible`, `interaction`, and `none`.

- `none` leaves the VX host/fallback static.
- Every other strategy schedules framework activation through the VX runtime.
- Dynamic strategy values are validated again at runtime.

An active external island contributes client interactivity to the render manifest even if the surrounding `.vx` module has no state or native event handlers.

## Server boundary

VX server code MUST NOT import or execute local React, Vue, or Svelte source merely because an external island is present. Server lowering emits the VX host/fallback and island registration metadata. Native framework runtime/toolchain code is resolved by the browser build/dev path.

This specification does not define arbitrary unified multi-framework SSR trees or mixed router ownership. VX Router remains the application router.

## Reachability and build graph

Only external components reachable from route-owned VX component graphs participate in automatic toolchain discovery. Unreferenced framework files MUST NOT activate a framework toolchain merely because they exist under `src/`.

The browser build/dev server may load the matching native Vite plugin from the application project. VX MUST NOT silently download or embed React, Vue, Svelte, or their compilers. External source content participates in deterministic VX revision invalidation even though native compilation remains toolchain-owned.

HMR for `.tsx`, `.jsx`, `.vue`, and `.svelte` source remains owned by the matching native framework plugin; the VX Vite hook MUST NOT filter those modules out of native HMR processing.

## TypeScript analysis inside `.vx`

The compiler uses TypeScript internally for expression analysis and can create a real virtual `ts.Program` for `#script`/`#meta`. TypeScript `baseUrl`/`paths` aliases are reused when they resolve to safe VX modules or explicit supported external-framework sources.

Server/client partition checks prevent known server globals, environment secrets, and host-only modules from entering client expressions. Runtime/interop packages may expose JavaScript APIs through their own documented contracts; such APIs are not automatically part of the `.vx` component resolver.
