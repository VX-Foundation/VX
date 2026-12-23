# Assets and the `public/` directory

Public/static asset behavior is configured under `build.assets`.

```ts
build: {
  assets: {
    publicDir: 'public',
    publicAssetMode: 'both',
    inlineLimitBytes: 4096,
    integrity: 'sha384',
    preload: true,
    prefetch: false,
    optimize: true
  }
}
```

The values above are the current normalized defaults.

## `publicDir`

Default: `public`.

It must be a safe project-relative directory, cannot equal the project root, and cannot be inside `outDir`. Core forwards this value to the dev server and build asset pipeline. Favicon discovery also uses the configured public directory.

## `publicAssetMode`

Allowed values:

- `preserve`
- `hashed`
- `both`

Default: `both`.

This controls whether public assets retain stable public paths, receive content-addressed output paths, or provide both representations according to the asset pipeline.

## Integrity and optimization

`integrity` accepts `sha256`, `sha384`, `sha512`, or `false`; default is `sha384`. `inlineLimitBytes` defaults to 4096. `preload`, `prefetch`, and `optimize` are build asset policies, not route preload policies.

For favicon-specific conventions, use the favicon chapter. Literal local `Image` widgets can opt into responsive transforms with `responsive: true`; `responsiveImages` remains the advanced explicit transform configuration.
