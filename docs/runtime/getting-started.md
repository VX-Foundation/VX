# Getting started with VX Runtime

Most VX applications use the runtime through `.vx` syntax rather than importing low-level functions directly.

## Reactive component

```vx
#script
  state count: Int = 0
  derive doubled: Int = count * 2

  action increment(): Void {
    count = count + 1
  }

  effect counterLog {
    console.log(count)
  }
#end script

#view
  Button("Increment") { click: increment }
  Text("Count: {count}")
  Text("Doubled: {doubled}")
#end view
```

The compiler lowers client state to `state()`, derived values to `derive()`, actions to `createAction()`, and effects to `managedEffect()` or compiler-owned effects for bindings.

## Low-level client API

```ts
import { state, derive, effect } from '@vx-foundation/runtime/client';

const count = state(0);
const doubled = derive(() => count.value * 2);
const log = effect(() => console.log(doubled.value));

count.value += 1;
log.dispose();
```

## Installation for advanced direct use

```bash
npm install @vx-foundation/runtime
# pnpm add @vx-foundation/runtime
# yarn add @vx-foundation/runtime
# bun add @vx-foundation/runtime
```

The package is ESM-only and publishes support for Node.js `>=22.11.0 <23 || >=24.11.0 <25` where its server-compatible entry points are used.
