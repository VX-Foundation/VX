# Fonts

The asset classifier recognizes EOT, OTF, TTC, TTF, WOFF, and WOFF2 as fonts. Known font MIME types are recorded where available.

Critical font records can become preload hints and receive `crossorigin="anonymous"`.

For application styling, declare `@font-face` through a static stylesheet registered in `styles.files`, then place the referenced files in the public tree or use a module-owned asset path appropriate to the stylesheet's build context.

The current asset optimizer does not subset, transcode, or otherwise rewrite font bytecode.
