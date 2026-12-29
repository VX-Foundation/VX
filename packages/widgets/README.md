# @vx-foundation/widgets

Industrial-grade Native Widget Primitives for the VX Framework. Widgets are an official, required part of Foundation VX applications and are installed by every application template.

> **Stability: stable.** Part of the public API of VX. Changes follow the version rule: a breaking change is marked in the changelog and handled by `vx upgrade`. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

## Installation

Application templates and the main framework package already include widgets. Install the package directly only when consuming the widget contracts from a standalone library:

```bash
pnpm add @vx-foundation/widgets
```

Import only the documented public entrypoints declared by this package. Internal source paths are not part of the compatibility contract.

## Compatibility

- Node.js 22 LTS or 24 LTS
- ESM only
- Public API compatibility is enforced from the frozen VX API baseline

## Security

Report vulnerabilities through the private security advisory channel on the canonical repository. Do not disclose exploit details in public issues.

## License

MIT © 2026 Veelv
