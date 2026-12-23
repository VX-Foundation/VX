# Dynamic, lazy, and portal components

`lazyComponent()` caches the first module-loading promise and normalizes either a direct component factory or a module exporting `createComponent`/`default`.

`dynamicComponentMount()` reacts to the selected component, cancels obsolete promise generations, supports loading/error content, disposes the previous instance, and respects parent-scope mount timing.

A slow dynamic import that resolves after a newer selection is ignored through a generation check; it does not replace the current component.

`portalMount()` moves one mounted content range to a reactive external DOM target while preserving node identity. Cleanup disposes the target effect, projected-content cleanups, and the full portal range.
