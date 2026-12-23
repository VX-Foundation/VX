# Asset troubleshooting

## A public file is missing

Check `build.assets.publicDir`, verify the file is a regular non-symlink file, and confirm it does not match the sensitive-file deny policy. In `hashed` mode the stable source URL is intentionally absent.

## Responsive build says `sharp` is missing

Responsive image resizing uses the optional Sharp transformer. Install `sharp` in the application workspace or disable/remove the responsive Image request or explicit responsive transform.

## Favicon fails because of `viewBox`

The SVG source is not safely scalable according to the favicon contract. Add a valid `viewBox` to the root SVG.

## Favicon PNG filename does not match dimensions

`favicon-192x192.png` must contain a 192×192 PNG. Rename the file or export the correct dimensions.

## ICO is rejected

The file must contain a valid ICO image directory and at least one 32×32 or larger image.

## Hashed favicon is not receiving a one-year immutable Node header

The current generated Node static handler uses `/assets/` as its immutable prefix. Root-level hashed public files need hosting/CDN cache policy if you require a one-year immutable header today.

## An asset is in `vx.assets.json` twice

`publicAssetMode: 'both'` intentionally emits preserved and content-addressed copies. `bySource` selects the preferred immutable output for framework-owned resolution.
