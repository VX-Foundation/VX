# @vx-foundation/bundler

VX deterministic asset pipeline, multi-target build system, and official deployment adapters

> VX 0.2 is an unstable release line. Use the `next` dist-tag for evaluated release candidates and review migration notes before upgrading.

## Installation

Use the package manager selected by your project:

```bash
npm install @vx-foundation/bundler
pnpm add @vx-foundation/bundler
yarn add @vx-foundation/bundler
bun add @vx-foundation/bundler
```

Application projects normally use `vx build` / `@vx-foundation/core`. The lower-level bundler package is intended for framework tooling, adapters, and controlled advanced integrations. See `docs/build/` for the complete build, bundling, optimization, reproducibility, and adapter contract.

Import only the documented public entrypoints declared by this package. Internal source paths are not part of the compatibility contract.

## Compatibility

- Node.js 22 LTS or 24 LTS
- ESM only
- Public API compatibility is enforced from the frozen VX API baseline

## Security

Report vulnerabilities through the private security advisory channel on the canonical repository. Do not disclose exploit details in public issues.

## License

MIT © 2026 Veelv


## Adapter capability contract

Application builds emit `vx.capabilities.json`. The capability engine verifies route streaming, incremental generation, SWR background work, and declared cache topology against what the selected VX adapter actually guarantees. `cacheTopology: 'shared'` requires an explicit `externalSharedCache` capability object when deployment code injects a provider-neutral Render Fabric `SharedCacheBackend`; a boolean `true` is rejected because it does not prove strong consistency, atomic leases, or tag invalidation.

`vx.capabilities.json` also contains `decisions`, a machine-readable explanation for every deployment capability requirement. Each decision records whether the capability is required/available, the proof source, affected routes and the rationale used by the Capability Engine.
