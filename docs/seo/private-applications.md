# Private applications and internal portals

Dashboards, administration consoles, account areas, staging sites, and authenticated collaboration tools often need useful document metadata while remaining non-indexable.

## Recommended private configuration

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  seo: {
    enabled: false,
    title: 'Operations',
    titleTemplate: '{title} · Operations',
    description: 'Internal operations application.',
    language: 'en'
  }
});
```

Then keep route titles normal:

```vx
#meta
  title: "Audit log"
  description: "Security and administrative audit events."
#end meta
```

The user gets an understandable browser/tab title while compliant search engines receive noindex policy.

## What VX enforces in noindex mode

Effective global noindex causes:

- private robots metadata in the HTML;
- matching `X-Robots-Tag` response header when the VX server runtime owns the HTTP response; static/CDN deployments must configure equivalent host headers if HTTP-layer enforcement is required;
- sitemap generation disabled;
- route robots requests such as `index, follow` overridden;
- a crawlable generated `robots.txt` when robots output is enabled, so the page-level noindex can be observed.

## `seo: false` shorthand

```ts
seo: false
```

Use this when you want the noindex policy and route/layout metadata already provide the document identity you need.

If you want application-wide title, title template, description, language, or other defaults, prefer an object with `enabled: false`.

## Authentication is still required

Do not expose confidential data because a route has `noindex`.

A secure internal application still needs, as appropriate:

- authentication;
- authorization per resource/action;
- secure session management;
- server-side access checks;
- CSRF protections for state-changing operations;
- appropriate cache-control for private content;
- deployment/network controls where required.

Search metadata is not an access-control boundary.

## Staging and preview deployments

For a publicly reachable staging environment, disable indexing at the application configuration used by that deployment. Do not rely only on hiding links to staging.

Keep titles descriptive enough that developers can distinguish staging tabs, for example:

```ts
seo: {
  enabled: false,
  title: 'Example Staging',
  titleTemplate: '{title} · Example Staging'
}
```
