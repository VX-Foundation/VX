# Getting started with Visual

A generated VX application can be styled without installing a styling package. Visual is part of the language/compiler path already used by `.vx` components.

## 1. Attach a built-in role

```vx
#view
  View @column {
    Title("Account") @title
    Text("Manage your profile") @muted
  }
#end view
```

`@column` is structural. `@title` and `@muted` are semantic.

## 2. Create a local role

```vx
#view
  View @profileCard {
    Title("Profile")
    Text("Fabyanno")
  }

  @profileCard uses @card {
    gap: md
    maxWidth: 40rem
  }
#end view
```

A local role is semantic. It can compose semantic roles such as `@card`; it cannot redefine or hide a compiler-owned structural role such as `@grid`.

## 3. Add responsive/state behavior

```vx
@profileCard uses @card {
  inset: md

  when hover {
    elevation: md
  }

  when viewport(min: lg) {
    inset: xl
  }
}
```

## 4. Move reusable styles to a compiled Visual module

```vx
// src/styles/cards.visual.vx
#view
export @productCard uses @card {
  gap: md
  corner: xl
}
#end view
```

Then consume it by named import:

```vx
#script
  import { productCard } from '../../styles/cards.visual.vx'
#end script

#view
  View @productCard {
    Text("Reusable styling")
  }

  @productCard {
    gap: md
    corner: xl
  }
#end view
```

## 5. Add a traditional global stylesheet only when it is the right tool

```ts
// vx.config.ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  styles: {
    mode: 'static',
    files: ['src/styles/global.css']
  }
});
```

Use Visual for component/application intent. Use static CSS when the requirement is intentionally global or outside Visual's typed vocabulary.
