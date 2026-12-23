# Production workflow and troubleshooting

This chapter is the release checklist for the VX SEO subsystem.

## Before deployment

Confirm application configuration:

- `siteUrl` matches the public production origin and base path.
- application `title` is a clean fallback.
- `titleTemplate` contains `{title}` or `%s` explicitly.
- `description` is appropriate as a fallback.
- `language` matches the default document language.
- public applications have the intended indexing policy.
- private applications explicitly disable indexing.
- social images exist under `public/` or another public asset source used by the application.
- verification tokens are deployment-appropriate.

## Inspect representative route categories

Test at least:

- home page;
- normal content page;
- nested-layout page;
- dynamic/parameterized page;
- page with custom social image;
- localized page;
- noindex route;
- error/not-found behavior;
- a `hydration: none` page when the application uses one.

## Verify the raw HTML

Do not rely only on the Elements panel after client JavaScript has run. Inspect the initial response/static file and verify title and metadata are already present for server/static routes.

## Verify navigation cleanup

Navigate between pages with different:

- titles;
- descriptions;
- Open Graph image counts;
- Twitter image counts;
- alternate languages;
- JSON-LD;
- custom metadata.

Confirm old framework-managed tags disappear.

## Verify canonical URLs

Check that:

- production host is correct;
- base path is correct;
- query strings are not accidentally canonicalized as distinct pages when automatic canonical generation is used;
- explicit canonical overrides point to HTTP(S) URLs.

## Verify public search documents

For an indexable site with sitemap enabled:

```text
GET /robots.txt
GET /sitemap.xml
```

Confirm sitemap URLs use the production origin and noindex routes are absent.

## Verify private applications

For `enabled: false`, `indexing: false`, or `seo: false`:

- HTML contains the private robots directive;
- the response contains matching `X-Robots-Tag`;
- sitemap is unavailable;
- generated `robots.txt`, when enabled, allows crawl rather than blocking the page before noindex can be read;
- the document title still renders.

## Common problem: page has no title

Check:

1. the page/layout contains `#meta title`, or the application has a global `seo.title`;
2. metadata is not being duplicated by a separate manual head implementation;
3. the route is using the VX router/document renderer;
4. dynamic title inputs are available in the metadata context.

## Common problem: title is duplicated

Use a clean fallback plus template:

```ts
seo: {
  title: 'Example',
  titleTemplate: '{title} · Example'
}
```

Do not set the page title itself to `Example` plus the same brand suffix unless that is intentionally the page name.

## Common problem: social image remains relative

Configure `siteUrl` for deterministic absolute production URLs. When no base URL is available, VX cannot make a relative value absolute.

## Common problem: private page appears in sitemap

Ensure its noindex state is statically represented in route policy metadata used by sitemap generation. Request-only/dynamic metadata is not a reliable sitemap eligibility mechanism.

## Common problem: sitemap is not generated

Check effective conditions:

- SEO is enabled;
- application indexing is enabled;
- sitemap is explicitly enabled, or `siteUrl` enables the default;
- the route/server adapter exposes the generated SEO endpoints.

## Common problem: robots endpoint is missing

Check `robotsTxt`. Setting it to `false` intentionally disables generated robots output.

## Common problem: unsafe URL configuration fails

VX rejects unsafe/non-HTTP(S) URL resolution when a base is available. Fix the metadata source instead of bypassing validation.

## Release gate

Run the repository's documentation, router, SEO, build, and application checks. The dedicated SEO documentation verifier ensures every public SEO type field is present in the manual and every chapter is represented by an `apps/docs` route.
