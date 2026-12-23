# SVG and general icons

General SVG files in `public/` receive deterministic text optimization when `assets.optimize` is enabled. The optimizer removes ordinary comments, compresses inter-tag whitespace, collapses line whitespace, and preserves the SVG bytes otherwise.

SVG paths whose filenames contain `icon` are classified as `icon`; other SVG files are classified as `svg`. That classification affects manifest semantics and resource hints, not SVG rendering behavior.

Favicon SVG has stricter validation than an arbitrary SVG asset: it must contain an SVG document and a `viewBox` so browser scaling across device pixel densities remains safe.
