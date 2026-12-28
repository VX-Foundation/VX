# Installation and package usage

SEO is a first-party VX subsystem. Normal application authors configure it through `defineConfig()` and page/layout `#meta`; they do not need to manually call the low-level resolver to get titles, canonical URLs, robots policy, social metadata, or sitemap handling.

## New VX applications

Application templates created by the VX CLI already depend on the framework packages that integrate SEO. The application templates provide an initial `seo` block in `vx.config.ts` with project-specific title, title template, description, language, Open Graph site identity, and Twitter card defaults.

The generated values are placeholders during template assembly and are replaced by the scaffold with the chosen project identity.

A generated application therefore starts with the equivalent of:

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  seo: {
    title: 'My App',
    titleTemplate: '{title} · My App',
    description: 'My App is built with VX.',
    language: 'en',
    openGraph: {
      type: 'website',
      siteName: 'My App'
    },
    twitter: {
      card: 'summary_large_image'
    }
  }
});
```

The library template does not add website SEO defaults because it produces a library rather than an application document.

## Existing VX application

If the project already uses `@vx-foundation/core`, add or extend `seo` in `vx.config.ts`. No separate SEO initialization call is required.

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  seo: {
    siteUrl: 'https://example.com',
    title: 'Example',
    titleTemplate: '{title} · Example'
  }
});
```

Then author route metadata with `#meta`.

## Package-manager neutrality

The SEO system does not require a specific JavaScript package manager. A standalone application may install published VX packages with npm, pnpm, Yarn, or Bun according to the application's package-manager choice and the versions published for that VX release.

Do not copy monorepo-only `workspace:` or `catalog:` dependency protocols into an isolated consumer application. Those are repository development protocols, not the public package contract.

## Direct `@vx-foundation/router/seo` usage

Most applications should not import the package directly. Direct usage is intended for framework integration, adapters, diagnostics, tests, or advanced infrastructure that needs the pure SEO helpers.

```ts
import {
  normalizeSEOConfig,
  resolveSEOMetadata,
  renderRobotsTxt,
  renderSitemapXml,
  robotsDirective,
  searchEngineHeaders
} from '@vx-foundation/router/seo';
```

Example resolver use:

```ts
const metadata = resolveSEOMetadata(
  {
    siteUrl: 'https://example.com',
    title: 'Example',
    titleTemplate: '{title} · Example'
  },
  {
    title: 'Pricing',
    description: 'Plans and pricing.'
  },
  'https://example.com/pricing?ref=campaign'
);
```

The result contains the merged/frozen metadata used by the framework document renderer.

## Direct package installation

If infrastructure code imports `@vx-foundation/router/seo` itself, declare `@vx-foundation/router` as a direct dependency rather than relying on a transitive dependency. Use the same VX release line as the rest of the framework packages.

Conceptually:

```text
@vx-foundation/core    <same VX release>
@vx-foundation/router  <same VX release; declare it yourself when you import it directly>
```

Do not mix arbitrary framework release lines unless the release's compatibility documentation explicitly supports that combination.

## Primary authoring surfaces

For application authors, use these surfaces in this order:

1. `vx.config.ts` for application/site defaults and search policy.
2. layout `#meta` for section-wide inherited metadata.
3. page `#meta` for the route-specific title, description, social metadata, structured data, language, canonical, and index choice.
4. direct `@vx-foundation/router/seo` helpers only for infrastructure-level use cases.

## Legacy route metadata compatibility

The routing system retains route-JSON metadata compatibility during the unstable release line, but the primary authoring model is colocated `#meta` in page/layout modules. New code should use `#meta` so compiler, SSR, static generation, and client navigation share one metadata source.
