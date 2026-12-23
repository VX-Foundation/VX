# Import resolution and filesystem security

The component resolver treats import text and filesystem layout as a security boundary.

A safe component specifier must be non-empty and cannot contain NUL, backslashes, query strings, hash fragments, an absolute path, or a URL/scheme prefix.

Relative imports are resolved and realpathed inside the current module boundary. Package imports resolve through installed package roots and either a compiler-generated `vx.manifest.json` or safe source-package discovery conventions.

Generated package manifests carry integrity records. A resolved package module with a mismatched integrity record produces a fatal compiler diagnostic rather than being silently compiled.

Manual legacy `vx.package.json` manifests are rejected. User-authored generic package `exports` are not treated as the VX component-publication contract by this resolver.
