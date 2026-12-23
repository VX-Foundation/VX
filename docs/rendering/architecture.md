# Rendering architecture

VX compiles every `.vx` component project into separate client and server artifacts. Routing decides which artifact participates in the initial request and how the browser takes ownership afterward.

## Compiler products

The compiler emits:

- client component factories using DOM/hydration helpers;
- server `renderComponent()` functions;
- component metadata including `__vxComponent.id` and `interactive`;
- Visual CSS and virtual stylesheet modules;
- an optional compiler Render Dependency Manifest for fragment/query relationships.

The client emitter uses source markers such as `data-vx-source` and `vx:*` comments so a hydration registry can claim existing server DOM rather than blindly remounting it.

The server emitter produces escaped HTML through `renderText()`, `renderElement()`, structural markers, component boundaries, optional islands, optional fragment cache boundaries, and request-scoped query/form state.

## Runtime layers

```text
@vx-foundation/compiler
        ↓
@vx-foundation/router
        ↓
@vx-foundation/runtime/server
        ↓
HTML / stream / hydration state
        ↓
@vx-foundation/runtime/client
        ↓
Browser ownership
```

The router owns route matching, loaders/middleware, render policy, metadata, route cache, static entry selection, and navigation. The runtime owns DOM hydration, islands, serialization, server document construction, request-scoped rendering, query state, and fragment rendering primitives.

## Render Policy V2 bridge

`normalizeRoutePolicyV2()` translates the current route contract into orthogonal fields:

```text
execution        client | server
materialization  request | build
 delivery         blocking | stream
hydration        full | islands | none
preload          none | intent | visible | eager
cache            RouteCachePolicy
```

This is the internal migration path toward a rendering model where execution, build materialization, delivery, hydration, and reuse are not overloaded into one flag.
