# @vx-foundation/server

VX production server platform with request context, sessions, middleware, security, observability, typed endpoints, and Node hosting.

> **Stability: stable.** Part of the public API of VX. Changes follow the version rule: a breaking change is marked in the changelog and handled by `vx upgrade`. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

## Installation

Use the package manager selected by your project:

```bash
npm install @vx-foundation/server
```

```bash
pnpm add @vx-foundation/server
```

```bash
yarn add @vx-foundation/server
```

```bash
bun add @vx-foundation/server
```

Import only the documented public entrypoints declared by this package. Internal source paths are not part of the compatibility contract.

## Compatibility

- Node.js 22 LTS or 24 LTS
- ESM only
- Public API compatibility is enforced from the frozen VX API baseline

`@vx-foundation/server` is the Node-oriented server platform. Adapter-portable Fetch-style route/render execution is exposed by the Router/runtime server layers used by generated deployments.

## Documentation

The complete server and backend manual is published in `docs/server/` and in the official documentation application under `/server`.

## Security

Report vulnerabilities through the private security advisory channel on the canonical repository. Do not disclose exploit details in public issues.

## License

MIT © 2026 Veelv
