# CSS and style delivery

VX styling reaches the browser through three sources:

```text
foundation CSS
+ configured styles.files
+ compiler-generated Visual CSS
```

The browser entry imports the foundation stylesheet and each configured static stylesheet. `.vx` compilation exposes Visual CSS through virtual CSS modules.

## Production strategy

The browser Vite build currently uses:

```text
cssCodeSplit: false
```

so application CSS is emitted as a consolidated asset. The browser manifest identifies CSS in the static entry graph and the asset pipeline records it for document/resource-hint use.

This strategy is specifically intended to keep SSR/static output correctly styled even when a route has `hydration: none` and never loads a route-specific client module.

## Static styles

Configured `styles.files` must resolve to regular, non-symlink files inside the project root. They are module inputs, not files copied from `public/`.

For authoring Visual syntax, compiled Visual modules, reactive style limits, and CSS escape hatches, use the Visual manual.
