# @vx-foundation/router

VX file-based router and client navigation engine.

Pages and layouts own typed `#meta` regions. Layout metadata is inherited and deeply merged for SSR and client navigation; `src/pages` remains reserved for route modules rather than static assets.

> **Stability: stable.** Part of the public API of VX. Changes follow the version rule: a breaking change is marked in the changelog and handled by `vx upgrade`. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

## Installation

```bash
npm install @vx-foundation/router
# or: pnpm add @vx-foundation/router
# or: yarn add @vx-foundation/router
# or: bun add @vx-foundation/router
```

Import only the documented public entrypoints declared by this package. Internal source paths are not part of the compatibility contract.


## Render Fabric cache

Route rendering and cache are separate concerns. Routes may use `none`, `immutable`, `ttl`, or `swr` cache strategies independently from generation. The server accepts a replaceable `RenderCacheStore`, supports tag/path invalidation, and exposes the Render Dependency Graph foundation through the `@vx-foundation/router/server` entrypoint.

Existing `dynamic`, `static`, and `incremental` generation policies remain compatible. See `docs/RENDER-FABRIC.md` in the VX repository for the migration model, safety rules, and current implementation boundaries.

## Compatibility

- Node.js 22 LTS or 24 LTS
- ESM only
- Public API compatibility is enforced from the frozen VX API baseline

## Security

Report vulnerabilities through the private security advisory channel on the canonical repository. Do not disclose exploit details in public issues.

## License

MIT © 2026 Veelv


For multi-instance deployments, `@vx-foundation/router/server` exposes the provider-neutral `SharedCacheBackend` contract plus shared route, fragment, and navigation-payload stores. The backend must provide atomic index updates and regeneration leases; provider-specific Redis/KV types never enter router APIs.

## Render Fabric diagnostics

Server applications expose a bounded, privacy-safe Render Fabric diagnostic stream. Configure `observability: { capacity, observer }` to inspect route/fragment/payload cache outcomes, lease contention, invalidation and platform purges. Use `renderDiagnosticsSnapshot()` for recent events and `renderDiagnosticsSummary()` for aggregate counters. Raw cache keys are never retained; cache correlation uses stable fingerprints.
