# Runtime API reference

The canonical package entry points are the package root, `@vx-foundation/runtime/client`, `@vx-foundation/runtime/server`, and `@vx-foundation/runtime/devtools`.

## Reactivity and scheduling

`state`, `derive`, `effect`, `reaction`, `batch`, `untrack`, `onReactiveError`, `isStateNode`, `scheduleTask`, `cancelScheduledTask`, `runWithPriority`, `startTransition`, `getCurrentPriority`, `flushSync`, `flushScheduler`, `nextTick`, `onSchedulerError`, `getSchedulerDiagnostics`, `compareSchedulerPriority`, `managedEffect`.

## Ownership and runtime context

`createResourceOwner`, `runWithOwner`, `getCurrentOwner`, `onOwnerCleanup`, `createCleanupStack`, `disposeCleanupStack`, `enableLeakDetection`, `inspectRuntimeLeaks`, `reportRuntimeLeaks`, `assertNoRuntimeLeaks`, `createRuntimeContext`, `createOwnerId`.

## Query/action/store

`QueryClient`, `createQuery`, `createQueryKey`, `hashQueryKey`, `dehydrateQueryClient`, `hydrateQueryClient`, `serializeQueryState`, `attachQueryBrowserEvents`, `createAction`, `runActionBatch`, `StoreRegistry`, `defineStore`, `acquireStore`.

## Component and DOM

`componentProp`, `componentModel`, `createComponentScope`, `onComponentScopeMount`, `mountComponentScope`, `provideComponentContext`, `acquireComponentContext`, `disposeComponentScope`, `createOutputDispatcher`, `mountContentRegion`, `applyVisualPart`, `applyForwardedBindings`, `assignComponentRef`, `createComponentHandle`, `lazyComponent`, `dynamicComponentMount`, `portalMount`, `removeComponentRange`, `setText`, `setAttribute`, `setProperty`, `setStyle`, `setStyles`, `setWidgetProperty`, `markWidget`, `markViewSource`, `on`, `onWidgetEvent`, `conditionalMount`, `structuralMount`, `collectionMount`, `listMount`, `installStyles`, `matchViewPattern`, `matchesPattern`, `selectPatternBranch`.

## DOM target, transitions, Visual and styling

`createDOMElement`, `resolveDOMNamespace`, `setDOMAttribute`, `setDOMAttributeNS`, `setDOMProperty`, `setDOMStyle`, `setDOMStyles`, `listenDOMEvent`, `attachShadowRoot`, `defineCustomElement`, `upgradeCustomElements`, `DOM_NAMESPACES`, `transitionElement`, `transitionElements`, `runRouteTransition`, `runSharedElementTransition`, `cancelElementTransition`, `normalizeTransition`, `prefersReducedMotion`, `attachVisualIntent`, `applyVisualSemantics`, `setVisualProperty`, `setVisualState`, `defineTheme`, `installTheme`, `scopeCss`, `createCssModule`, `installStyleChunk`, `extractStyles`, `eliminateDeadStyles`, `splitStyleChunks`, `serializeKeyframes`.

## Hydration, server actions, security, accessibility

`createHydrationRegistry`, `claimHydrationElement`, `claimHydrationComment`, `claimHydrationText`, `readHydrationState`, `installStreamingPatches`, `recoverHydrationRange`, `observeExternalDOMMutations`, `hydrateIslands`, `resumeBoundaries`, `createServerAction`, `serializeServerValue`, `deserializeServerValue`, `sanitizeURLAttribute`, `isURLAttribute`, `secureExternalRelation`, `accessibleName`, `createFocusTrap`, `createRovingTabIndex`, `announce`, `contrast`, `auditAccessibility`.

## Server entry point

`registerServerAction`, `getServerAction`, `getServerActionContract`, `invokeServerAction`, `dispatchServerAction`, `serverActionRequest`, `createCsrfToken`, `verifyCsrfToken`, `csrfTokenFromRequest`, `createServerRenderContext`, `renderText`, `renderElement`, `renderAttribute`, `renderComment`, `renderStructuralRange`, `renderIsland`, `renderResumableBoundary`, `renderContent`, `renderCollection`, `renderDocument`, `escapeScriptJson`, `DEFAULT_SERVER_SERIALIZATION_LIMITS`, `runWithServerRequest`, `currentServerRequest`, `optionalServerRequest`, `invalidateServerTags`, `invalidateServerQuery`, `createRequestRuntime`.

## Compatibility/design-system exports

The client entry also exposes legacy runtime Design System helpers (`defineDesignSystem`, `resolveDesignTokens`, `installDesignSystem`, `validateTokens`, `compareDesignSystems`, `packageDesignSystem`) and re-exports the versioned Design System IR v1 parser/resolver types and functions. For new external design-system integration use the dedicated Design Systems manual rather than treating the runtime compatibility helpers as the provider pipeline.

## Public contract fields that matter during integration

The following fields are part of the current public runtime contracts and are therefore not implementation-private details.

### Scheduler and ownership

- `SchedulerTaskContext.shouldYield()` lets cooperative work test whether the current non-immediate slice should yield.
- `ScheduledTask.finished` resolves when the task has completed or been cancelled; `SchedulerDiagnosticSnapshot.currentPriority` reports the priority active during inspection.
- Ownership diagnostics expose resource `createdAt`, owner `parentId`, leak `ownerId`/`ownerLabel`, and `LeakDetectionOptions.onLeak`; `CleanupStack.push()` registers cleanup callbacks.

### Components

- `VisualPartOverride.classNames`, `structuralRole`, and `semanticRole` describe runtime Visual-part overrides.
- `ComponentScope.mountCallbacks` is the scope's mount-callback collection; `ForwardedBindings.className` is the forwarded class binding.
- `ComponentInstance.ctx` exposes the component instance context and `ComponentCreationOptions.parentScope` links a new component to an existing parent scope.

### Queries

`QuerySnapshot` includes `fetchStatus`, `refreshing`, `updatedAt`, `invalidated`, and `failureCount`. `QueryError.retryable` participates in retry classification. `QueryDescriptor.initialData` can seed a descriptor. `QueryResource` exposes `fetchStatus`, `refreshing`, and `failureCount` alongside the other reactive query state. Dehydrated records preserve `updatedAt` and `invalidated`; the dehydrated state has a `timestamp` and optional `buster`. `QueryFilter.predicate` provides low-level record filtering.

### Actions

`ActionSnapshot` exposes its `idempotencyKey`, `startedAt`, and `finishedAt`. A `QueuedActionRequest` carries `args`, `idempotencyKey`, and `createdAt`. `ActionExecutionContext.idempotencyKey` identifies the current invocation. `ActionOptions` includes `concurrent`, `timeoutMs`, `idempotencyKey`, and `retryable`; `ManagedAction.idempotencyKey` exposes the currently managed key.

### Hydration and islands

Hydration diagnostics can include `sourceId`, `expected`, `actual`, and `recovered`. `HydrationRegistryOptions` supports `onDiagnostic` and `tolerateExternalMutations`. The registry public methods include `claimElement`, `claimComment`, `claimText`, and `finalize`. `ClientHydrationState.url` records the serialized route URL. Both `IslandHydrationOptions` and `ResumeBoundariesOptions` can receive `onDiagnostic` callbacks.

### Server/request runtime

`ServerRequestContext` carries route `params` and request `locals`. `ServerRenderContextOptions` includes `requestURL`, `fragmentCache`, `fragmentCachePartition`, `scheduleBackgroundTask`, `fragmentCacheLeaseTtlMs`, `fragmentCacheLeaseWaitMs`, `onFragmentCacheError`, and `onFragmentCacheEvent`. The resulting `ServerRenderContext` exposes `requestURL`, `renderFragment()`, `fragmentTags()`, `fragmentIds()`, `registerIsland()`, and `registerResumableBoundary()`. `ServerQueryResource.refreshing` distinguishes background refresh from initial loading.
