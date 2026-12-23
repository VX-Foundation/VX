# Edge build

The edge target emits:

```text
dist/edge/vx-edge.mjs
```

with ES2022 output, ESM format, and production esbuild minification. The edge virtual entry is derived from the server application module but swaps the Node/server package import for the Router server runtime entry that is intended for fetch-style runtimes.

VX also defines `process.env.NODE_ENV` at build time for the edge graph.

## Post-build compatibility scan

After compilation, VX scans edge JavaScript for obvious Node-only constructs. It fails the build if output contains:

- `node:*` imports;
- `Buffer`;
- `process.env`;
- `__dirname`;
- CommonJS `require(...)`.

This is a defensive compatibility report, not a complete formal proof that every third-party API is supported by every edge provider. Adapter capability analysis remains a separate gate.
