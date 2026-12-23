# VX Widgets — native UI contracts

Widgets are the compiler-known UI primitives of VX. They are part of the framework contract: application `.vx` files express UI with canonical widget names, the compiler validates those names against the generated registry, and client/SSR lowering preserve the same widget identity and native element.

The current registry contains **44 widgets in 12 categories**. This manual explains how to use them correctly, how their public contracts are generated, how events/content/Visual roles/forms/accessibility/security work, and where the current runtime deliberately stops.

## Start here

1. [Getting started](./getting-started.md)
2. [Architecture](./architecture.md)
3. [Registry and contracts](./registry-and-contracts.md)
4. [Syntax and usage](./syntax-and-usage.md)
5. [Properties and global attributes](./properties-and-global-attributes.md)
6. [Events and payloads](./events-and-payloads.md)
7. [Content regions](./content-regions.md)
8. [Visual styling](./visual-styling.md)
9. [Accessibility](./accessibility.md)
10. [SSR, hydration, and output](./ssr-hydration-and-output.md)
11. [Framework contract](./framework-contract.md)

## What is generated

The per-widget reference under `docs/widgets/components/` is generated from `packages/widgets/registry/widgets.mjs` plus the public `#script` contracts in `packages/widgets/src/primitives/*.vx`. Do not maintain a second application-side registry.

## Important boundary

`@vx-foundation/widgets` is not a JavaScript component library that exports values named `Button`, `Modal`, or `Image`. Application UI uses widget names in VX `#view` syntax. The package's JavaScript/TypeScript API exports registry and contract metadata for framework/tooling consumers.
