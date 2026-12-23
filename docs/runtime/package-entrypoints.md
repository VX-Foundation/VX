# Package entry points

`@vx-foundation/runtime` publishes four documented entry points.

## Package root

```ts
import { state, createQuery, createComponentScope } from '@vx-foundation/runtime';
```

The root currently re-exports the client surface, component runtime, and DevTools helpers. It is convenient for general client-side integration, but explicit subpaths make execution boundaries clearer.

## Client

```ts
import { state, QueryClient, hydrateIslands } from '@vx-foundation/runtime/client';
```

Use this for browser/direct-DOM runtime primitives.

## Server

```ts
import { createRequestRuntime, renderDocument } from '@vx-foundation/runtime/server';
```

Use this for request-scoped actions, render context, serialization, query dehydration, stores, URL safety, and resource ownership on the server.

## DevTools

```ts
import { emitDevtoolsEvent, measureDevtools } from '@vx-foundation/runtime/devtools';
```

The DevTools bridge is observational. It does not become an application state store or administrative API.
