# Library builds

A library build is selected with:

```ts
build: {
  targets: ['library'],
  library: {
    entry: 'src/index.ts',
    formats: ['es'],
    external: []
  }
}
```

`library` cannot be combined with browser/server/edge/static targets.

The library target uses Vite library mode with ES2022 output. Production uses esbuild minification. The default format is `es`; supported formats are `es` and `cjs`.

## Multiple entries

`library.entry` can be a string or array. Multi-entry builds derive collision-free aliases from file names/relative paths, with an 8-character SHA-256 suffix as a final collision fallback.

`fileName` is a safe file-name prefix. For multi-entry output, VX appends the normalized entry alias and format-specific extension.

## Externals

`library.external` is passed directly to Rollup `external`. Use it for dependencies that should remain imports in the published library rather than being bundled.

Vite `publicDir` is disabled for library builds; application public assets and deployment adapters are not part of library mode.
