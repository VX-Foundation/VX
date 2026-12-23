# Static stylesheets

VX also supports ordinary global CSS as a first-class build input. The public `StyleMode` currently has one value: `static`.

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  styles: {
    mode: 'static',
    files: [
      'src/styles/fonts.css',
      'src/styles/global.css'
    ]
  }
});
```

For compatibility, core also accepts a string-array styles input and normalizes it to `{ mode: 'static', files }`, but the object form is the explicit public configuration.

## Path contract

Each entry in `styles.files` is project-relative. Build normalization resolves it against the project root and requires that the resulting path stays inside the root, exists, is not a symbolic link, and is a regular file.

The configuration is not a public-files mechanism. Static CSS remains source input. Public binary/static assets belong under the configured public asset directory.

## When static CSS is appropriate

Use a static stylesheet for intentionally global CSS such as:

- `@font-face` declarations;
- a vendor stylesheet that must remain CSS;
- browser/global rules that are deliberately not component-scoped;
- interoperability with existing CSS during migration;
- standards-level CSS not yet represented by the Visual vocabulary.

Use Visual when styling is part of a VX component/design contract and should receive compiler validation, roles, conditions, token compatibility, source scoping, and diagnostics.

## Delivery

The browser entry imports configured static files. During development, SSR/static documents link them directly as project-relative stylesheet paths. During production they enter Vite's CSS asset pipeline alongside framework and compiled Visual styles.
