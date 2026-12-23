# `analyze()` pass

The public analyze API accepts an AST plus optional design-system, component-binding, imported Visual role, root, and TypeScript-check context.

```ts
analyze(ast, {
  designSystem,
  component,
  importedVisualRoles,
  rootDir,
  tsCheck: true
})
```

It returns:

```ts
{
  graph: ReactiveGraph;
  diagnostics: Diagnostic[];
  visual?: VisualProgramIR;
  data: DataProgramIR;
}
```

`tsCheck` defaults to `false`. The source comment documents the reason: creating a TypeScript program has a noticeable cold-start cost, so full checking is enabled by the bundler/LSP/explicit checks rather than every lightweight analyze call.

The analyze pass collects diagnostics instead of throwing for normal source errors. Lowering failures and unexpected internal failures are handled later at the project orchestration boundary.

## Complete `AnalyzeOptions` contract

The direct analyzer accepts the following current options:

- `designSystem` — resolved `VisualDesignSystem` supplied to Visual analysis.
- `component` — `ComponentBindingContext` for imported component/Visual contracts.
- `importedVisualRoles` — explicitly supplied imported Visual role declarations keyed by local name.
- `importedContracts` — imported component contracts used by virtual TypeScript declaration generation.
- `rootDir` — project root used for `tsconfig.json` loading when full TypeScript checking is requested.
- `tsCheck` — enables the real TypeScript Program pass; the direct `analyze()` default is `false`.

The returned `AnalyzeResult` contains `graph`, `diagnostics`, optional `visual`, and target-neutral `data` IR. These fields are outputs of analysis; lowering is a separate compiler stage.

## Pass-to-implementation map

For tooling authors and contributors, the current `analyze()` orchestration calls these implementation passes in this order:

1. `buildReactiveGraph`
2. `buildDataProgram`
3. `validateFragmentCacheSemantics`
4. `validateScriptSemantics`
5. `validateForms`
6. `checkViewTypes`
7. `validateVisualRoles`
8. `validateAccessibility`
9. `resolveVisualProgram`
10. `validateComponentModule` when a component binding context exists
11. `validatePartitioning`
12. `analyzeScriptWithTSProgram` only when `tsCheck` is enabled

These function names describe the current compiler implementation, not additional `.vx` syntax.
