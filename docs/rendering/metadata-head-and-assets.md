# Metadata, head, styles, and assets

Rendering owns more than the body. The server composes document metadata and deployment assets before returning HTML.

## Metadata

Server route metadata is resolved in this order:

1. layout module metadata from outer route composition order;
2. page module metadata;
3. route policy metadata;
4. global SEO configuration through the SEO resolver.

The router metadata renderer materializes `<title>`, description, canonical, robots, Open Graph, Twitter, alternates, structured data, and verification metadata.

## Styles

`renderDocument()` can receive both plain stylesheet URLs and integrity-aware `ServerStyleAsset` records. Production deployment bootstrap reads all CSS assets from `vx.assets.json` and injects them into the server/static document.

This is why server/static pages, including `hydration: "none"`, receive compiled Visual CSS and configured static styles without depending on the client entry.

## Icons, document links, and hints

The document renderer also supports favicon/apple-touch-icon records, typed `documentLinks`, and `modulepreload`, `preload`, and `prefetch` resource hints. `documentLinks` is intentionally narrow: the current server contract accepts the Web App Manifest relation (`rel: "manifest"`) with a safe root-relative `href` and optional `crossOrigin`. The optional `@vx-foundation/pwa` integration registers that link during production build orchestration, so SSR/static documents can reference the emitted `manifest.webmanifest` without arbitrary plugin-owned HTML injection. Integrity and `crossorigin` are preserved where supplied.
