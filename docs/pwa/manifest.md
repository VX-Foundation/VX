# Web App Manifest

P1 generates a deterministic Web App Manifest during `vx build` and registers it as a typed document resource. The generated file is:

```text
client/manifest.webmanifest
```

and the rendered production document receives:

```html
<link rel="manifest" href="/manifest.webmanifest">
```

The Plugin API registers that relation through `document-metadata`; the PWA integration does not inject arbitrary HTML.

## Configuration

```ts
pwa({
  name: 'VX Store',
  shortName: 'Store',
  description: 'Commerce application',
  id: '/shop/',
  startUrl: '/shop/',
  scope: '/shop/',
  display: 'standalone',
  displayOverride: ['standalone', 'minimal-ui'],
  orientation: 'any',
  themeColor: '#091640',
  backgroundColor: '#ffffff',
  language: 'en',
  direction: 'ltr',
  categories: ['shopping'],
  icons: 'auto',
  shortcuts: [
    {
      name: 'Orders',
      url: '/shop/orders',
      icons: [{ src: 'pwa-192x192.png' }]
    }
  ],
  screenshots: [
    {
      src: 'screenshots/home.png',
      sizes: '1280x720',
      formFactor: 'wide',
      label: 'Store home'
    }
  ]
})
```

## SEO/configuration fallback

`name` resolves in this order:

1. `pwa({ name })`;
2. `seo.siteName`;
3. `seo.title`.

`description` falls back to `seo.description`, and `language` falls back to `seo.language`. This reuses the project's canonical metadata instead of creating a second independent metadata source.

If no application name can be resolved, the build fails with a PWA diagnostic instead of emitting an anonymous manifest.

## Start URL and scope

`startUrl`, `scope`, `id`, and shortcut URLs are same-origin root-relative paths. Remote absolute URLs, protocol-relative URLs, fragments, backslashes, null bytes, and parent-directory traversal are rejected.

If `startUrl` is omitted, VX derives it from the path of `site`, then falls back to `/`. If `scope` is omitted, VX derives the containing scope from the start URL.

The build fails if `startUrl` is outside `scope`. Shortcut URLs are also required to be within the resolved scope.

## Display and orientation

P1 accepts the explicitly modeled display modes:

```text
fullscreen
standalone
minimal-ui
browser
```

and the supported orientation values exposed by `PWAOrientation`. Invalid enum values fail during configuration normalization.

## Screenshots and shortcuts

Screenshots and shortcut icons are local resources resolved through the same VX Asset Manifest as application icons. Their emitted URLs therefore follow the build's actual public/fingerprinted asset paths rather than copying source paths blindly.

P1 does not fetch remote screenshots, icons, or manifests.
