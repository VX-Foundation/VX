# Render fragments and cache boundaries

VX supports compiler-owned fragment cache boundaries independently from complete-route caching.

A component can declare a server fragment cache policy in `#script`. The compiler emits a descriptor containing stable fragment id, transitive revision, strategy, scope, delivery, freshness windows, and tags.

## Why fragments are separate

Route cache stores a complete rendered document. Fragment cache stores component-owned artifacts that can be reused inside otherwise dynamic routes.

A fragment artifact can contain:

- HTML;
- dehydrated query state;
- observed query tags;
- island metadata;
- resumable-boundary metadata;
- nested fragment dependency versions/freshness.

## Safety

The compiler/runtime reject or bypass fragment caching when the cache key cannot faithfully represent rendered output, including hidden form/context/store state or unavailable privacy partitions.

A public parent cannot safely persist output that embeds a private child. Nested child versions are validated before replay so a parent cannot mask invalidated/stale descendants.
