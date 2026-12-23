# Render dependency manifest

`compileComponentProject()` can emit a `RenderDependencyManifest` describing render fragments and dependencies for the Render Fabric.

For component modules, each `RenderManifestFragment` can include:

- module/file/revision identity;
- optional fragment-cache policy;
- query dependencies and query tags;
- component-fragment dependencies;
- whether the component is interactive.

Interactivity is currently inferred from imported components, state/forms/models/context/effects/actions/queries/stores/lifecycle declarations, and event bindings in the view.

If a view uses `Dynamic`, the render dependency analysis conservatively includes all imported component fragments because the compiler cannot prove which imported target will be selected at runtime.
