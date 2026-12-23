# Contributing and registry generation

Widget changes must start from the canonical registry and primitive public contract, then regenerate all consumers.

The generator verifies:

- registry names and primitive filenames match exactly;
- category/group metadata is valid;
- call property exists in the public contract;
- public props/outputs/content can be parsed;
- generated compiler/runtime/tooling definitions are current.

Repository commands include widget generation, registry check, and client/SSR lowering verification. The exact package-manager command used by a contributor depends on the repository toolchain; the underlying scripts live under `scripts/widgets/` and should remain the source of truth.

Do not hand-edit files under `packages/widgets/src/generated/`.
