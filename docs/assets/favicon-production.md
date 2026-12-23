# Favicon production delivery

In development, favicon `href` values use the stable public path.

In production, the site-icon resolver receives the asset manifest. If `bySource` contains a published immutable path for the source, the generated icon link uses that output.

```text
public/favicon.svg
      ↓
asset pipeline
      ↓
/favicon.<hash>.svg
      ↓
vx.assets.json bySource
      ↓
vx.icons.json
      ↓
deployment bootstrap
      ↓
renderDocument()
      ↓
<link rel="icon" ...>
```

This is why favicon handling remains independent of route hydration.

## No favicon preload

The site-icon subsystem does not add favicon candidates to resource hints. Browser icon selection is kept separate from render-critical CSS/font/script loading.

## Current cache nuance

A hashed favicon has content-addressed identity, but the current generated Node static handler reserves its one-year immutable header specifically for `/assets/`. Configure host/CDN caching if you want root-level `/favicon.<hash>.svg` to receive the same long immutable lifetime today.
