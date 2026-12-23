# Asset recipes

## General public files with hashed aliases

```ts
export default defineConfig({
  build: {
    assets: {
      publicAssetMode: 'both',
      integrity: 'sha384',
      optimize: true
    }
  }
});
```

## Responsive hero image

```ts
export default defineConfig({
  build: {
    assets: {
      responsiveImages: [{
        source: 'public/images/hero.jpg',
        widths: [640, 960, 1440, 1920],
        formats: ['avif', 'webp', 'jpeg'],
        quality: 82
      }]
    }
  }
});
```

Install `sharp` in the application workspace before building this configuration.

## Professional favicon set

```text
public/
├─ favicon.ico          # multi-size compatibility file
├─ favicon-32x32.png
├─ favicon-192x192.png
├─ favicon.svg          # scalable primary, with viewBox
└─ apple-touch-icon.png # >= 180x180
```

No config is required for this conventional set.

## Brand-specific favicon paths

```ts
export default defineConfig({
  favicon: {
    source: 'brand/mark.svg',
    fallback: 'brand/legacy.ico',
    appleTouchIcon: 'brand/touch.png'
  }
});
```
