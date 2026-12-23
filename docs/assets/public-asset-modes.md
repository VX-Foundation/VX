# Public asset publication modes

`build.assets.publicAssetMode` accepts exactly three values.

## `preserve`

Only the stable source-relative path is emitted.

```text
public/logo.svg → /logo.svg
```

Use it when a stable externally known URL is required and content-addressed aliases are not useful.

## `hashed`

Only a content-addressed public copy is emitted.

```text
public/logo.svg → /logo.<content-hash>.svg
```

## `both`

Both forms are emitted. This is the current default.

```text
/logo.svg
/logo.<content-hash>.svg
```

The manifest prefers the immutable record in `bySource`, so framework-owned references such as production favicon links can select the hashed representation even when the stable compatibility path also exists.
