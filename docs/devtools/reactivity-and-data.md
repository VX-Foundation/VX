# Reactivity, queries, actions, cache, and tags

VX DevTools observes runtime reactivity and managed data instead of reconstructing them from DOM changes or network requests.

## Reactive entities

Runtime instrumentation registers entities for:

```text
state
derive
effect
```

A derive/effect publication can include the dependency IDs captured by the actual subscription pass. This allows DevTools to represent relationships such as:

```text
state:cart -> derive:total -> effect:update-summary
```

without parsing the user's source text to guess dependencies.

## Snapshot values

Entity values and metadata enter the bridge through the same payload sanitizer used by direct bridge events. Functions and DOM Nodes are converted to descriptive text, arrays are bounded, deep payloads are truncated, and secret-like object keys are redacted.

DevTools snapshots are for debugging, not durable application persistence.

## Queries

Managed query observations can expose:

- entity identity/name/status;
- canonical query key/hash metadata;
- enabled/policy state when published by runtime instrumentation;
- query tags;
- current sanitized value/metadata snapshot.

The development manifest also records query names/tags associated with compiled components and route declarations.

## Actions

Actions use the same entity lifecycle model and appear in the Data inspector alongside managed queries. Their exact metadata is whatever the action/runtime instrumentation publishes through the public protocol; DevTools does not infer transactional semantics from network traffic.

## Cache and Render Fabric

The Data inspector combines multiple explicit sources:

- component fragment-cache metadata from the development manifest;
- route cache strategy/scope/tags/vary metadata;
- runtime `cache` entities/events when present;
- recent server-owned Render Fabric snapshots.

This preserves ownership: DevTools observes cache policy and events, but does not become the cache implementation.

## Tags and vary dimensions

Tags shown by DevTools come from compiler/runtime/server metadata. Vary dimensions shown for route caching come from the route manifest. They should be read as framework-owned cache inputs rather than arbitrary browser request headers discovered heuristically.
