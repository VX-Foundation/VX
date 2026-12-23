# Sitemap generation

VX can generate `/sitemap.xml` from the router's known route graph.

## Default activation

Sitemap configuration accepts a boolean or object:

```ts
seo: {
  sitemap: true
}
```

or:

```ts
seo: {
  sitemap: {
    enabled: true
  }
}
```

When sitemap is not explicitly configured, VX enables it automatically when `siteUrl` exists and effective indexing is enabled.

Sitemap is always disabled when `enabled: false` or effective application indexing is false.

## Configure sitemap defaults

```ts
seo: {
  siteUrl: 'https://example.com',
  sitemap: {
    enabled: true,
    exclude: ['/admin*', '/preview'],
    changeFrequency: 'weekly',
    priority: 0.7
  }
}
```

Supported `changeFrequency` values:

- `always`
- `hourly`
- `daily`
- `weekly`
- `monthly`
- `yearly`
- `never`

Global `priority` must be between `0` and `1`.

## Exclusion patterns

Every exclusion pattern must begin with `/`.

Exact pattern:

```text
/preview
```

matches only `/preview`.

Trailing wildcard:

```text
/admin*
```

matches every pathname beginning with `/admin`.

The implementation does not provide a general glob engine; only the trailing `*` prefix rule and exact matching are used.

## Which routes are added

The router considers routes with a page and no redirect.

For parameter-free routes, the route path is eligible directly.

For parameterized routes, sitemap paths come from the route generation entries known to the route graph. Dynamic parameter combinations that are not represented by generation entries are not invented by sitemap generation.

## Noindex exclusion

Before adding a route path, the router resolves its known route policy metadata. If the resolved robots string contains `noindex`, that path is omitted.

For dynamic metadata, remember that sitemap construction operates from the route graph and statically discoverable route policy. If sitemap eligibility depends on request-only data, design a deterministic route policy instead of expecting the crawler document generator to execute arbitrary request-specific page logic.

## Generated XML behavior

The low-level sitemap renderer:

- ignores entries whose pathname does not begin with `/`;
- applies configured exclusions;
- deduplicates by pathname;
- sorts output by pathname;
- produces absolute URLs from `siteUrl` or the request origin;
- writes `lastmod` in ISO format when supplied;
- uses per-entry `changeFrequency` and `priority` over global defaults.

The router currently supplies path entries; `SitemapEntry` also exposes `lastModified`, `changeFrequency`, and `priority` for programmatic generation through the SEO package API.

## Endpoint behavior

When enabled, the server serves `/sitemap.xml` as XML with a public cache policy.

When sitemap is disabled by configuration or noindex policy, the generated sitemap response is unavailable rather than publishing an empty search-discovery document.
