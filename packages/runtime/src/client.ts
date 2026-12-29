export { state, derive, effect, reaction, batch, untrack, onReactiveError, isStateNode } from './state.js';
export type { StateNode, Effect, EffectOptions } from './state.js';
export { scheduleTask, cancelScheduledTask, runWithPriority, startTransition, getCurrentPriority, flushSync, flushScheduler, nextTick, onSchedulerError, getSchedulerDiagnostics, compareSchedulerPriority } from './scheduler.js';
export type { SchedulerPriority, SchedulerTaskState, SchedulerTaskContext, SchedulerCallback, ScheduleTaskOptions, ScheduledTask, SchedulerDiagnosticSnapshot } from './scheduler.js';
export { createResourceOwner, runWithOwner, getCurrentOwner, onOwnerCleanup, createCleanupStack, disposeCleanupStack, enableLeakDetection, inspectRuntimeLeaks, reportRuntimeLeaks, assertNoRuntimeLeaks } from './ownership.js';
export type { ResourceCleanup, OwnedResourceSnapshot, ResourceOwnerSnapshot, LeakDiagnostic, LeakDetectionOptions, ResourceLease, ResourceOwner, CleanupStack } from './ownership.js';
export { managedEffect } from './managed-effect.js';
export type { ManagedEffect, ManagedEffectContext, ManagedEffectOptions, EffectCleanup } from './managed-effect.js';
export {
  setText,
  setAttribute,
  setProperty,
  setStyle,
  setStyles,
  setWidgetProperty,
  markWidget,
  markViewSource,
  on,
  onWidgetEvent,
  conditionalMount,
  structuralMount,
  collectionMount,
  listMount,
  installStyles,
  matchViewPattern,
  matchesPattern,
  selectPatternBranch
} from './dom.js';
export { createDOMElement, resolveDOMNamespace, setDOMAttribute, setDOMAttributeNS, setDOMProperty, setDOMStyle, setDOMStyles, listenDOMEvent, attachShadowRoot, defineCustomElement, upgradeCustomElements, DOM_NAMESPACES } from './dom-target.js';
export type { DOMNamespace, CreateDOMElementOptions, DOMAttributeOptions, DOMEventOptions, ShadowRootOptions } from './dom-target.js';
export { transitionElement, transitionElements, runRouteTransition, runSharedElementTransition, cancelElementTransition, normalizeTransition, prefersReducedMotion, SLOT_TRANSITION_STYLES } from './transitions.js';
export type { TransitionPhase, TransitionState, TransitionDefinition, TransitionInput, TransitionController, RouteTransitionOptions, SharedElement } from './transitions.js';

export { attachVisualIntent, applyVisualSemantics, setVisualProperty, setVisualState } from './visual.js';
export type { Cleanup, CollectionFallbackRenderers, CollectionInput, CollectionResource, MountBlock, MountOutput, StructuralKey, StructuralScope, StructuralSelection, StructuralTransition, StructuralTransitionInput, ViewPatternDescriptor } from './dom.js';
export { createServerAction } from './rpc.js';
export type { ServerActionResponse, ServerActionClientOptions, ServerActionClient, ServerActionInvocationOptions, RuntimeInvalidationContext } from './rpc.js';
export { createServerStream } from './stream-client.js';
export type {
  ServerStreamStatus,
  ServerStreamSnapshot,
  ServerStreamClientOptions,
  ServerStreamExecution,
  ServerStreamClient
} from './stream-client.js';
export { serializeServerValue, deserializeServerValue } from './server-platform/serialization.js';
export { defineTheme, installTheme } from './theme.js';
export type { ThemeDefinition } from './theme.js';
export {
  QueryClient,
  createQuery,
  createQueryKey,
  hashQueryKey,
  dehydrateQueryClient,
  hydrateQueryClient,
  serializeQueryState,
  attachQueryBrowserEvents
} from './query/index.js';
export type {
  QueryStatus,
  QueryFetchStatus,
  QueryNetworkMode,
  QueryPolicy,
  QuerySnapshot,
  QueryError,
  QueryExecutionContext,
  QuerySource,
  QueryDescriptor,
  QueryResource,
  DehydratedQueryState,
  QueryClientEvent,
  QueryClientOptions,
  QueryFilter,
  QueryDehydrateOptions
} from './query/index.js';
export { createAction, runActionBatch } from './action/index.js';
export type {
  ActionStatus,
  ActionNetworkMode,
  ActionError,
  ActionProgress,
  ActionSnapshot,
  ActionExecutionContext,
  ActionOptions,
  ManagedAction,
  ActionQueue,
  QueuedActionRequest,
  ActionBatchResult
} from './action/index.js';
export { StoreRegistry, defineStore, acquireStore } from './store/index.js';
export type { StoreLifetime, StoreDefinition, StoreFactoryContext, StoreLease } from './store/index.js';
export { createRuntimeContext, createOwnerId } from './runtime-context.js';
export { trackHotState, captureHotState, restoreHotState, createHotComponent, replaceHotComponent, takeHotRemountRequest } from './hot-state.js';
export type { HotStateCells, HotStateSnapshot } from './hot-state.js';
export type { RuntimeContext, RuntimeContextInput, OwnedRuntimeContext } from './runtime-context.js';

export { componentProp, componentModel, createComponentScope, onComponentScopeMount, mountComponentScope, provideComponentContext, acquireComponentContext, disposeComponentScope, createOutputDispatcher, mountContentRegion, applyVisualPart, applyForwardedBindings, assignComponentRef, createComponentHandle, lazyComponent, dynamicComponentMount, portalMount, removeComponentRange } from './component.js';
export type { ComponentProps, OutputHandlers, ContentProviders, VisualPartOverrides, ContentProvider, ComponentScope, ComponentContextLease, ComponentHandle, ComponentRef, ForwardedBindings, ComponentInstance, ComponentFactory, ComponentModuleValue, LazyComponent, ComponentCreationOptions, DynamicComponentOptions } from './component.js';
export {
  createHydrationRegistry,
  claimHydrationElement,
  claimHydrationComment,
  claimHydrationText,
  readHydrationState,
  installStreamingPatches,
  recoverHydrationRange,
  observeExternalDOMMutations
} from './hydration.js';
export type { HydrationRegistry, ClientHydrationState, HydrationRecoveryMode, HydrationDiagnosticCode, HydrationDiagnostic, HydrationRegistryOptions } from './hydration.js';
export { hydrateIslands } from './islands.js';
export type { HydratableComponentModule, HydrationIslandState, IslandHydrationOptions, IslandHydrationStrategy } from './islands.js';

export { sanitizeURLAttribute, isURLAttribute, secureExternalRelation } from './security/url.js';
export { applyResponsiveImageManifest, scheduleResponsiveImageResolution } from './image.js';
export { resumeBoundaries } from './resumable.js';
export type { ResumableBoundaryState, ResumableBoundaryContext, ResumableModule, ResumeBoundariesOptions } from './resumable.js';

export { defineDesignSystem, resolveDesignTokens, installDesignSystem, validateTokens, compareDesignSystems, packageDesignSystem } from './design-system.js';
export type { TokenPrimitive, TokenKind, TypedToken, TokenInput, TokenMap, DesignSystemDefinition, DesignSystemSelection, TokenDiagnostic, TokenChange, DesignSystemPackage } from './design-system.js';
export { scopeCss, createCssModule, installStyleChunk, extractStyles, eliminateDeadStyles, splitStyleChunks, serializeKeyframes } from './styling.js';
export type { StyleLayer, StyleChunk, StyleManifest } from './styling.js';
export { accessibleName, createFocusTrap, createRovingTabIndex, announce, contrast, auditAccessibility } from './accessibility.js';
export type { ContrastResult, AccessibilityIssue, FocusTrap } from './accessibility.js';

export type { RuntimeInvalidation } from './invalidation.js';

// Design System IR v1 — declarative/build-time contract. The legacy runtime design-system
// helpers above remain compatible while new systems can use the versioned IR directly.
export {
  DESIGN_SYSTEM_LIMITS,
  DESIGN_SYSTEM_SCHEMA,
  DESIGN_SYSTEM_SCHEMA_VERSION,
  DESIGN_TOKEN_KINDS,
  canonicalizeDesignSystemValue,
  prettyDesignSystemValue,
  DesignSystemJsonError,
  DesignSystemValidationError,
  defineDesignSystemIR,
  parseDesignSystemIR,
  parseDesignSystemJson,
  validateDesignSystemIR,
  resolveDesignSystemIR,
  resolveDesignTokensIR,
  toVisualDesignSystem,
  validateDesignComponentCompatibility,
  diffDesignSystems
} from '@vx-foundation/design-system';
export type {
  DesignAssetIR,
  DesignAssetKind,
  DesignAssetSourceIR,
  DesignAssetSourceKind,
  DesignComponentAccessibilityIR,
  DesignComponentContractIR,
  DesignComponentEventContractIR,
  DesignComponentPropContractIR,
  DesignComponentSlotContractIR,
  DesignComponentValueType,
  DesignSystemChange,
  DesignSystemChangeKind,
  DesignSystemDiagnostic,
  DesignSystemDiagnosticCode,
  DesignSystemDiagnosticSeverity,
  DesignSystemJsonErrorCode,
  DesignSystemIR,
  DesignSystemSchemaVersion,
  DesignSystemSelectionIR,
  DesignThemeIR,
  DesignTokenDefinition,
  DesignTokenInput,
  DesignTokenKind,
  DesignTokenMap,
  DesignTokenPrimitive,
  DesignTokenReference,
  DesignVariantAxisIR,
  DesignVariantOptionIR,
  ResolvedDesignSystemIR,
  ResolvedDesignTokenIR
} from '@vx-foundation/design-system';

export { mountExternalIsland, activateExternalHydrationIsland } from './external-islands.js';
export { createPerformanceTrace } from './performance-trace.js';
export type { PerformanceTrace, PerformanceTraceEntry, PerformanceTraceMetadata, PerformanceTraceOptions, PerformanceTracePhase, PerformanceTraceSnapshot, PerformanceTraceSpan } from './performance-trace.js';
export type { ExternalIslandController, ExternalIslandEventHandlers, ExternalRuntimeDescriptor, ExternalRuntimeInstance, ExternalRuntimeModule } from './external-islands.js';
export { registerIcons, setIconSource } from './icon-source.js';
export type { IconLoader, IconProps as IconSourceProps, IconRenderer, IconSource } from './icon-source.js';
