# Compiler production checklist

Before a release/build path depends on compiler output:

- Resolve the complete component graph with canonical root/boundaries.
- Fail on parser or compiler errors before lowering/deployment.
- Enable full TypeScript checking in release checks.
- Preserve component/package integrity validation.
- Keep resolver max-module/depth/file-size limits finite.
- Treat server/client partition diagnostics as release blockers.
- Run Visual and accessibility diagnostics as part of normal compilation.
- Compile imported custom components through `compileComponentProject()`.
- Consume only public compiler package entrypoints.
- Preserve source-span/view-source-map output for diagnostics/tooling.
- Build/publish component packages through compiler-owned package discovery/manifest tooling.
- Run the bundler/adapter gates after compiler success; compiler success alone is not deployment conformance.
