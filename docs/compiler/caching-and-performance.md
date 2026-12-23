# Compiler caching and performance

The virtual TypeScript result cache holds up to 64 programs and evicts the oldest entry when it reaches capacity.

Run `pnpm --filter @vx-foundation/compiler bench` to build the compiler and compile the starter page six times in one Node process. The output reports the first compilation, the median of five subsequent compilations, every individual time in milliseconds and TypeScript cache statistics. The compiler's own build runs outside the timed section.

`tsCheck` is deliberately opt-in on `analyze()` because TypeScript program creation has a cold-start cost. `compileComponentProject()` enables it for project compilation, while lightweight parser/analyzer uses can skip it.

Project module revisions are deterministic hashes of module source plus dependency revisions. This supports render/build invalidation without embedding machine-specific absolute runtime objects into the target-neutral IR.

Production build caching and incremental whole-build reuse belong to `/build`; compiler caching should not be described as selective production rebundling.
