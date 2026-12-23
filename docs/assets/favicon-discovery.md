# Favicon discovery

With no top-level `favicon` configuration, VX searches the configured public directory for conventional candidates.

Primary candidates:

```text
favicon.ico
favicon.png
favicon.svg
```

It also discovers root-level raster variants matching:

```text
favicon-WxH.png
```

and the conventional:

```text
apple-touch-icon.png
```

Sized PNG candidates are ordered by pixel area. The scalable SVG candidate is intentionally emitted after fallback candidates.

## Optional feature

A project without any favicon file is valid. Automatic discovery simply returns an empty icon set.

## Development updates

The dev server watches favicon candidates. A change invalidates the active server application and triggers a full reload so document metadata is rebuilt from the new icon set.
