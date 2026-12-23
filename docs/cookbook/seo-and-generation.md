# SEO and Generation

Use page/layout `#meta` for route metadata and `vx.config.ts` for application defaults and search policy. VX resolves both into the real document head during SSR/static rendering and updates the same managed metadata during client navigation. The complete system reference is `docs/SEO.md` and is available in the documentation application under `/project/seo`.

## Public SSR application

```ts
export default defineConfig({
  seo: {
    title: 'Acme',
    titleTemplate: '{title} · Acme',
    description: 'Acme application'
  }
});
```

```vx
#meta
  title: "Products"
  description: "Browse Acme products."
#end meta
```

SSR derives the request origin for canonical and absolute SEO URLs. The initial HTML already contains the title and metadata, including on routes with `hydration: none`.

## Static application

Static generation has no incoming request from which to discover the production origin. Declare it once:

```ts
export default defineConfig({
  site: 'https://example.com',
  adapter: 'static'
});
```

This gives canonical URL and sitemap generation a deterministic production origin.

## Private application

```ts
export default defineConfig({
  seo: {
    enabled: false,
    title: 'Internal Console',
    titleTemplate: '{title} · Internal Console'
  }
});
```

The page title continues to work normally. VX emits `noindex, nofollow, noarchive, nosnippet, noimageindex` in HTML and `X-Robots-Tag`, disables sitemap output, and leaves `robots.txt` crawlable so search engines can observe the no-index directive.

## Route exclusion

```vx
#meta
  title: "Invite preview"
  index: false
#end meta
```

Use this for a single route inside an otherwise public application. It is not a replacement for authentication or authorization.

## Social metadata

```vx
#meta
  title: "Launch"
  description: "Acme launch announcement."
  openGraph: {"type":"article","images":["/social/launch.png"]}
  twitter: {"card":"summary_large_image","images":["/social/launch.png"]}
#end meta
```

Keep stable social images under `public/` when they should have predictable public URLs.

## Generation checklist

- Use top-level `site` for static production origins.
- Give every generated route stable metadata.
- Do not include routes with private request state in public static generation.
- Keep `index: false` routes out of public discovery and sitemap output.
- Verify canonical URLs after deployment behind the real production hostname.
