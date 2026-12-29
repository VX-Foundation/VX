import type { RouteDataDeclaration, RouteLocation, RuntimeRouteRecord, VXRouteComponentInstance, VXRouteComponentModule } from '../types.js';
import type { SEOMetadata } from '@vx-foundation/types';
import { mergeRouteMetadata } from '../metadata-merge.js';

export interface LoadedClientSlotModule {
  readonly name: string;
  readonly layoutIndex: number;
  readonly modulePath: string;
  readonly module: VXRouteComponentModule;
}

export interface LoadedRouteModules {
  page?: VXRouteComponentModule;
  layouts: VXRouteComponentModule[];
  slots?: LoadedClientSlotModule[];
  byPath: ReadonlyMap<string, VXRouteComponentModule>;
}

export interface MountedLayoutSegment {
  readonly modulePath: string;
  readonly instance: VXRouteComponentInstance;
  readonly replaceChild?: ((newChild: VXRouteComponentInstance, cleanups?: Array<() => void>) => void) | undefined;
}

export interface MountedRouteBranch {
  dispose(): void;
  contexts: ReadonlyMap<string, Readonly<Record<string, unknown>>>;
  readonly layouts?: readonly MountedLayoutSegment[] | undefined;
  readonly pageInstance?: VXRouteComponentInstance | undefined;
  root?: Element | undefined;
  readonly instances?: readonly VXRouteComponentInstance[] | undefined;
}

export interface ClientSlotOverride {
  readonly name: string;
  readonly layoutIndex?: number;
  readonly modulePath?: string;
  readonly module: VXRouteComponentModule;
  readonly props?: Readonly<Record<string, unknown>>;
}

export async function loadRouteModules(route: RuntimeRouteRecord, signal?: AbortSignal): Promise<LoadedRouteModules> {
  assertActive(signal);
  const layoutPromises = route.loadLayouts.map((load) => load());
  const pagePromise = route.loadPage?.();
  const slotPromises = (route.loadSlots ?? []).map(async (slot): Promise<LoadedClientSlotModule | null> => {
    const loader = slot.loadPage ?? slot.loadDefault;
    const modulePath = slot.pagePath ?? slot.defaultPath ?? `slot:${slot.layoutIndex}:${slot.name}`;
    if (!loader) return null;
    const mod = await loader();
    return { name: slot.name, layoutIndex: slot.layoutIndex, modulePath, module: mod };
  });
  const [layouts, page, rawSlots] = await Promise.all([
    Promise.all(layoutPromises),
    pagePromise ?? Promise.resolve(undefined),
    Promise.all(slotPromises)
  ]);
  assertActive(signal);
  const slots = rawSlots.filter((item): item is LoadedClientSlotModule => item !== null);
  const byPath = new Map<string, VXRouteComponentModule>();
  route.layoutPaths.forEach((filePath, index) => {
    const module = layouts[index];
    if (module) byPath.set(filePath, module);
  });
  if (route.pagePath && page) byPath.set(route.pagePath, page);
  for (const slot of slots) byPath.set(slot.modulePath, slot.module);
  return { layouts, ...(page ? { page } : {}), ...(slots.length ? { slots } : {}), byPath };
}

export function mountRouteModules(
  root: Element,
  route: RuntimeRouteRecord,
  loaded: LoadedRouteModules,
  props: Readonly<Record<string, unknown>>,
  runtime: Readonly<Record<string, unknown>> = {},
  slotOverrides: readonly ClientSlotOverride[] = []
): MountedRouteBranch {
  if (!loaded.page) throw new Error(`Route '${route.path}' does not provide a page component.`);
  const contexts = new Map<string, Readonly<Record<string, unknown>>>();
  let child = createInstance(loaded.page, props, runtime, {}, route.pagePath ?? route.path);
  const instances = [child];
  const pageInstance = child;
  contexts.set(route.pagePath ?? route.path, child.ctx);
  const layoutSegments: MountedLayoutSegment[] = [];

  try {
    for (let index = loaded.layouts.length - 1; index >= 0; index -= 1) {
      const module = loaded.layouts[index]!;
      const modulePath = route.layoutPaths[index] ?? `layout:${index}`;
      const projected = child;

      let renderedNodes = Array.from(projected.node.childNodes);
      let activeChild = projected;
      let activeCleanups: Array<() => void> = [() => activeChild.dispose()];

      const replaceChild = (newChild: VXRouteComponentInstance, cleanups: Array<() => void> = [() => newChild.dispose()]): void => {
        const current = replacedNodes.get(activeChild) ?? renderedNodes;
        const firstNode = current[0];
        const parentNode = firstNode?.parentNode;
        const nextSibling = current[current.length - 1]?.nextSibling;

        for (const cleanup of [...activeCleanups].reverse()) {
          try { cleanup(); } catch { /* cleanup is best-effort */ }
        }
        for (const node of current) {
          node.parentNode?.removeChild(node);
        }

        activeChild = newChild;
        activeCleanups = cleanups;
        const newNodes = Array.from(newChild.node.childNodes);
        renderedNodes = newNodes;

        if (parentNode) {
          if (nextSibling) {
            parentNode.insertBefore(newChild.node, nextSibling);
          } else {
            parentNode.appendChild(newChild.node);
          }
        }
      };

      const contentProviders: Record<string, () => { node: DocumentFragment; cleanup: () => void }> = {
        route: projection(() => activeChild.node, () => replacedNodes.get(activeChild) ?? renderedNodes, () => {
          for (const cleanup of [...activeCleanups].reverse()) cleanup();
          activeCleanups = [];
        })
      };

      for (const slot of loaded.slots ?? []) {
        if (slot.layoutIndex !== index) continue;
        const slotInstance = createInstance(slot.module, props, runtime, {}, slot.modulePath);
        instances.push(slotInstance);
        contexts.set(slot.modulePath, slotInstance.ctx);
        contentProviders[slot.name] = slotProjection(slotInstance);
      }

      for (const override of slotOverrides) {
        const targetIndex = override.layoutIndex ?? loaded.layouts.length - 1;
        if (targetIndex !== index) continue;
        const overridePath = override.modulePath ?? `slot-override:${index}:${override.name}`;
        const slotInstance = createInstance(override.module, override.props ?? props, runtime, {}, overridePath);
        instances.push(slotInstance);
        contexts.set(overridePath, slotInstance.ctx);
        contentProviders[override.name] = slotProjection(slotInstance);
      }

      child = createInstance(module, props, runtime, contentProviders, modulePath);
      instances.push(child);
      contexts.set(modulePath, child.ctx);
      layoutSegments[index] = {
        modulePath,
        instance: child,
        replaceChild
      };
    }

    root.replaceChildren(child.node);
    for (const instance of instances) instance.mount?.();
    return {
      dispose: () => {
        for (const instance of [...instances].reverse()) instance.dispose();
      },
      contexts,
      layouts: layoutSegments,
      pageInstance,
      root,
      instances
    };
  } catch (error) {
    for (const instance of [...instances].reverse()) instance.dispose();
    throw error;
  }
}

function shallowEqualRecords(a: Readonly<Record<string, unknown>>, b: Readonly<Record<string, unknown>>): boolean {
  if (a === b) return true;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export function tryRetainLayoutBranch(
  previousBranch: MountedRouteBranch | undefined,
  previousRoute: RuntimeRouteRecord | undefined,
  previousLocation: RouteLocation | undefined,
  nextRoute: RuntimeRouteRecord,
  nextLocation: RouteLocation,
  nextLoaded: LoadedRouteModules,
  nextProps: Readonly<Record<string, unknown>>,
  runtime: Readonly<Record<string, unknown>> = {},
  slotOverrides: readonly ClientSlotOverride[] = []
): MountedRouteBranch | null {
  if (
    !previousBranch?.layouts?.length ||
    !previousRoute ||
    !previousLocation ||
    slotOverrides.length > 0 ||
    !nextLoaded.page ||
    !previousBranch.root
  ) {
    return null;
  }

  const maxPrefix = Math.min(
    previousRoute.layoutPaths.length,
    nextRoute.layoutPaths.length,
    previousBranch.layouts.length,
    nextLoaded.layouts.length
  );
  let commonCount = 0;
  for (let i = 0; i < maxPrefix; i += 1) {
    if (previousRoute.layoutPaths[i] !== nextRoute.layoutPaths[i]) break;
    const segment = previousBranch.layouts[i];
    if (!segment || !segment.replaceChild) break;
    if (!shallowEqualRecords(previousLocation.params, nextLocation.params)) break;
    commonCount += 1;
  }

  if (commonCount === 0) return null;

  const innermostRetainedIndex = commonCount - 1;
  const innermostSegment = previousBranch.layouts[innermostRetainedIndex];
  if (!innermostSegment?.replaceChild) return null;

  const contexts = new Map<string, Readonly<Record<string, unknown>>>();

  for (let i = 0; i < commonCount; i += 1) {
    const layoutPath = previousRoute.layoutPaths[i];
    if (layoutPath) {
      const existing = previousBranch.contexts.get(layoutPath);
      if (existing) contexts.set(layoutPath, existing);
    }
  }

  let child = createInstance(nextLoaded.page, nextProps, runtime, {}, nextRoute.pagePath ?? nextRoute.path);
  const newInstances: VXRouteComponentInstance[] = [child];
  const newPageInstance = child;
  contexts.set(nextRoute.pagePath ?? nextRoute.path, child.ctx);
  const newLayoutSegments: MountedLayoutSegment[] = [];

  for (let index = nextLoaded.layouts.length - 1; index >= commonCount; index -= 1) {
    const module = nextLoaded.layouts[index]!;
    const modulePath = nextRoute.layoutPaths[index] ?? `layout:${index}`;
    const projected = child;

    let renderedNodes = Array.from(projected.node.childNodes);
    let activeChild = projected;
    let activeCleanups: Array<() => void> = [() => activeChild.dispose()];

    const replaceChild = (newChild: VXRouteComponentInstance, cleanups: Array<() => void> = [() => newChild.dispose()]): void => {
      const current = replacedNodes.get(activeChild) ?? renderedNodes;
      const firstNode = current[0];
      const parentNode = firstNode?.parentNode;
      const nextSibling = current[current.length - 1]?.nextSibling;

      for (const cleanup of [...activeCleanups].reverse()) {
        try { cleanup(); } catch { /* cleanup is best-effort */ }
      }
      for (const node of current) {
        node.parentNode?.removeChild(node);
      }

      activeChild = newChild;
      activeCleanups = cleanups;
      const newNodes = Array.from(newChild.node.childNodes);
      renderedNodes = newNodes;

      if (parentNode) {
        if (nextSibling) {
          parentNode.insertBefore(newChild.node, nextSibling);
        } else {
          parentNode.appendChild(newChild.node);
        }
      }
    };

    const contentProviders: Record<string, () => { node: DocumentFragment; cleanup: () => void }> = {
      route: projection(() => activeChild.node, () => replacedNodes.get(activeChild) ?? renderedNodes, () => {
        for (const cleanup of [...activeCleanups].reverse()) cleanup();
        activeCleanups = [];
      })
    };

    for (const slot of nextLoaded.slots ?? []) {
      if (slot.layoutIndex !== index) continue;
      const slotInstance = createInstance(slot.module, nextProps, runtime, {}, slot.modulePath);
      newInstances.push(slotInstance);
      contexts.set(slot.modulePath, slotInstance.ctx);
      contentProviders[slot.name] = slotProjection(slotInstance);
    }

    child = createInstance(module, nextProps, runtime, contentProviders, modulePath);
    newInstances.push(child);
    contexts.set(modulePath, child.ctx);
    newLayoutSegments[index - commonCount] = {
      modulePath,
      instance: child,
      replaceChild
    };
  }

  innermostSegment.replaceChild(child, [() => {
    for (const inst of [...newInstances].reverse()) inst.dispose();
  }]);

  for (const inst of newInstances) inst.mount?.();

  const retainedLayoutSegments = previousBranch.layouts.slice(0, commonCount);
  const combinedLayouts = [...retainedLayoutSegments, ...newLayoutSegments];
  const retainedInstances = retainedLayoutSegments.map((seg) => seg.instance);
  const allInstances = [...retainedInstances, ...newInstances];

  return {
    dispose: () => {
      for (const inst of [...allInstances].reverse()) inst.dispose();
    },
    contexts,
    layouts: combinedLayouts,
    pageInstance: newPageInstance,
    root: previousBranch.root,
    instances: allInstances
  };
}

export function mountBoundary(
  root: Element,
  module: VXRouteComponentModule,
  props: Readonly<Record<string, unknown>>,
  runtime: Readonly<Record<string, unknown>> = {}
): () => void {
  const instance = createInstance(module, props, runtime, {}, 'route boundary');
  root.replaceChildren(instance.node);
  instance.mount?.();
  return instance.dispose;
}

export async function preloadRouteData(
  route: RuntimeRouteRecord,
  loaded: LoadedRouteModules,
  props: Readonly<Record<string, unknown>>,
  runtime: Readonly<Record<string, unknown>>,
  signal?: AbortSignal
): Promise<void> {
  const declarations = route.queries;
  if (declarations.length === 0) return;
  const byModule = groupDeclarations(declarations);
  const cleanups: Array<() => void> = [];
  try {
    const requests: Promise<unknown>[] = [];
    for (const [modulePath, queries] of byModule) {
      assertActive(signal);
      const module = loaded.byPath.get(modulePath);
      if (!module?.setup) continue;
      const context = module.setup(props, runtime, {});
      cleanups.push(() => cleanupSetupContext(context));
      for (const query of queries) {
        const resource = context[query.name];
        if (isRefetchable(resource)) requests.push(resource.refetch());
      }
    }
    await Promise.all(requests);
    assertActive(signal);
  } finally {
    for (const cleanup of cleanups.reverse()) cleanup();
  }
}

export function routeActions(
  route: Pick<RuntimeRouteRecord, 'actions'>,
  mounted: MountedRouteBranch
): Readonly<Record<string, unknown>> {
  const output: Record<string, unknown> = {};
  for (const action of route.actions) {
    const context = currentContext(mounted.contexts.get(action.modulePath));
    if (context && action.name in context) output[action.name] = context[action.name];
  }
  return Object.freeze(output);
}

export function resolveMountedRouteMetadata(
  route: RuntimeRouteRecord,
  loaded: LoadedRouteModules,
  mounted: MountedRouteBranch
): SEOMetadata {
  let metadata: SEOMetadata = {};
  route.layoutPaths.forEach((modulePath, index) => {
    const module = loaded.layouts[index];
    const context = currentContext(mounted.contexts.get(modulePath));
    if (module?.resolveMetadata && context) metadata = mergeRouteMetadata(metadata, module.resolveMetadata(context));
  });
  if (loaded.page?.resolveMetadata) {
    const context = currentContext(mounted.contexts.get(route.pagePath ?? route.path));
    if (context) metadata = mergeRouteMetadata(metadata, loaded.page.resolveMetadata(context));
  }
  return Object.freeze(metadata);
}

/** Development only: the nodes a hot update put in the place of the ones an instance was created with. */
const replacedNodes = new WeakMap<VXRouteComponentInstance, readonly Node[]>();
/** The instance each recorded context came from, to reach the context of the code that replaced it. */
const contextOwners = new WeakMap<object, VXRouteComponentInstance>();

function currentContext(context: Readonly<Record<string, unknown>> | undefined): Readonly<Record<string, unknown>> | undefined {
  return context ? contextOwners.get(context)?.ctx ?? context : undefined;
}

type ContentProjection = () => { node: DocumentFragment; cleanup: () => void };

/**
 * What a layout receives for a `content` declaration. A layout asks once; a layout that a hot
 * update created again asks a second time, and then what is on screen moves to the new layout
 * and the layout that was replaced no longer owns it.
 */
function projection(fragment: () => DocumentFragment, rendered: () => readonly Node[], cleanup: () => void): ContentProjection {
  let handed = 0;
  return () => {
    const mine = handed += 1;
    let node = fragment();
    if (mine > 1 && node.childNodes.length === 0) {
      node = node.ownerDocument.createDocumentFragment();
      for (const item of rendered()) node.appendChild(item);
    }
    return { node, cleanup: () => { if (mine === handed) cleanup(); } };
  };
}

function slotProjection(instance: VXRouteComponentInstance): ContentProjection {
  const created = Array.from(instance.node.childNodes);
  return projection(() => instance.node, () => replacedNodes.get(instance) ?? created, () => instance.dispose());
}

function createInstance(
  module: VXRouteComponentModule,
  props: Readonly<Record<string, unknown>>,
  runtime: Readonly<Record<string, unknown>>,
  content: Readonly<Record<string, unknown>>,
  label: string
): VXRouteComponentInstance {
  if (!module.createComponent) throw new TypeError(`VX ${label} does not export createComponent().`);
  // `replaced` is used by the dev server only: a saved page or layout is created again where it is.
  const raw = module.createComponent(props, runtime, {}, content, {}, { replaced: (nodes) => { replacedNodes.set(instance, nodes); } });
  let disposed = false;
  const instance: VXRouteComponentInstance = {
    // Read each time: after a hot update they are the ones of the code that took over.
    get node() { return raw.node; },
    get ctx() { return raw.ctx; },
    ...(raw.mount ? { mount: () => raw.mount?.() } : {}),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      raw.dispose();
    }
  };
  contextOwners.set(raw.ctx, instance);
  return instance;
}

function groupDeclarations(declarations: readonly RouteDataDeclaration[]): Map<string, RouteDataDeclaration[]> {
  const grouped = new Map<string, RouteDataDeclaration[]>();
  for (const declaration of declarations) {
    const current = grouped.get(declaration.modulePath) ?? [];
    current.push(declaration);
    grouped.set(declaration.modulePath, current);
  }
  return grouped;
}

function cleanupSetupContext(context: Readonly<Record<string, unknown>>): void {
  const cleanup = context['__vxCleanup'];
  if (Array.isArray(cleanup)) {
    for (const item of [...cleanup].reverse()) if (typeof item === 'function') item();
  }
}

function isRefetchable(value: unknown): value is { refetch(): Promise<unknown> } {
  return typeof value === 'object' && value !== null && 'refetch' in value && typeof (value as { refetch?: unknown }).refetch === 'function';
}

function assertActive(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Navigation cancelled.', 'AbortError');
}
