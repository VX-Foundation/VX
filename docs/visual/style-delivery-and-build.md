# Style delivery and build

VX has one production goal: styles required to render the document must be available as CSS assets and must not depend on hydration.

## Development document

The dev server constructs the document stylesheet list in this order:

1. the compiler-owned VX foundation stylesheet;
2. every configured `styles.files` stylesheet in declared order;
3. the generated development Visual stylesheet containing CSS from compiled artifacts in the active graph.

The framework exposes stable Vite development paths for the foundation and generated Visual sheets.

## Client component modules

When a compiled component has static Visual CSS, the client-side virtual component module imports a `virtual:vx-style/<module>.css` module. The virtual CSS module returns the compiler artifact's `cssText`.

SSR component code does not perform this browser import.

## Production

Vite treats Visual CSS and static CSS as CSS inputs and emits build assets. The application build consolidates the required route/component styling into the browser CSS contract used by server/static adapters. Generated component code does not create `<style>` nodes to install its compiler CSS.

## Foundation stylesheet

VX automatically emits a small foundation stylesheet for application documents. It provides infrastructure defaults such as box sizing, zero document/body content margins, inherited control typography, media block sizing, and `#vx-app` minimum viewport height.

It is intentionally not an application theme. Product appearance remains owned by Visual, a configured design system, and explicit static CSS.

## Runtime styling utilities are separate

`@vx-foundation/runtime/client` publicly exports generic style-chunk helpers such as `installStyleChunk` and `extractStyles`. Those utilities do not change the compiler's production contract: generated Visual components themselves use static CSS assets for static properties.
