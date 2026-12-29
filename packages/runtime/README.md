# @vx-foundation/runtime

VX direct-DOM client runtime and request-scoped SSR server platform.

> **Stability: stable.** Part of the public API of VX. Changes follow the version rule: a breaking change is marked in the changelog and handled by `vx upgrade`. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

## Installation

```bash
npm install @vx-foundation/runtime
# pnpm add @vx-foundation/runtime
# yarn add @vx-foundation/runtime
# bun add @vx-foundation/runtime
```

Import only documented public entrypoints declared by this package. Internal source paths are not part of the compatibility contract.

The complete framework/runtime contract is documented in `docs/runtime/README.md` and in the official documentation application under `/runtime`.

## Compatibility

- Node.js 22 LTS or 24 LTS for server-compatible entry points
- ESM only
- Public API compatibility is enforced from the frozen VX API baseline

## Security

Report vulnerabilities through the private security advisory channel on the canonical repository. Do not disclose exploit details in public issues.

## License

MIT © 2026 Veelv
