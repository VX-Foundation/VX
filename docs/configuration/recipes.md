# Configuration recipes

These recipes use only current public configuration fields.

## Public SSR application

```ts
export default defineConfig({
  site: 'https://app.example.com',
  adapter: 'node',
  seo: {
    title: 'Example',
    titleTemplate: '{title} · Example'
  },
  build: {
    targets: ['browser', 'server'],
    deterministic: true,
    reproducible: true
  }
});
```

## Static documentation site

```ts
export default defineConfig({
  site: 'https://docs.example.com',
  adapter: 'static',
  build: {
    targets: ['browser', 'server', 'static'],
    assets: { integrity: 'sha384', optimize: true }
  }
});
```

## Internal dashboard

```ts
export default defineConfig({
  adapter: 'node',
  seo: {
    enabled: false,
    title: 'Operations',
    titleTemplate: '{title} · Operations'
  }
});
```

Noindex is not authentication; protect internal data server-side.

## Static CSS plus Visual

```ts
export default defineConfig({
  styles: {
    mode: 'static',
    files: ['src/styles/fonts.css', 'src/styles/global.css']
  }
});
```

Components still use Visual normally.

## Custom public directory

```ts
export default defineConfig({
  build: {
    assets: { publicDir: 'static' }
  },
  favicon: 'brand/favicon.svg'
});
```

The favicon path is relative to `static/` in this example.
