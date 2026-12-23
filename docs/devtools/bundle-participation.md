# Bundle and graph participation

The Bundle tab answers a development question that raw module-size lists do not answer well: **why is this `.vx` component participating in the application/build graph?**

## Inclusion reasons

For each development-manifest component, VX can derive reasons from explicit graph facts:

- route page ownership;
- inherited route layout ownership;
- loading/error/not-found boundary ownership;
- import/dependency from another compiled component;
- client-interactive behavior;
- fragment-cache policy ownership.

A component may have more than one reason.

## Development size

The tab sorts components by:

```text
sourceBytes + cssBytes
```

from the development manifest.

These numbers help identify relatively large source/CSS participants while developing, but they are not equivalent to:

- minified production chunk size;
- gzip/Brotli transfer size;
- cache-adjusted network cost;
- code executed during a specific navigation;
- hydration duration.

## Why not infer from the network panel?

VX has information that a generic browser network view does not: filesystem-route roots, inherited layouts, route boundaries, compiler dependency IDs, interaction ownership, and fragment-cache metadata. The Bundle tab uses those framework facts to explain graph ownership.

For exact production output, use the build/bundle analysis produced by the production toolchain rather than treating DevTools development bytes as a release metric.
