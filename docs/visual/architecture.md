# Visual architecture

Visual begins in the VX language, is validated by the compiler, lowered into target-neutral Visual IR, and finally emitted as CSS plus narrowly-scoped runtime operations for reactive values.

```text
.vx source
   │
   ├─ widget tree
   ├─ role uses
   └─ role declarations
          │
          ▼
Language parser
          │
          ▼
Visual validation
          │
          ├─ role invariants
          ├─ property vocabulary
          ├─ token/asset contracts
          └─ conditions
          │
          ▼
VisualProgramIR
          │
          ├─ static properties ─────────► scoped CSS
          └─ reactive properties ───────► runtime effects / SSR inline style
                                           │
                                           ▼
                                    browser / SSR / static
```

## Compiler-owned intent

Roles do not create runtime components or lifecycle. A built-in role such as `@grid` or `@card` is materialized by the compiler and lowered away. Generated DOM receives deterministic classes plus diagnostic markers such as `data-vx-layout` and `data-vx-role` where applicable.

## Visual IR

The public `VisualProgramIR` contains a deterministic `scopeId`, resolved nodes, `cssText`, used role names, optional style chunks, accessibility information, direction/writing-mode/density fields, and optional keyframe blocks.

Each resolved property retains its VX property name, CSS target, source role, static/dynamic mode, expression, and—when applicable—design-token or verified asset provenance.

## Static versus dynamic lowering

A property is considered dynamic when its expression references a node in the component reactive graph. Static properties go into generated CSS. Dynamic properties are not duplicated into that CSS; the client installs an effect that calls `setVisualProperty`, while SSR writes the current value into the element style map.

Conditions currently reject dynamic properties. This prevents a state rule from combining a compile-time selector/media contract with reactive inline values whose ownership would be ambiguous.

## CSS ownership

Compiler CSS is exposed to Vite as virtual CSS modules. During development a route graph can also be represented by `virtual:vx-dev-styles.css`. Production builds emit static CSS assets. The framework foundation stylesheet, configured `styles.files`, and compiled Visual CSS are all delivered as stylesheet assets rather than client-side `<style>` injection by generated components.
