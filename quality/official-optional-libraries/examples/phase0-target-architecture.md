# Official Optional Libraries — Phase 0 target example

This is an **architecture example**, not a statement that the React, Vue, or Svelte packages already exist in VX 0.2.0. Phase 0 only freezes the current coupling map and the target ownership model.

## Pure VX target

```text
application
  -> VX Foundation
     -> .vx compiler
     -> VX Router
     -> VX runtime/server
     -> Render Fabric
     -> Widgets
     -> neutral External Island Protocol
     -> Optional Library Registry
```

No React, Vue, Svelte, or native toolchain plugin is activated merely because a matching source file exists.

## Optional capability target

```text
npm install @vx-foundation/pwa
npm install @vx-foundation/react
npm install @vx-foundation/vue
npm install @vx-foundation/svelte
```

Only one of the three external-framework adapters is intended to be active in one application. PWA is independent and may coexist with Pure VX or with the selected external-framework adapter.

## Ownership target

```text
VX owns                    Optional adapter owns
------------------------   ---------------------------------
Router                     framework compiler integration
Forms                      framework runtime dependency
Render Fabric              framework-specific HMR bridge
Server/runtime             framework-specific mount/update
External host              native framework hydration calls
serialization boundary     source extension ownership
DevTools base protocol     adapter metadata contribution
```

The target is reached only after later extraction phases pass their individual implementation, test, documentation, example, diagnostic, DevTools and release gates.
