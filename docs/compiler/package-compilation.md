# VX package compilation and public API discovery

The compiler package also exposes publication tooling under `@vx-foundation/compiler/package`.

`discoverVXPackagePublicAPI()` discovers conventional public `.vx` source entries. `buildVXPackage()` validates/compiles those entries and creates a publication staging directory with a compiler-generated `vx.manifest.json`, generated `package.json`, copied public/private dependency modules, integrity records, and selected metadata files.

The generated manifest records package identity/version, required compiler compatibility, public export keys, private modules, public contract integrity, and file integrity.

The default staging directory is `.vx/package` inside the package root. A custom output path must also be inside the root and separate from source and metadata. The builder accepts a new or empty directory. It replaces a populated directory only when it recognizes a generated VX package manifest there.

The package builder rejects unsafe output boundaries, symlinks, source escapes, invalid package descriptors, excessive public files/depth, and integrity inconsistencies. This is separate from the application bundler; it prepares a VX component package contract rather than browser/server deployment chunks.
