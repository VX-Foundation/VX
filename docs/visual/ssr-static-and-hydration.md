# SSR, static generation, and hydration

Visual styling is designed to be present before client hydration.

## Static properties

Static Visual properties compile to CSS. Server/static application documents receive the relevant stylesheet assets, including compiler Visual CSS and configured global styles.

A route with `hydration: none` therefore remains styled. CSS delivery is not coupled to execution of the browser entry.

## Dynamic properties

SSR evaluates current reactive Visual values and writes them into the rendered element style map. On the client, the corresponding reactive effects take ownership when client execution is active.

## Class parity

Both client and server lower the same Visual node identity to the same generated class contract, preserving the server/client styling boundary.

## Foundation and global CSS

The server document stylesheet list also includes the VX foundation stylesheet and every configured `styles.files` entry in development. Production adapters attach emitted CSS assets to the rendered document contract.

## Avoid hydration-dependent styling

Do not rely on client lifecycle solely to make a server-rendered page visually valid. Static Visual, static CSS, document metadata, and favicon delivery are all designed to work without hydration.
