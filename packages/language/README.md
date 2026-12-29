# @vx-foundation/language

> **Stability: internal.** Comes with `@vx-foundation/core` and is not meant to be imported by a project. It can change in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Tokenizer, parser, source spans, diagnostics, and AST for the VX `.vx` language.

## Installation

```bash
npm install @vx-foundation/language
# or: pnpm add @vx-foundation/language
# or: yarn add @vx-foundation/language
# or: bun add @vx-foundation/language
```

Application authors normally use the VX framework/CLI rather than parsing source manually. Tooling authors can import the documented root entrypoint.

```ts
import { parse, tokenize, DiagnosticCodes } from '@vx-foundation/language';
```

The complete implementation-faithful language manual lives in `docs/language/`; the compact language specification lives in `docs/spec/`.

## Compatibility

- Node.js 22 LTS or 24 LTS according to the package engine range
- ESM only
- Internal source paths are not public API

## Security

Report vulnerabilities through the private security advisory channel on the canonical repository. Do not disclose exploit details in public issues.

## License

MIT © 2026 Veelv
