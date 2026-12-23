# Node static-file handler

`createStaticFileHandler()` serves build output through a containment-checked root.

It handles `GET` and `HEAD`, supports index files, rejects path escape/NUL input, emits weak ETags and Last-Modified, and returns `304` for a matching `If-None-Match`.

The default immutable prefix is `/assets/`; matching paths receive `public, max-age=31536000, immutable`. Other files default to 300 seconds unless `maxAgeSeconds` is configured. `cacheControl` may override the selected value with a string or a function receiving `pathname`, `filePath`, `immutable`, and `defaultCacheControl`, and returning a cache policy or `undefined` to retain the default.

This means a hashed favicon at `/favicon.<hash>.svg` is not automatically given the one-year policy by this Node handler today unless the immutable prefix/hosting policy is adjusted. The Assets manual documents that limitation in detail.

The handler is a file server, not an authorization boundary for private assets.
