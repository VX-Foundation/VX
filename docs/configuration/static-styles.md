# Static/global styles configuration

VX's native component styling language is Visual. `styles` exists for static/global CSS that genuinely belongs outside compiled Visual roles.

```ts
styles: {
  mode: 'static',
  files: [
    'src/styles/fonts.css',
    'src/styles/global.css'
  ]
}
```

## `StyleMode`

The only current mode is:

```text
static
```

Do not document or configure CSS-module/scoped/dynamic modes here; they do not exist in the current `StyleMode` type.

## File safety

During build normalization every configured file is resolved under the project root and must:

- remain inside the root;
- exist;
- be a regular file;
- not be a symbolic link.

## Compatibility shorthand

At the **top-level project configuration** Core also accepts the legacy shorthand:

```ts
styles: ['src/styles/global.css']
```

and normalizes it to `{ mode: 'static', files: [...] }`.

The lower-level bundler `BuildOptions.styles` contract expects a `StyleConfig` object; the array shorthand is a Core project-config compatibility behavior, not a generic bundler API shape.

## Delivery

In development the document receives the foundation stylesheet, configured static files, and compiled Visual CSS. In production styles are emitted/linked as build assets so SSR/static pages do not depend on hydration for styling.
