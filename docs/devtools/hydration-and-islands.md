# Hydration and islands inspection

The Hydration inspector combines serialized hydration state, route policy, compiler manifest data, DOM SSR markers, and development-only timing metrics.

## Hydration mode

`inspectHydration()` determines mode from the serialized VX state when present and otherwise falls back to the matched route manifest. If neither is available it reports `unknown`.

It also reads the `#vx-app` SSR route marker when present.

## Islands

Hydration islands are read from serialized VX hydration state. Each island remains a bounded record rather than being executed by DevTools.

An island is classified as **external** when its `moduleId` is a string that does not match a component ID in the development component manifest.

This makes external-island inspection explicit instead of silently assuming every island is compiler-owned by the current VX graph.

## Interactive component estimate

The manifest marks components as interactive. DevTools reports:

- number of interactive components;
- sum of their development `sourceBytes`.

That byte count is an **interactive development source estimate**, not a measured hydration duration and not a final production chunk size.

## Measured timings

The development browser entry emits real `performance.now()` measurements named:

```text
hydration.startup
hydration.islands
```

The Hydration tab displays the latest metric when available.

These values are expressed in milliseconds and represent development measurements. They are not emitted by the production browser entry.

## Diagnosing hydration

A practical sequence is:

1. confirm route hydration policy in **Route**;
2. confirm serialized/runtime mode in **Hydration**;
3. inspect startup and island timings;
4. inspect external island records when present;
5. use **Visual** to map an affected DOM node back to `.vx` source;
6. use **Problems** for structured hydration diagnostics emitted by the runtime/compiler path.


## External framework islands

React, Vue, and Svelte `External` boundaries are registered as `kind: interop` development components with explicit framework/native-toolchain ownership. The Hydration inspector classifies them through manifest/runtime metadata rather than assuming every unknown module ID is external. Runtime measurements use `hydration.external-island`. Native framework source HMR remains owned by its Vite plugin while VX reports the event to DevTools.
