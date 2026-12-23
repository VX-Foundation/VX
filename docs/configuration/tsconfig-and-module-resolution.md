# TypeScript configuration and path aliases

`vx.config.ts` does not contain TypeScript compiler options. VX reads the project's `tsconfig.json` through its tooling/bundler integration and reuses TypeScript path mapping for application module resolution.

A typical alias remains defined once:

```json
{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*"]
    }
  }
}
```

This keeps TypeScript tooling and `.vx` component imports aligned instead of introducing a second alias table in `vx.config.ts`.

## Separation of concerns

Use:

- `tsconfig.json` for TypeScript/module-resolution compiler settings;
- `vx.config.ts` for VX project/build/runtime orchestration;
- route config for routing policy;
- `#meta` for page/layout metadata.

The current public `VXConfig` has no `alias`, `resolve`, or `typescript` top-level field. Do not invent one in user configuration.
