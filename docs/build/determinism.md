# Deterministic builds

`deterministic` defaults to `true`.

When enabled and the process has not already defined `SOURCE_DATE_EPOCH`, VX temporarily sets:

```text
SOURCE_DATE_EPOCH=1704067200
```

for the build and restores the previous environment afterward.

This provides a stable epoch to tools that honor the reproducible-build convention. If CI already supplies `SOURCE_DATE_EPOCH`, VX preserves that value rather than overwriting it.

Determinism also benefits from stable sorted file walks, stable JSON ordering in fingerprints, deterministic asset hashing, content-addressed filenames, stable manual vendor chunk naming, and normalized build defaults.

## Boundary

Turning `deterministic: false` currently disables the automatic epoch injection. It does not deliberately randomize filenames or disable the other deterministic implementation choices. Conversely, `deterministic: true` cannot guarantee that every third-party transform/plugin is deterministic; custom executable transforms remain part of the build trust boundary.
