# @vx-foundation/compiler

> **Stability: internal.** Comes with `@vx-foundation/core` and is not meant to be imported by a project. It can change in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Compiler core for VX: semantic analysis, reactive/data/Visual IR, component contracts, type checking, client/server lowering, project compilation, and VX package compilation.

## Installation

```bash
npm install @vx-foundation/compiler
# or: pnpm add @vx-foundation/compiler
# or: yarn add @vx-foundation/compiler
# or: bun add @vx-foundation/compiler
```

Most application projects consume this package indirectly through the VX bundler and CLI. Framework/tooling integrations should use only declared package entrypoints.

```ts
import { analyze, lower } from '@vx-foundation/compiler';
import { compileComponentProject } from '@vx-foundation/compiler/project';
```

The complete implementation-faithful compiler manual lives in `docs/compiler/`.

## Compatibility

- Node.js 22 LTS or 24 LTS according to the package engine range
- ESM only
- Internal source paths are not public API

## Security

Report vulnerabilities through the private security advisory channel on the canonical repository. Do not disclose exploit details in public issues.

## License

MIT © 2026 Veelv
