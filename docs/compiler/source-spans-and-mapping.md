# Source spans and diagnostic mapping

Every source-level AST node carries an original `.vx` `SourceSpan`. The compiler keeps those spans through diagnostics and also creates a view source map for generated client code.

The TypeScript pass uses a separate virtual-source mapping. `generateVirtualTS()` records virtual byte ranges pointing back to original spans. `mapTSDiagnostic()` converts TypeScript diagnostics into VX `Diagnostic` objects with a `TS<code>` diagnostic code and the original `.vx` span where mapping is available.

`compileComponentProject()` stores `viewSourceMap` in each `ComponentArtifact` so tooling can correlate generated view operations with original widget/text/control-flow nodes.

Source maps are a compiler/tooling contract. Generated code identifiers are implementation details and should not be used as the primary diagnostic location.
