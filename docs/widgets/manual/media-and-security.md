# Media widgets and security

Audio, Canvas, IFrame, Icon, Image and Video cover media/rendering concerns.

## URL sanitization

The DOM runtime sanitizes URL-bearing attributes. It rejects `javascript:`, `vbscript:` and `file:` URLs; allows HTTP(S); restricts blob URLs to media elements; restricts data URLs to bounded base64 image forms for image/source contexts; and constrains `mailto:`, `tel:` and `sms:` to links. `srcset` candidates are sanitized individually.

## IFrame

IFrame defaults include a sandbox plus `loading="lazy"` and a strict-origin referrer policy. `trusted: true` removes sandboxing intentionally; use it only for a deliberate trust boundary and still provide a useful `title`.

## Image

Image defaults to native `loading="lazy"` and `decoding="async"`. Informative images need alt text; decorative images should use the explicit `decorative: true` contract.

`loading` on Image and IFrame is handled as the native media-loading policy. It no longer collides with the generic VX busy-state `loading` contract used by widgets such as Button.

Image layout belongs to Visual. Properties such as rendered width, height, object fit, object position and corner radius must be expressed in a Visual role/block instead of on the Image widget. `intrinsicWidth` and `intrinsicHeight` are media metadata that lower to native `<img width>` and `<img height>` attributes to reserve aspect-ratio space; they are not Visual sizing.

`fallbackSrc` is sanitized with the same image URL policy and is applied at most once after a source error. `priority` maps to the browser fetch-priority hint. `responsive: true` opts a literal local public image into the official responsive asset pipeline during production build; `placeholder: "blur"` on that path emits a tiny build-generated WebP placeholder into the manifest. Dynamic and remote sources are not guessed by the build-time discovery layer.

### Image responsibility boundary

| Concern | Image widget | Visual |
|---|---|---|
| source, alt text, decoration | yes | no |
| intrinsic source width/height | yes (`intrinsicWidth` / `intrinsicHeight`) | no |
| responsive asset candidates / `sizes` | yes | no |
| blur placeholder | yes | no |
| lazy/eager media loading and decoding | yes | no |
| fetch priority, CORS, referrer policy, fallback | yes | no |
| rendered width/height/min/max | no | yes |
| object fit / object position | no | yes |
| corners, spacing, borders, transforms | no | yes |
| viewport/container responsive presentation | no | yes |

For local literal sources, the build may fill missing native intrinsic dimensions from inspected asset metadata. This does not mutate the Visual role or generate a rendered width/height style. `responsive: true` concerns **asset selection**, while Visual conditions concern **layout and appearance**.

A high-priority image uses the native fetch-priority hint; it does not automatically bypass the framework's resource security rules. Likewise, `fallbackSrc` is not emitted as a custom browser attribute: the client runtime owns the one-shot sanitized fallback behavior.
