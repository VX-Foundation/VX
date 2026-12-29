# @vx-foundation/core

The VX framework package. A project lists this package and gets the `vx` command, the configuration API (`defineConfig`), and the build, development and preview orchestration with it. The compiler, the router and the widgets come with it and are not listed by the project.

> **Stability: stable.** Part of the public API of VX. Changes follow the version rule: a breaking change is marked in the changelog and handled by `vx upgrade`. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

## Installation

```bash
pnpm add @vx-foundation/core
```

The complete command manual lives in `docs/cli/` and is published by the official documentation application under `/cli`.

Import only the documented public entrypoints declared by this package. Internal source paths are not part of the compatibility contract.

## Compatibility

- Node.js 22 LTS or 24 LTS
- ESM only
- Public API compatibility is enforced from the frozen VX API baseline

## Security

Report vulnerabilities through the private security advisory channel on the canonical repository. Do not disclose exploit details in public issues.

## License

MIT © 2026 Veelv
