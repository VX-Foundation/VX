# Structural runtime

Conditional and collection blocks are mounted as explicit comment-delimited ranges. The runtime exposes `structuralMount`, `conditionalMount`, `collectionMount`, and `listMount` plus pattern helpers.

Collection mounts support stable structural keys, fallback renderers, optional pending/error states for collection resources, and structural transitions. The runtime owns cleanup for each mounted block and removes stale ranges when keys disappear.

Pattern selection uses `matchViewPattern`, `matchesPattern`, and `selectPatternBranch`. The server entry point exports the same pattern functions so server/client structural semantics can remain aligned.
