# Static files beyond images

The public pipeline is file-type agnostic after security checks. Text documents, JSON, XML, audio, video, fonts, WASM, workers and other regular files can be copied.

Some kinds receive richer manifest classification/MIME metadata and resource-hint support.

Use `public/` intentionally: everything accepted by the production public walk is deployable content. Do not place build secrets, private source files, or server-only data in this directory.
