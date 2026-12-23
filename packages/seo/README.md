# @vx-foundation/seo

First-party SEO for Foundation VX. The package is integrated into the framework runtime and generated applications.

It provides inherited `#meta` page metadata, application-wide metadata defaults, canonical URLs, Open Graph, Twitter cards, JSON-LD, verification tags, `robots.txt`, `sitemap.xml`, and an HTTP `X-Robots-Tag` safeguard. Public SSR applications work without SEO configuration. The resolved title and description are materialized directly into the document `<head>` during SSR/static rendering and are updated by client navigation.

Application defaults belong in `vx.config.ts`; page/layout metadata overrides them:

```ts
export default defineConfig({
  seo: {
    title: 'Acme',
    titleTemplate: '{title} · Acme',
    description: 'Acme application',
    language: 'en'
  }
});
```

A page then provides only what is page-specific:

```vx
#meta
  title: "Products"
  description: "Browse the product catalog"
  image: "/social/products.png"
#end meta
```

Static deployments can set the shared canonical origin with `site: 'https://example.com'`. Private applications and dashboards disable indexing explicitly:

```ts
export default defineConfig({ seo: false });
```

This forces `noindex, nofollow, noarchive, nosnippet, noimageindex` in HTML and HTTP responses and disables the sitemap. `robots.txt` intentionally keeps crawling allowed so compliant engines can fetch the page and observe `noindex`; blocking crawl would make de-indexing less reliable. Page `<title>` and description metadata are still rendered.

## Compatibility

- Node.js 22 LTS or 24 LTS
- ESM only
- Works with npm, pnpm, Yarn, and Bun

## License

MIT © 2026 Veelv

For private apps that also want application-wide title defaults, use an object instead of the shorthand:

```ts
export default defineConfig({
  seo: {
    enabled: false,
    title: 'Internal Portal',
    titleTemplate: '{title} · Internal Portal',
    description: 'Internal application'
  }
});
```

`enabled: false` is a search-visibility policy, not a document-title switch. It forces no-indexing while preserving title/description rendering. Search directives are not access control; confidential applications still require authentication and authorization.

## Complete framework manual

Application authors should use the canonical SEO subsystem manual in `docs/seo/README.md`. It documents installation/package usage, `vx.config.ts`, page/layout `#meta`, title and description behavior, canonical and alternate URLs, Open Graph, Twitter, structured data, verification, robots/noindex, sitemap generation, SSR/static/client navigation, private applications, production troubleshooting, the full public API, and end-to-end recipes. The same material is published by the official documentation app under `/project/seo`.
