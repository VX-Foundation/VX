# Favicon configuration

VX favicon handling is convention-first and uses files inside the configured public directory.

## Automatic discovery

With no `favicon` field, VX can discover conventional assets such as:

```text
public/favicon.svg
public/favicon.png
public/favicon.ico
public/favicon-32x32.png
public/apple-touch-icon.png
```

If `build.assets.publicDir` changes, discovery uses that directory instead of `public/`.

## Explicit source

```ts
favicon: 'brand/favicon.svg'
```

The path is public-directory-relative.

## Full object

```ts
favicon: {
  source: 'brand/favicon.svg',
  fallback: 'brand/favicon.ico',
  appleTouchIcon: 'brand/apple-touch-icon.png'
}
```

`fallback: false` disables fallback selection. `appleTouchIcon: false` disables the home-screen icon candidate. Top-level `favicon: false` disables favicon discovery.

Build validation requires safe relative file paths. The site-icon resolver then validates actual supported icon formats/dimensions/integrity rules defined by the favicon subsystem.

See the dedicated favicon documentation for format quality rules and emitted `<link>` behavior.
