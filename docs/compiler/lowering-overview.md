# Lowering overview

`lower()` accepts an analyzed AST, reactive graph, optional Visual IR, optional Data IR, and optional component codegen context.

It returns:

```ts
interface LowerResult {
  clientCode: string;
  serverCode: string;
  viewSourceMap: ViewSourceMapEntry[];
}
```

If Visual/Data IR are omitted, `lower()` can resolve/build them for native-only isolated source. Imported custom components still require a resolved project codegen context.

`assertLoweringReady()` refuses unresolved custom widgets with `VX3004` and directs callers to `compileComponentProject()`. This protects the code generator from guessing module imports/contracts during lowering.
