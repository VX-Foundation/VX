# Apple touch icon

VX recognizes `apple-touch-icon.png` automatically or an explicit `favicon.appleTouchIcon` path.

The current contract requires:

- PNG format;
- square dimensions;
- at least 180×180 pixels;
- no symbolic link;
- the same 512 KiB per-icon budget.

The emitted link is `rel="apple-touch-icon"` with the exact detected size.

VX does not currently generate an Apple touch icon from the SVG favicon, apply platform masks, or add a web-app manifest icon set automatically. Provide artwork intentionally designed for that context if the application needs a polished home-screen experience.
