# VX DevTools

VX DevTools is the integrated, development-only observability and inspection experience of the VX framework. It combines the floating development indicator, the visual inspector panel, runtime instrumentation, compiler-owned source mapping, route/build manifests, Render Fabric observations, and structured diagnostics behind one protocol.

It is installed automatically by `vx dev`. Applications do not add a DevTools widget, import the overlay, or mount debugging UI themselves.

## What the developer gets

When a project runs through `vx dev`, VX provides:

- a compact floating status indicator for ready/building/error state;
- an integrated Shadow DOM panel;
- the mounted `.vx` component tree and compiled component graph;
- runtime-observed `state`, `derive`, and `effect` dependencies;
- active queries/actions plus keys, tags, policies, cache context, and Render Fabric observations;
- current route, inherited layouts, route boundaries, rendering, hydration, streaming, and preload policy;
- resolved SEO from the live document;
- measured startup/hydration and island hydration timings;
- internal and external island inspection;
- a dedicated External Framework inspector for active integration metadata, server-only/lazy/hydrated/mounted island states, hydration cost, and adapter diagnostics;
- DOM → Visual role/token/CSS → `.vx` source correlation;
- a bounded accessibility quick audit with source mapping;
- explanations for why a component participates in the application/build graph;
- compiler, HMR, build, runtime exception, rejected-promise, and accessibility problems;
- live PWA Service Worker/manifest/cache/storage/capability inspection with per-resource **Why cached?** provenance.

The public package behind this experience is `@vx-foundation/devtools`, but normal applications should treat DevTools as framework-owned development infrastructure rather than an application dependency they mount manually.

## Development activation

These commands provide the same browser experience when the project `dev` script ultimately invokes `vx dev`:

```bash
vx dev
npm run dev
pnpm dev
yarn dev
bun run dev
```

The package manager is not what enables DevTools. The `vx dev` development pipeline is.

## Production boundary

VX does not rely only on runtime checks or tree shaking to remove DevTools. The generated browser entry includes the DevTools setup only when Vite is running the `serve` command. A production `vx build` browser entry does not contain the DevTools package import, bridge setup, floating overlay, development manifest client, HMR DevTools listeners, or development hydration measurements.

DevTools is observational: application behavior must remain correct when no DevTools bridge exists.

## Interface areas

The integrated panel currently exposes:

```text
Overview
Components
Reactivity
Data
Route
SEO
Hydration
External Framework
Visual
A11y
Bundle
PWA
Problems
```

The floating indicator and every tab consume the same sanitized observation model rather than inventing separate debugging state.

## Recommended reading order

1. **Getting started** — run the development server, open the panel, use the picker, and understand refresh behavior.
2. **Architecture and protocol** — understand the bridge, event categories, store, development manifest, and Render Fabric channel.
3. **Floating HUD and panel** — UI lifecycle, status semantics, keyboard controls, and Shadow DOM isolation.
4. **Components and source mapping** — mounted DOM tree, compiler manifest, `.vx` spans, and inclusion reasons.
5. **Reactivity and data** — state/derive/effect dependency capture, queries/actions, tags, and cache observations.
6. **Route, SEO, and rendering** — current route, layouts, boundaries, rendering policies, and resolved document metadata.
7. **Hydration and islands** — measured startup cost, island cost, interactive source estimates, and external islands.
8. **External Framework inspection** — active integration metadata, normalized island states, boundary hydration cost, and adapter diagnostics.
9. **Visual inspector** — DOM selection, roles, state, matching CSS, resolved `--vx-*` tokens, and `.vx` source.
10. **Accessibility** — built-in quick audit and its deliberate limits.
11. **Bundle participation** — why code is in the graph and what the development size values do and do not mean.
12. **Problems and HMR** — structured diagnostics, runtime failures, rejected promises, and build state.
13. **PWA inspection and cache provenance** — Service Worker state, manifest metadata, cache/storage accounting, capability state, and `Why cached?`.
14. **Security and production isolation** — redaction, bounded payloads, endpoint boundaries, and zero-production installation.
15. **Public API and tooling integration** — protocol types, bridge/store/transport APIs, inspector helpers, overlay lifecycle, and Render Fabric connection.
16. **Troubleshooting and fidelity** — common failure modes and the source files/gates that define documentation truth.

## Framework ownership

DevTools spans multiple VX subsystems without moving their ownership boundaries:

```text
Compiler / Router / Runtime / Query / Render Fabric / PWA / HMR
                         │
                         ▼
                VX DevTools protocol
                         │
                 DevtoolsBridge/Store
                         │
            ┌────────────┴────────────┐
            ▼                         ▼
      floating indicator       visual inspector
```

The compiler still owns source identity and generated source metadata. Runtime still owns reactive/data execution. Router still owns current-route and resolved-navigation behavior. Render Fabric still owns server cache diagnostics. The PWA package/Service Worker still owns cache and lifecycle state. DevTools observes those systems through explicit read-only contracts.
