# VX `.vx` Language

The `.vx` language is the compiler-owned authoring surface of VX: one source format for typed behavior, colocated document metadata, semantic view structure, component contracts, managed data declarations, and native Visual intent.

This manual documents the implementation that ships in the current VX source tree. It is a practical language manual, while `/reference/language` remains the compact specification view. When an example or rule differs from older design notes, the parser and compiler behavior described here is the executable contract.

## Mental model

```text
.vx source
  ├─ model ... { ... }        optional top-level data shape
  ├─ #script                  behavior + public component contract
  ├─ #meta                    page/layout document metadata
  └─ #view                    widget/component tree + Visual roles
          ↓
@vx-foundation/language
          ↓
AST + source spans + parser diagnostics
          ↓
@vx-foundation/compiler
          ↓
semantic analysis + client/server lowering
```

## Read in this order

1. [Getting started](getting-started.md)
2. [File anatomy](file-anatomy.md)
3. [Script overview](script-overview.md)
4. [Types and expressions](types-and-expressions.md)
5. [View overview](view-overview.md)
6. [Components and modules](module-kinds.md)
7. [Server/client boundaries](server-client-boundaries.md)
8. [Diagnostics and recovery](diagnostics-and-recovery.md)
9. [API reference](api-reference.md)
10. [Framework contract](framework-contract.md)

## Related manuals

- `/compiler` — parser/analyzer/lowering internals and public compiler APIs.
- `/runtime` — execution semantics of state, derive, effects, queries, actions and stores.
- `/widgets` — the 43 native compiler-known widgets.
- `/visual` — native styling and compiled Visual modules.
- `/project/seo` — the metadata fields accepted by `#meta` and how they become document head output.
