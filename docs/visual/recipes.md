# Visual recipes

## Reusable compiled card stylesheet

```vx
// src/styles/cards.visual.vx
#view
export @productCard uses @card {
  gap: md
  border: subtle
  when hover { elevation: md }
}
#end view
```

```vx
#script
  import { productCard } from '../../styles/cards.visual.vx'
#end script
#view
  View @grid(min: 18rem, gap: lg) {
    View @productCard { Text("A") }
    View @productCard { Text("B") }
  }

  @productCard {
    gap: md
    border: subtle
  }
#end view
```

## Global fonts plus Visual components

```css
/* src/styles/fonts.css */
@font-face {
  font-family: "Acme Sans";
  src: url("/fonts/acme.woff2") format("woff2");
  font-display: swap;
}
```

```ts
export default defineConfig({
  styles: { mode: 'static', files: ['src/styles/fonts.css'] }
});
```

Keep component layout/appearance in Visual while using CSS for the global font declaration.

## Responsive card

```vx
@cardLayout uses @card {
  inset: md
  when viewport(min: md) { inset: lg }
  when viewport(min: xl) { maxWidth: 60rem }
}
```

## Container-aware grid

```vx
View @container @catalog {
  // children
}

@catalog {
  display: grid
  columns: 1
  when container(min: md) { columns: 2 }
  when container(min: lg) { columns: 3 }
}
```

## Reactive size

```vx
#script
  state panelWidth = 320
#end script
#view
  View @panel {}
  @panel { width: panelWidth }
#end view
```

The width becomes a dynamic Visual property; static properties in `@panel` remain CSS.
