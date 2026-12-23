# Build troubleshooting

## Build reuses output when I expected compilation

The incremental cache can reuse a build when both the source and existing artifact fingerprints match. Disable reuse for one invocation with:

```bash
vx build --no-incremental
```

or remove `.vx/cache/build.json` and the build output when diagnosing cache behavior.

## Chunk policy failed

Read `vx.bundle-analysis.json` and identify whether the failure is entry size, non-entry chunk size, maximum individual chunk size, or count. Remember that `maxInitialBytes` measures the emitted entry file, not its full static import graph.

## Static build says browser/server targets are required

Add all required targets or use the static adapter defaults:

```ts
adapter: 'static'
```

## Edge build reports a Node global

Inspect the emitted module path in the aggregate error. A transitive dependency may be introducing `node:*`, `Buffer`, `process.env`, `__dirname`, or `require()`.

## Browser build reports `process.env` leakage

Move secret/environment access behind server/endpoint code or a safe compile-time public configuration mechanism. Do not suppress the release check by string manipulation.

## Hidden browser maps are not in `client/`

That is intentional. VX relocates hidden browser maps under `dist/maps/browser`.

## Reproducibility does not compare two runs

The current cross-build check needs a valid incremental cache record and intact previous output. `incremental: false` intentionally disables that prior-record path.

## Custom adapter emitted outside `dist`

Deployment adapters may only return artifacts inside the configured `outDir`. Write deployment material under that directory and return those paths.
