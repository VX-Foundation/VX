# SEO configuration boundary

The top-level `seo` field provides application-wide defaults and search-visibility policy. Detailed page/layout metadata remains in `#meta`.

```ts
seo: {
  title: 'Acme',
  titleTemplate: '{title} · Acme',
  description: 'Acme application',
  language: 'en'
}
```

## Disable indexing without removing titles

```ts
seo: false
```

or:

```ts
seo: {
  enabled: false,
  title: 'Internal Portal',
  titleTemplate: '{title} · Internal Portal'
}
```

Both disable search indexing according to the SEO subsystem's noindex contract. The second form also provides document identity defaults. Page `<title>` metadata remains independent from indexing.

## `site` integration

When top-level `site` exists and `seo.siteUrl` does not, Core supplies `site` as the SEO base URL.

## Normalization

`loadConfig()` runs `normalizeSEOConfig()`, so resolved `VXConfig.seo` is normalized even when the user omits SEO configuration. The bundler normalizes SEO again at its own boundary.

The complete field reference, robots behavior, sitemap, canonical URLs, social metadata, and runtime rendering are documented in the SEO manual.
