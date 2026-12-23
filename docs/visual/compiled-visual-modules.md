# Compiled Visual modules

A compiled Visual module is VX's reusable native stylesheet unit. It participates in the `.vx` module graph like other VX modules, but its public contract is a set of exported Visual roles rather than a rendered component or headless values.

The common filename convention is `*.visual.vx`. The compiler does not classify the module by filename: a Visual module is a `#view` with no widgets, at least one exported role, and only exported top-level roles.

## Define a Visual module

```vx
// src/styles/cards.visual.vx
#view
export @baseCard uses @card {
  gap: md
}

export @commerceCard uses @baseCard {
  border: subtle
  when hover {
    elevation: md
  }
}
#end view
```

## Import roles into a component

```vx
#script
  import { commerceCard } from '../styles/cards.visual.vx'
#end script

#view
  View @commerceCard {
    Title("Monitor")
    Text("R$ 2.199")
  }

  @commerceCard {
    border: subtle
  }
#end view
```

Named imports are used for Visual-module roles. Default imports remain the component-module contract.

## What a Visual module may contain

A Visual module may export role declarations. It may participate in the normal module graph and use imports needed by the compiler's module resolution.

It must not contain a widget tree. It also must not declare component-facing contracts such as props, outputs, content regions, Visual parts, generics, models, context provide/inject, or forwarding. Those belong in a component module.

## Why it is "compiled"

The module does not ship a standalone runtime stylesheet object. Its exported role declarations are resolved into the consuming component's Visual program. The consumer receives deterministic scoped classes and the final CSS is emitted by the same compiler/bundler pipeline as local Visual.

That means a compiled Visual module behaves more like a **typed styling component contract** than a global CSS file.

## Precedence

When the same semantic role name can be sourced from multiple layers, the resolver order is:

```text
built-in role
   ↓
design-system role
   ↓
imported Visual-module role
   ↓
local role in the consuming component
```

The local declaration wins last. This lets applications refine a shared stylesheet contract without creating global CSS-order dependencies.
