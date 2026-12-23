# VX Compiler

The VX compiler turns parsed `.vx` programs into validated component/module graphs, target-neutral semantic IR, scoped Visual output, client ESM, server ESM, render dependency metadata, and publication contracts.

This manual documents the current compiler implementation rather than an aspirational architecture. It is useful to framework contributors, tooling authors, advanced integrators, and application developers who need to understand why a source construct is accepted, rejected, or lowered in a particular way.

## Pipeline

```text
source
  ↓
@vx-foundation/language
  ↓ ProgramNode + diagnostics
component resolver
  ↓ module graph + contracts
analyze()
  ├─ reactive graph
  ├─ data IR
  ├─ script/forms semantics
  ├─ view/component checks
  ├─ accessibility
  ├─ Visual IR
  ├─ client/server partition validation
  └─ optional TypeScript Program check
  ↓
lower()
  ├─ clientCode
  ├─ serverCode
  └─ viewSourceMap
  ↓
compileComponentProject()
  ├─ artifacts
  └─ render dependency manifest
```

Start with [Architecture](architecture.md), [Pipeline overview](pipeline-overview.md), and [Project compilation](project-compilation.md).
