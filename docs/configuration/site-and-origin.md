# `site` and the canonical production origin

The top-level `site` field is the application's canonical production origin as currently consumed by Core's SEO integration.

```ts
export default defineConfig({
  site: 'https://example.com'
});
```

When `seo.siteUrl` is not explicitly configured, Core maps `site` into `seo.siteUrl` during `loadConfig()`.

```ts
export default defineConfig({
  site: 'https://example.com',
  seo: {
    title: 'Example'
  }
});
```

is normalized so the SEO subsystem receives `siteUrl: 'https://example.com'`.

## Explicit SEO origin wins

```ts
export default defineConfig({
  site: 'https://example.com',
  seo: {
    siteUrl: 'https://search.example.com'
  }
});
```

Here `seo.siteUrl` remains `https://search.example.com`.

## Current scope

Do not assume `site` is a universal base URL for assets, PWA, adapters, or arbitrary runtime requests. The current Core implementation explicitly maps it to SEO when `seo.siteUrl` is absent. Other subsystems only use `site` if their implementation explicitly adopts it.

For the complete metadata behavior, see the SEO manual.
