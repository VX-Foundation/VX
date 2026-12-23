# Integration with the VX Visual system

External design systems do not bypass VX Visual.

## Projection

```ts
toVisualDesignSystem(system, selection)
```

projects IR into the compiler-facing contract:

```text
name
roles
tokens
tokenKinds
modes
breakpoints
```

## One styling engine

```text
Tokens Studio / DTCG / Figma / plugin
               |
               v
         DesignSystemIR
               |
               v
      VisualDesignSystem
               |
               v
        VX compiler
               |
               v
          static CSS
```

Providers do not emit an independent styling runtime.

## Runtime design-system APIs

The repository also contains runtime design-system facilities. Those are not the same contract as the external provider/IR pipeline. For external design-system ingestion, use the IR/provider/Core APIs documented here.
