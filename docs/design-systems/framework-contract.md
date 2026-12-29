# Framework fidelity contract

This manual describes implementation, not intended future architecture.

## Source-of-truth files

```text
packages/types/src/config.ts
packages/types/src/design-system-ir.ts
packages/design-system/src/*
packages/design-system-providers/src/*
packages/core/src/design-system-provider.ts
packages/core/src/index.ts
packages/design-system-acquisition/src/*
packages/design-system-security/src/*
packages/plugins/src/host.ts
packages/plugins/src/policy.ts
packages/core/src/cli/commands/design-system.ts
```

## Claims intentionally forbidden today

Documentation must not claim that VX currently has:

- generated `.d.ts` token-name contracts from imported design systems;
- dependency-proven selective design-system recompilation in `vx dev`;
- external token file line/column provenance for every normalized token.

## Claims implemented today

Documentation can state that VX currently has Tokens Studio legacy/DTCG-shaped import, the documented DTCG subset, Figma Variables REST API payload import, local/controlled remote acquisition, semantic revisions, IR validation/resolution/projection, component mappings, exact locks, integrity and signature policy, governed assets, separated caches, cache bypass during `design:lock`, semantic diff generation, and plugin publication with revision revalidation/provenance.

## Release rule

A Design Systems API/type/behavior change is incomplete until this manual, its `apps/docs` routes, and the documentation verification gate are updated.
