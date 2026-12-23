# VX Visual — native styling system

Visual is VX's native, compiler-owned styling system. It is part of the `.vx` language and is the default way to express layout, appearance, interaction states, responsive behavior, design-system tokens, and reusable styling contracts without turning CSS utilities into application API.

The current compiler contract exposes **179 validated visual properties**, **52 built-in roles**, and **25 interaction or environment conditions**. These registries are source-driven and the `apps/docs` reference is generated from the same compiler files.

Visual is not a runtime CSS-in-JS library. Static Visual intent is compiled to CSS assets, while reactive Visual values are lowered to deterministic runtime style updates. Generated component JavaScript does not install compiler-generated `<style>` elements.

## The three styling surfaces

VX deliberately separates three related use cases:

1. **Component-local Visual** — declare `@role` blocks in the same `.vx` component that uses them.
2. **Compiled Visual modules** — reusable `.vx` modules containing only `export @role { ... }` declarations. Consumers import those roles by name. The `.visual.vx` suffix is a convention; module classification is based on the parsed contract.
3. **Static stylesheets** — ordinary project CSS files registered through `styles.files` in `vx.config.ts`. They are global assets and are useful for resets, third-party CSS, font declarations, or CSS that intentionally sits outside Visual's typed vocabulary.

A project may use all three. They enter the same production CSS delivery pipeline, but they have different ownership and safety models.

## Recommended learning order

1. [Getting started](./getting-started.md)
2. [Architecture](./architecture.md)
3. [Component-local Visual](./component-local-visual.md)
4. [Compiled Visual modules](./compiled-visual-modules.md)
5. [Static stylesheets](./static-stylesheets.md)
6. [Style delivery and build](./style-delivery-and-build.md)
7. [Roles and attachment](./roles-and-attachment.md)
8. [Composition and precedence](./composition-and-precedence.md)
9. [Properties and values](./properties-and-values.md)
10. [Responsive and conditions](./responsive-and-conditions.md)
11. [Reactive and dynamic Visual values](./reactive-dynamic-visuals.md)
12. [Tokens and Design Systems](./tokens-and-design-systems.md)
13. [Color system](./color-system.md)
14. [Pseudo-elements](./pseudo-elements.md)
15. [Relational selectors](./relational-selectors.md)
16. [Keyframes and motion](./keyframes-and-motion.md)
17. [Raw CSS escape hatch](./raw-css.md)
18. [Visual parts and components](./visual-parts-and-components.md)
19. [Scope, classes, and interoperability](./scope-classes-and-interoperability.md)
20. [SSR, static generation, and hydration](./ssr-static-and-hydration.md)
21. [Development and HMR](./development-and-hmr.md)
22. [Safety and security](./safety-and-security.md)
23. [Diagnostics](./diagnostics.md)
24. [Runtime and tooling API](./runtime-and-tooling-api.md)
25. [API reference](./api-reference.md)
26. [Production and performance](./production-and-performance.md)
27. [Recipes](./recipes.md)
28. [Troubleshooting](./troubleshooting.md)
29. [Framework contract](./framework-contract.md)

## Minimal example

```vx
#view
  View @column @page {
    Title("Products") @title
    Text("Browse the catalog") @lead
  }

  @page {
    width: fill
    maxWidth: 1120
    marginX: auto
    inset: xl
  }

  @lead {
    tone: muted
    when viewport(min: md) {
      maxWidth: prose
    }
  }
#end view
```

`@column` is a compiler-owned structural role. `@page`, `@title`, and the local `@lead` are semantic roles. A widget may attach at most one structural capability and at most one semantic role.

## Where the reference lives

The generated reference remains authoritative for enumerations:

- `/visual/properties` — every supported property and CSS lowering target;
- `/visual/roles` — every built-in structural and semantic role;
- `/visual/conditions` — every supported state/media/container condition.

This manual explains how those contracts work together in real applications.
